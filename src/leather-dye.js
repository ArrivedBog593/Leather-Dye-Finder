// Leather armor dye math for Minecraft Java Edition 1.21.1 – 26.3.
//
// Reproduces the game's crafting-table dye formula bit for bit, including the
// 32-bit float rescale step (emulated with Math.fround). No dependencies; runs
// in browsers and in Node as an ES module.
//
// Colors are plain integers 0xRRGGBB. Dyes are referenced by index (0–15, the
// game's DyeColor id order) or by id string ('red', 'light_blue', ...).

/** Most dyes one craft can take: 3×3 grid minus the armor slot. */
export const MAX_DYES = 8;

/** Most dyes that fit in the 2×2 inventory crafting grid (no table needed). */
export const INVENTORY_GRID_MAX_DYES = 3;

/** The 16 dyes in DyeColor id order, with the RGB the dye recipe uses. */
export const DYES = Object.freeze([
  { id: 'white', rgb: 0xF9FFFE },
  { id: 'orange', rgb: 0xF9801D },
  { id: 'magenta', rgb: 0xC74EBD },
  { id: 'light_blue', rgb: 0x3AB3DA },
  { id: 'yellow', rgb: 0xFED83D },
  { id: 'lime', rgb: 0x80C71F },
  { id: 'pink', rgb: 0xF38BAA },
  { id: 'gray', rgb: 0x474F52 },
  { id: 'light_gray', rgb: 0x9D9D97 },
  { id: 'cyan', rgb: 0x169C9C },
  { id: 'purple', rgb: 0x8932B8 },
  { id: 'blue', rgb: 0x3C44AA },
  { id: 'brown', rgb: 0x835432 },
  { id: 'green', rgb: 0x5E7C16 },
  { id: 'red', rgb: 0xB02E26 },
  { id: 'black', rgb: 0x1D1D21 },
].map(Object.freeze));

const DYE_COUNT = DYES.length;
const DYE_R = DYES.map((d) => (d.rgb >> 16) & 0xFF);
const DYE_G = DYES.map((d) => (d.rgb >> 8) & 0xFF);
const DYE_B = DYES.map((d) => d.rgb & 0xFF);
const DYE_MAX = DYES.map((_, i) => Math.max(DYE_R[i], DYE_G[i], DYE_B[i]));
const DYE_INDEX_BY_ID = new Map(DYES.map((d, i) => [d.id, i]));

/** Resolves a dye index or id string to its index, or throws. */
export function dyeIndex(dye) {
  if (Number.isInteger(dye) && dye >= 0 && dye < DYE_COUNT) return dye;
  const index = DYE_INDEX_BY_ID.get(dye);
  if (index === undefined) throw new RangeError(`Unknown dye: ${String(dye)}`);
  return index;
}

/** Formats 0xRRGGBB as '#RRGGBB', the way the F3+H tooltip shows it. */
export function toHex(color) {
  return '#' + color.toString(16).toUpperCase().padStart(6, '0');
}

function checkColor(color, name) {
  if (!Number.isInteger(color) || color < 0 || color > 0xFFFFFF) {
    throw new RangeError(`${name} must be an integer 0x000000–0xFFFFFF, got ${String(color)}`);
  }
}

// Java: (int)((float)channel * f / maxChannel). Each float operation rounds to
// float32. Doing the multiply and divide in double and rounding with fround
// gives the same float32 result, because double has more than twice float's
// precision. A 0/0 NaN would become 0 through the shifts in finish(), as Java's
// (int)NaN does; vanilla dyes never produce it.
export function rescale(channel, f, maxChannel) {
  return Math.trunc(Math.fround(Math.fround(channel * f) / maxChannel));
}

/**
 * Steps after the sums: integer average, then the float brightness rescale.
 * Low-level form of mix() for callers that already hold the sums of all
 * entries (base color included): channel sums, sum of per-entry maxima, and
 * the entry count n.
 */
export function mixSums(sumR, sumG, sumB, sumMax, n) {
  return finish(sumR, sumG, sumB, sumMax, n);
}

function finish(sumR, sumG, sumB, sumMax, n) {
  const r = Math.trunc(sumR / n); // Java int division (all operands >= 0)
  const g = Math.trunc(sumG / n);
  const b = Math.trunc(sumB / n);
  const f = Math.fround(sumMax / n); // (float)sumMax / (float)n
  const maxChannel = Math.max(r, g, b); // exact in float32
  return (rescale(r, f, maxChannel) << 16) | (rescale(g, f, maxChannel) << 8) | rescale(b, f, maxChannel);
}

/**
 * Color that one crafting step gives.
 *
 * @param {Array<number|string>} dyes 1–8 dyes (index or id); order does not matter.
 * @param {number} [baseColor] Current color of an already dyed piece (0xRRGGBB).
 *   It counts as one more entry in the average. Omit it for undyed armor: its
 *   default leather brown does not take part in the mix.
 * @returns {number} Resulting color, 0xRRGGBB.
 */
export function mix(dyes, baseColor) {
  if (!Array.isArray(dyes) || dyes.length < 1 || dyes.length > MAX_DYES) {
    throw new RangeError(`A dye craft takes 1–${MAX_DYES} dyes`);
  }
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumMax = 0;
  let n = 0;
  if (baseColor !== undefined && baseColor !== null) {
    checkColor(baseColor, 'baseColor');
    const r = (baseColor >> 16) & 0xFF;
    const g = (baseColor >> 8) & 0xFF;
    const b = baseColor & 0xFF;
    sumR += r;
    sumG += g;
    sumB += b;
    sumMax += Math.max(r, g, b);
    n++;
  }
  for (const dye of dyes) {
    const i = dyeIndex(dye);
    sumR += DYE_R[i];
    sumG += DYE_G[i];
    sumB += DYE_B[i];
    sumMax += DYE_MAX[i];
    n++;
  }
  return finish(sumR, sumG, sumB, sumMax, n);
}

// A combination is packed into one 32-bit int as up to 8 dye indices,
// 4 bits each, in non-decreasing order (index k in bits 4k..4k+3), plus a
// separate dye count.

function unpack(packed, count) {
  const dyes = new Array(count);
  for (let k = 0; k < count; k++) dyes[k] = (packed >>> (4 * k)) & 0xF;
  return dyes;
}

/**
 * Visits every multiset of 1..maxDyes dyes once, in lexicographic order of
 * the sorted index list ([0], [0,0], [0,0,0], ..., [15]).
 *
 * @param {(color: number, packed: number, count: number, distinct: number) => void} visit
 * @param {{maxDyes?: number, baseColor?: number}} [options]
 * @returns {number} Number of combinations visited.
 */
export function forEachCombination(visit, { maxDyes = MAX_DYES, baseColor } = {}) {
  if (!Number.isInteger(maxDyes) || maxDyes < 1 || maxDyes > MAX_DYES) {
    throw new RangeError(`maxDyes must be 1–${MAX_DYES}`);
  }
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumMax = 0;
  let n = 0;
  if (baseColor !== undefined && baseColor !== null) {
    checkColor(baseColor, 'baseColor');
    sumR = (baseColor >> 16) & 0xFF;
    sumG = (baseColor >> 8) & 0xFF;
    sumB = baseColor & 0xFF;
    sumMax = Math.max(sumR, sumG, sumB);
    n = 1;
  }
  let visited = 0;

  const walk = (start, depth, packed, distinct, last) => {
    for (let i = start; i < DYE_COUNT; i++) {
      sumR += DYE_R[i];
      sumG += DYE_G[i];
      sumB += DYE_B[i];
      sumMax += DYE_MAX[i];
      n++;
      const p = packed | (i << (4 * depth));
      const d = i === last ? distinct : distinct + 1;
      visit(finish(sumR, sumG, sumB, sumMax, n), p, depth + 1, d);
      visited++;
      if (depth + 1 < maxDyes) walk(i, depth + 1, p, d, i);
      sumR -= DYE_R[i];
      sumG -= DYE_G[i];
      sumB -= DYE_B[i];
      sumMax -= DYE_MAX[i];
      n--;
    }
  };
  walk(0, 0, 0, 0, -1);
  return visited;
}

// Open-addressing hash from color to slot. 2^21 buckets keep the load under
// 30% for the ~606k colors, in 8 MB instead of a Map's tens of MB.
const HASH_BITS = 21;
const HASH_MASK = (1 << HASH_BITS) - 1;
const hashColor = (color) => Math.imul(color, 0x9E3779B1) >>> (32 - HASH_BITS);

/** Reachable colors and the best one-step recipe for each. */
export class DyeTable {
  constructor(colors, packed, counts, distincts, buckets, combinations) {
    /** Reachable colors (0xRRGGBB), in discovery order. */
    this.colors = colors;
    this._packed = packed;
    this._counts = counts;
    this._distincts = distincts;
    this._buckets = buckets;
    /** How many dye combinations were evaluated to build the table. */
    this.combinations = combinations;
  }

  /** Number of distinct reachable colors. */
  get size() {
    return this.colors.length;
  }

  /** Slot index of a color, or -1 if no recipe reaches it. */
  indexOf(color) {
    for (let h = hashColor(color); ; h = (h + 1) & HASH_MASK) {
      const slot = this._buckets[h];
      if (slot === 0) return -1;
      if (this.colors[slot - 1] === color) return slot - 1;
    }
  }

  /** Dye count of the recipe stored in a slot. */
  countAt(i) {
    return this._counts[i];
  }

  /** Best recipe for an exact color, or null if it is unreachable. */
  lookup(color) {
    const i = this.indexOf(color);
    return i < 0 ? null : this.recipeAt(i);
  }

  /** Recipe stored in a slot. */
  recipeAt(i) {
    const count = this._counts[i];
    return {
      color: this.colors[i],
      dyes: unpack(this._packed[i], count),
      count,
      distinct: this._distincts[i],
      inventoryGrid: count <= INVENTORY_GRID_MAX_DYES,
    };
  }
}

/**
 * Builds the color -> best recipe table from every combination of 1..maxDyes
 * dyes in a single craft. Best = fewest dyes; ties go to fewest distinct dye
 * types, then to the first combination in forEachCombination order.
 *
 * @param {{maxDyes?: number, baseColor?: number}} [options] Pass baseColor for
 *   a piece that is already dyed; omit it for undyed armor.
 * @returns {DyeTable}
 */
export function buildTable(options = {}) {
  let capacity = 1 << 16;
  let colors = new Uint32Array(capacity);
  let packed = new Uint32Array(capacity);
  let counts = new Uint8Array(capacity);
  let distincts = new Uint8Array(capacity);
  const buckets = new Uint32Array(1 << HASH_BITS); // slot + 1; 0 = empty
  let size = 0;

  const combinations = forEachCombination((color, p, count, distinct) => {
    let h = hashColor(color);
    for (;;) {
      const slot = buckets[h];
      if (slot === 0) break;
      const i = slot - 1;
      if (colors[i] === color) {
        if (count < counts[i] || (count === counts[i] && distinct < distincts[i])) {
          packed[i] = p;
          counts[i] = count;
          distincts[i] = distinct;
        }
        return;
      }
      h = (h + 1) & HASH_MASK;
    }
    if (size === capacity) {
      capacity *= 2;
      colors = grow(colors, capacity);
      packed = grow(packed, capacity);
      counts = grow(counts, capacity);
      distincts = grow(distincts, capacity);
    }
    colors[size] = color;
    packed[size] = p;
    counts[size] = count;
    distincts[size] = distinct;
    buckets[h] = ++size;
  }, options);

  return new DyeTable(
    colors.slice(0, size),
    packed.slice(0, size),
    counts.slice(0, size),
    distincts.slice(0, size),
    buckets,
    combinations,
  );
}

function grow(array, capacity) {
  const next = new array.constructor(capacity);
  next.set(array);
  return next;
}
