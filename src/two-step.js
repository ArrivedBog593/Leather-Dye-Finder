// Exact two-step search: dye undyed armor once (step 1), then dye the result
// again (step 2). In step 2 the current color counts as one more entry in the
// average, so the dyes of the last step weigh more.
//
// Brute force over every base x step-2 pair is ~4.5e11 crafts. This search
// works on sums instead: step 2's output depends only on
//   V = base RGB + step-2 dye sums,  V_M = max(base) + sum of dye maxima
// and the target pins V down tightly:
//   - brightness: V_M lies in a window of n + 2 values (n = step-2 dyes + 1);
//   - hue: V lies in a thin "tube" along the target's direction. Projected on
//     the plane orthogonal to the target it is a small rectangle.
// Both bounds come from exact integer intervals of the game's float formula,
// so they never drop a real solution. Step-2 combinations are bucketed by
// their projection (sorted by brightness inside each bucket); each base then
// checks only the few candidates in its window, and each candidate is
// confirmed with the exact formula. Totals are searched in increasing order
// and the search stops after the first total that has a solution.

import { DYES, INVENTORY_GRID_MAX_DYES, MAX_DYES, forEachCombination, mixSums, rescale } from './leather-dye.js';

const MAX_TOTAL = 2 * MAX_DYES;
const MAX_CELLS = 1 << 16;
const DYE_R = DYES.map((d) => (d.rgb >> 16) & 0xFF);
const DYE_G = DYES.map((d) => (d.rgb >> 8) & 0xFF);
const DYE_B = DYES.map((d) => d.rgb & 0xFF);
const DYE_MAX = DYES.map((_, i) => Math.max(DYE_R[i], DYE_G[i], DYE_B[i]));

function unpack(packed, count) {
  const dyes = new Array(count);
  for (let k = 0; k < count; k++) dyes[k] = (packed >>> (4 * k)) & 0xF;
  return dyes;
}

function compareDyes(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/**
 * Order of two-step recipes: fewest dyes in total, then fewest distinct dye
 * types across both steps, then lower step-1 color, then step-2 dyes.
 */
export function compareTwoStep(a, b) {
  return a.total - b.total
    || a.distinct - b.distinct
    || a.steps[0].color - b.steps[0].color
    || compareDyes(a.steps[1].dyes, b.steps[1].dyes);
}

export class TwoStepSearch {
  /** @param {import('./leather-dye.js').DyeTable} table 1-step table (undyed armor). */
  constructor(table) {
    this.table = table;
    const n1 = table.size;

    // Step-1 colors (bases), grouped by the dye count of their best recipe.
    this._baseR = new Uint8Array(n1);
    this._baseG = new Uint8Array(n1);
    this._baseB = new Uint8Array(n1);
    this._baseMax = new Uint8Array(n1);
    const perCount = new Int32Array(MAX_DYES + 1);
    for (let i = 0; i < n1; i++) {
      const c = table.colors[i];
      this._baseR[i] = (c >> 16) & 0xFF;
      this._baseG[i] = (c >> 8) & 0xFF;
      this._baseB[i] = c & 0xFF;
      this._baseMax[i] = Math.max(this._baseR[i], this._baseG[i], this._baseB[i]);
      perCount[table.countAt(i)]++;
    }
    this._basesByCount = Array.from(perCount, (n) => new Int32Array(n));
    const fillCount = new Int32Array(MAX_DYES + 1);
    for (let i = 0; i < n1; i++) {
      const k = table.countAt(i);
      this._basesByCount[k][fillCount[k]++] = i;
    }
    this._baseProj1 = new Int32Array(n1);
    this._baseProj2 = new Int32Array(n1);

    // Step-2 dye combinations, grouped by size and sorted by sum of maxima.
    const sizes = new Int32Array(MAX_DYES + 1);
    forEachCombination((_color, _packed, count) => sizes[count]++);
    this._steps = Array.from(sizes, (size) => ({
      size,
      r: new Uint16Array(size),
      g: new Uint16Array(size),
      b: new Uint16Array(size),
      max: new Uint16Array(size),
      packed: new Uint32Array(size),
      // Per-query scratch, reused to keep memory flat.
      proj1: new Int32Array(size),
      proj2: new Int32Array(size),
      cell: new Int32Array(size),
      items: new Int32Array(size),
    }));
    const filled = new Int32Array(MAX_DYES + 1);
    forEachCombination((_color, packed, count) => {
      const s = this._steps[count];
      const j = filled[count]++;
      let r = 0;
      let g = 0;
      let b = 0;
      let max = 0;
      for (let k = 0; k < count; k++) {
        const d = (packed >>> (4 * k)) & 0xF;
        r += DYE_R[d];
        g += DYE_G[d];
        b += DYE_B[d];
        max += DYE_MAX[d];
      }
      s.r[j] = r;
      s.g[j] = g;
      s.b[j] = b;
      s.max[j] = max;
      s.packed[j] = packed;
    });
    for (const s of this._steps) sortByMax(s);
  }

  /**
   * Cheapest exact two-step recipes for a color, best first (see
   * compareTwoStep). Every returned recipe has the same, minimal total.
   * Empty if no two-step recipe gives the color.
   */
  findBest(target) {
    const found = [];
    this._scan(target, true, (base, j, m) => found.push(this._recipe(base, j, m, target)));
    return found.sort(compareTwoStep);
  }

  /** Number of exact two-step (base color, step-2 combination) pairs, by total dyes. */
  countSolutions(target) {
    const byTotal = new Array(MAX_TOTAL + 1).fill(0);
    let solutions = 0;
    this._scan(target, false, (base, _j, m) => {
      byTotal[this.table.countAt(base) + m]++;
      solutions++;
    });
    return { solutions, byTotal };
  }

  _recipe(base, j, m, target) {
    const step1 = this.table.recipeAt(base);
    const dyes2 = unpack(this._steps[m].packed[j], m);
    const types = new Set(step1.dyes);
    for (const d of dyes2) types.add(d);
    return {
      total: step1.count + m,
      distinct: types.size,
      steps: [
        { dyes: step1.dyes, color: step1.color, count: step1.count, inventoryGrid: step1.inventoryGrid },
        { dyes: dyes2, color: target, count: m, inventoryGrid: m <= INVENTORY_GRID_MAX_DYES },
      ],
    };
  }

  _scan(target, stopAtFirstTotal, onHit) {
    if (!Number.isInteger(target) || target < 0 || target > 0xFFFFFF) {
      throw new RangeError(`target must be an integer 0x000000–0xFFFFFF, got ${String(target)}`);
    }
    const t = [(target >> 16) & 0xFF, (target >> 8) & 0xFF, target & 0xFF];
    const tmax = Math.max(t[0], t[1], t[2]);
    if (tmax === 0) return; // every dye has brightness, so black is out of reach
    const k = t.indexOf(tmax);
    const axes = { t, tmax, k, c1: (k + 1) % 3, c2: (k + 2) % 3 };

    const base = [this._baseR, this._baseG, this._baseB];
    const { c1, c2 } = axes;
    for (let i = 0; i < this.table.size; i++) {
      this._baseProj1[i] = base[c1][i] * tmax - base[k][i] * t[c1];
      this._baseProj2[i] = base[c2][i] * tmax - base[k][i] * t[c2];
    }

    const grids = new Array(MAX_DYES + 1);
    for (let total = 2; total <= MAX_TOTAL; total++) {
      let found = false;
      for (let count1 = Math.max(1, total - MAX_DYES); count1 <= Math.min(MAX_DYES, total - 1); count1++) {
        const m = total - count1;
        if (grids[m] === undefined) grids[m] = this._grid(m, axes);
        if (grids[m] !== null && this._scanBases(this._basesByCount[count1], grids[m], target, onHit)) found = true;
      }
      if (found && stopAtFirstTotal) return;
    }
  }

  // Bounds of the target region for step 2 with m dyes (n = m + 1 entries):
  // the V_M window and the bounding box of the hue tube in projected space.
  _tube(n, { t, tmax, k, c1, c2 }) {
    // The max channel's output is trunc(f) up to float error, so
    // V_M / n = f must be in [tmax, tmax + 1]; one value of slack each side.
    const vmLo = Math.max(0, n * tmax - 1);
    const vmHi = Math.min(255 * n, n * tmax + n);
    let p1lo = Infinity;
    let p1hi = -Infinity;
    let p2lo = Infinity;
    let p2hi = -Infinity;
    const lo = [0, 0, 0];
    const hi = [0, 0, 0];
    for (let vm = vmLo; vm <= vmHi; vm++) {
      const f = Math.fround(vm / n);
      for (let amax = 1; amax <= 255; amax++) {
        // For each channel, the averages a in [0, amax] that rescale to the
        // target value. rescale is monotone in a, so they form an interval.
        let ok = true;
        let reachesMax = false;
        for (let c = 0; c < 3 && ok; c++) {
          const want = t[c];
          let a = f > 0 ? Math.min(amax, Math.floor((want * amax) / f)) : 0;
          while (a > 0 && rescale(a - 1, f, amax) >= want) a--;
          while (a <= amax && rescale(a, f, amax) < want) a++;
          if (a > amax || rescale(a, f, amax) !== want) {
            ok = false;
            break;
          }
          let b = a;
          while (b < amax && rescale(b + 1, f, amax) === want) b++;
          lo[c] = a;
          hi[c] = b;
          if (b === amax) reachesMax = true;
        }
        if (!ok || !reachesMax) continue;
        // a = floor(V / n), so V is in [n * lo, n * hi + n - 1] per channel.
        const vLo = (c) => n * lo[c];
        const vHi = (c) => n * hi[c] + n - 1;
        p1lo = Math.min(p1lo, vLo(c1) * tmax - vHi(k) * t[c1]);
        p1hi = Math.max(p1hi, vHi(c1) * tmax - vLo(k) * t[c1]);
        p2lo = Math.min(p2lo, vLo(c2) * tmax - vHi(k) * t[c2]);
        p2hi = Math.max(p2hi, vHi(c2) * tmax - vLo(k) * t[c2]);
      }
    }
    return p1lo === Infinity ? null : { vmLo, vmHi, p1lo, p1hi, p2lo, p2hi };
  }

  // Buckets the m-dye combinations by projection for the current target.
  _grid(m, axes) {
    const n = m + 1;
    const tube = this._tube(n, axes);
    if (tube === null) return null;
    const s = this._steps[m];
    const { t, tmax, k, c1, c2 } = axes;
    const ch = [s.r, s.g, s.b];
    let min1 = Infinity;
    let max1 = -Infinity;
    let min2 = Infinity;
    let max2 = -Infinity;
    for (let j = 0; j < s.size; j++) {
      const p1 = ch[c1][j] * tmax - ch[k][j] * t[c1];
      const p2 = ch[c2][j] * tmax - ch[k][j] * t[c2];
      s.proj1[j] = p1;
      s.proj2[j] = p2;
      if (p1 < min1) min1 = p1;
      if (p1 > max1) max1 = p1;
      if (p2 < min2) min2 = p2;
      if (p2 > max2) max2 = p2;
    }
    // Cells as wide as the tube, so a query spans at most 2 x 2 cells.
    let w1 = tube.p1hi - tube.p1lo + 1;
    let w2 = tube.p2hi - tube.p2lo + 1;
    let nx = Math.floor((max1 - min1) / w1) + 1;
    let ny = Math.floor((max2 - min2) / w2) + 1;
    while (nx * ny > MAX_CELLS) {
      w1 *= 2;
      w2 *= 2;
      nx = Math.floor((max1 - min1) / w1) + 1;
      ny = Math.floor((max2 - min2) / w2) + 1;
    }
    const cellStart = new Int32Array(nx * ny + 1);
    for (let j = 0; j < s.size; j++) {
      const cell = Math.floor((s.proj1[j] - min1) / w1) * ny + Math.floor((s.proj2[j] - min2) / w2);
      s.cell[j] = cell;
      cellStart[cell + 1]++;
    }
    for (let c = 0; c < nx * ny; c++) cellStart[c + 1] += cellStart[c];
    const fill = cellStart.slice(0, nx * ny);
    // Stable counting sort: items stay sorted by sum of maxima in each cell.
    for (let j = 0; j < s.size; j++) s.items[fill[s.cell[j]]++] = j;
    return { m, n, s, tube, min1, min2, w1, w2, nx, ny, cellStart };
  }

  _scanBases(bases, grid, target, onHit) {
    const { m, n, s, tube, min1, min2, w1, w2, nx, ny, cellStart } = grid;
    const { proj1, proj2, items, max: smax } = s;
    const bp1 = this._baseProj1;
    const bp2 = this._baseProj2;
    let found = false;
    for (let bi = 0; bi < bases.length; bi++) {
      const i = bases[bi];
      const q1lo = tube.p1lo - bp1[i];
      const q1hi = tube.p1hi - bp1[i];
      const q2lo = tube.p2lo - bp2[i];
      const q2hi = tube.p2hi - bp2[i];
      const q3lo = tube.vmLo - this._baseMax[i];
      const q3hi = tube.vmHi - this._baseMax[i];
      if (q3hi < 0) continue;
      const x0 = Math.max(0, Math.floor((q1lo - min1) / w1));
      const x1 = Math.min(nx - 1, Math.floor((q1hi - min1) / w1));
      const y0 = Math.max(0, Math.floor((q2lo - min2) / w2));
      const y1 = Math.min(ny - 1, Math.floor((q2hi - min2) / w2));
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const cell = x * ny + y;
          const end = cellStart[cell + 1];
          let e = cellStart[cell];
          let right = end;
          while (e < right) { // first item with sum of maxima >= q3lo
            const mid = (e + right) >>> 1;
            if (smax[items[mid]] < q3lo) e = mid + 1;
            else right = mid;
          }
          for (; e < end; e++) {
            const j = items[e];
            if (smax[j] > q3hi) break;
            if (proj1[j] < q1lo || proj1[j] > q1hi || proj2[j] < q2lo || proj2[j] > q2hi) continue;
            const color = mixSums(
              this._baseR[i] + s.r[j],
              this._baseG[i] + s.g[j],
              this._baseB[i] + s.b[j],
              this._baseMax[i] + smax[j],
              n,
            );
            if (color === target) {
              onHit(i, j, m);
              found = true;
            }
          }
        }
      }
    }
    return found;
  }
}

// Reorders one size group by sum of maxima (ties keep enumeration order).
function sortByMax(s) {
  const keys = new Float64Array(s.size);
  for (let j = 0; j < s.size; j++) keys[j] = s.max[j] * 2 ** 21 + j;
  keys.sort();
  const permute = (array) => {
    const copy = array.slice();
    for (let j = 0; j < s.size; j++) array[j] = copy[keys[j] % 2 ** 21];
  };
  permute(s.r);
  permute(s.g);
  permute(s.b);
  permute(s.max);
  permute(s.packed);
}
