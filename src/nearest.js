// Nearest reachable color search in OKLab, backed by a k-d tree.
//
// Distances are Euclidean in OKLab (Björn Ottosson, 2020), reported as
// deltaE = 100 × distance. As a rough guide, deltaE ≈ 2 is about the smallest
// difference people notice side by side.

/** Default number of suggestions. */
export const DEFAULT_SUGGESTIONS = 5;

const LEAF_SIZE = 8;

// sRGB 8-bit channel -> linear light.
const LINEAR = new Float64Array(256);
for (let c = 0; c < 256; c++) {
  const v = c / 255;
  LINEAR[c] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** Converts 0xRRGGBB to OKLab [L, a, b] (L in 0..1). */
export function srgbToOklab(color) {
  return oklabInto(color, [0, 0, 0], 0);
}

function oklabInto(color, out, offset) {
  const r = LINEAR[(color >> 16) & 0xFF];
  const g = LINEAR[(color >> 8) & 0xFF];
  const b = LINEAR[color & 0xFF];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  out[offset] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  out[offset + 1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  out[offset + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return out;
}

/** Perceptual difference between two 0xRRGGBB colors (100 × OKLab distance). */
export function deltaE(color1, color2) {
  const p = srgbToOklab(color1);
  const q = srgbToOklab(color2);
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * Finds the reachable colors closest to any requested color.
 * Building it converts every table color to OKLab and builds a k-d tree; after
 * that each query visits a few hundred points instead of all ~606k.
 */
export class ColorFinder {
  /** @param {import('./leather-dye.js').DyeTable} table */
  constructor(table) {
    this.table = table;
    const n = table.size;
    const points = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) oklabInto(table.colors[i], points, i * 3);
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    this._axes = buildKdTree(points, order);
    // After the build, points[pos * 3 ..] holds the OKLab of slot order[pos].
    this._points = points;
    this._order = order;
  }

  /**
   * The k reachable colors closest to `color`, closest first (ties by lower
   * 0xRRGGBB). A reachable color comes first with deltaE 0.
   *
   * @returns {Array<{color: number, dyes: number[], count: number, distinct: number,
   *   inventoryGrid: boolean, deltaE: number}>}
   */
  nearest(color, k = DEFAULT_SUGGESTIONS) {
    if (!Number.isInteger(k) || k < 1) throw new RangeError('k must be a positive integer');
    k = Math.min(k, this.table.size);
    const q = srgbToOklab(color);
    const points = this._points;
    const order = this._order;
    const axes = this._axes;
    const colors = this.table.colors;
    // Best k so far, sorted by (distance², color).
    const bestDist = new Float64Array(k).fill(Infinity);
    const bestSlot = new Int32Array(k).fill(-1);

    const consider = (pos) => {
      const o = pos * 3;
      const dL = q[0] - points[o];
      const dA = q[1] - points[o + 1];
      const dB = q[2] - points[o + 2];
      const d = dL * dL + dA * dA + dB * dB;
      const slot = order[pos];
      const c = colors[slot];
      let j = k - 1;
      if (d > bestDist[j] || (d === bestDist[j] && bestSlot[j] >= 0 && c >= colors[bestSlot[j]])) return;
      while (j > 0 && (d < bestDist[j - 1] || (d === bestDist[j - 1] && c < colors[bestSlot[j - 1]]))) {
        bestDist[j] = bestDist[j - 1];
        bestSlot[j] = bestSlot[j - 1];
        j--;
      }
      bestDist[j] = d;
      bestSlot[j] = slot;
    };

    const visit = (lo, hi) => {
      if (hi - lo <= LEAF_SIZE) {
        for (let i = lo; i < hi; i++) consider(i);
        return;
      }
      const mid = (lo + hi) >>> 1;
      const axis = axes[mid];
      consider(mid);
      const d = q[axis] - points[mid * 3 + axis];
      // <= keeps exact ties reachable, so results match a brute-force scan.
      if (d < 0) {
        visit(lo, mid);
        if (d * d <= bestDist[k - 1]) visit(mid + 1, hi);
      } else {
        visit(mid + 1, hi);
        if (d * d <= bestDist[k - 1]) visit(lo, mid);
      }
    };
    visit(0, order.length);

    const result = [];
    for (let j = 0; j < k; j++) {
      result.push({ ...this.table.recipeAt(bestSlot[j]), deltaE: 100 * Math.sqrt(bestDist[j]) });
    }
    return result;
  }

  /**
   * Every reachable color with deltaE <= maxDeltaE from `color`, closest first
   * (ties by lower 0xRRGGBB). deltaE values match nearest() exactly.
   */
  within(color, maxDeltaE) {
    if (!(maxDeltaE >= 0)) throw new RangeError('maxDeltaE must be >= 0');
    const q = srgbToOklab(color);
    const radius = maxDeltaE / 100;
    const radius2 = radius * radius;
    const points = this._points;
    const axes = this._axes;
    const found = [];

    const test = (pos) => {
      const o = pos * 3;
      const dL = q[0] - points[o];
      const dA = q[1] - points[o + 1];
      const dB = q[2] - points[o + 2];
      const d = dL * dL + dA * dA + dB * dB;
      if (d <= radius2) found.push({ pos, d });
    };
    const visit = (lo, hi) => {
      if (hi - lo <= LEAF_SIZE) {
        for (let i = lo; i < hi; i++) test(i);
        return;
      }
      const mid = (lo + hi) >>> 1;
      const axis = axes[mid];
      test(mid);
      const d = q[axis] - points[mid * 3 + axis];
      if (d <= radius) visit(lo, mid); // left side holds coordinates <= the split
      if (d >= -radius) visit(mid + 1, hi); // right side holds coordinates >= the split
    };
    visit(0, this._order.length);

    const colors = this.table.colors;
    found.sort((a, b) => a.d - b.d || colors[this._order[a.pos]] - colors[this._order[b.pos]]);
    return found.map(({ pos, d }) => ({ ...this.table.recipeAt(this._order[pos]), deltaE: 100 * Math.sqrt(d) }));
  }

  /**
   * Exact recipe if the color is reachable; otherwise the closest suggestions.
   *
   * @returns {{query: number, exact: object|null, suggestions: object[]}}
   */
  find(color, k = DEFAULT_SUGGESTIONS) {
    const exact = this.table.lookup(color);
    return { query: color, exact, suggestions: exact ? [] : this.nearest(color, k) };
  }
}

// Implicit k-d tree, built in place. Points (3 coords each) and `order`
// (position -> table slot) are permuted together so that each range [lo, hi)
// holds its median at (lo + hi) >>> 1, split on axes[median] (the axis of
// largest spread). Ranges of LEAF_SIZE or fewer points are scanned directly.
// Keeping coordinates in tree order makes both build and search read memory
// sequentially.
function buildKdTree(points, order) {
  const axes = new Uint8Array(order.length);

  const build = (lo, hi) => {
    if (hi - lo <= LEAF_SIZE) return;
    let axis = 0;
    let widest = -1;
    for (let a = 0; a < 3; a++) {
      let min = Infinity;
      let max = -Infinity;
      for (let o = lo * 3 + a, end = hi * 3; o < end; o += 3) {
        const v = points[o];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (max - min > widest) {
        widest = max - min;
        axis = a;
      }
    }
    const mid = (lo + hi) >>> 1;
    select(points, order, lo, hi - 1, mid, axis);
    axes[mid] = axis;
    build(lo, mid);
    build(mid + 1, hi);
  };
  build(0, order.length);
  return axes;
}

// Wirth's selection: reorders positions left..right so position k holds the
// k-th smallest coordinate on `axis`, with smaller-or-equal before it and
// larger-or-equal after.
function select(points, order, left, right, k, axis) {
  while (left < right) {
    const pivot = points[k * 3 + axis];
    let i = left;
    let j = right;
    do {
      while (points[i * 3 + axis] < pivot) i++;
      while (pivot < points[j * 3 + axis]) j--;
      if (i <= j) {
        swap(points, order, i, j);
        i++;
        j--;
      }
    } while (i <= j);
    if (j < k) left = i;
    if (k < i) right = j;
  }
}

function swap(points, order, i, j) {
  const t = order[i];
  order[i] = order[j];
  order[j] = t;
  for (let a = 0, oi = i * 3, oj = j * 3; a < 3; a++, oi++, oj++) {
    const v = points[oi];
    points[oi] = points[oj];
    points[oj] = v;
  }
}
