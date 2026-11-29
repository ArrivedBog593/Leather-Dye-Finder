// Measures memory and query time of each engine part in Node.
// Run: node --expose-gc tools/measure.mjs
import { buildTable } from '../src/leather-dye.js';
import { ColorFinder } from '../src/nearest.js';
import { TwoStepSearch } from '../src/two-step.js';

if (typeof globalThis.gc !== 'function') {
  console.error('Run with: node --expose-gc tools/measure.mjs');
  process.exit(1);
}

// JS heap plus typed-array backing stores (which live outside the heap).
// Typed-array backing stores are released after GC, on a later tick, so
// collect, yield, and collect again before reading.
const used = async () => {
  for (let i = 0; i < 3; i++) {
    globalThis.gc();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const m = process.memoryUsage();
  return m.heapUsed + m.arrayBuffers;
};
const mb = (bytes) => `${(bytes / 2 ** 20).toFixed(1)} MiB`;

const keep = [];
let before = await used();
const step = async (name, build) => {
  const start = performance.now();
  const value = build();
  const ms = performance.now() - start;
  keep.push(value);
  const after = await used();
  console.log(`${name.padEnd(28)} ${mb(after - before).padStart(10)}  ${ms.toFixed(0).padStart(5)} ms`);
  before = after;
  return value;
};

const baseline = await used();
before = baseline;
const table = await step('1-step table', () => buildTable());
const finder = await step('k-d tree (OKLab)', () => new ColorFinder(table));
const twoStep = await step('two-step search', () => new TwoStepSearch(table));
console.log(`${'total retained'.padEnd(28)} ${mb((await used()) - baseline).padStart(10)}`);

// Peak during queries: sample memory right after each query, before GC.
let seed = 4242;
const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) & 0xFFFFFF;
const times = [];
let peak = 0;
const settled = await used();
for (let i = 0; i < 500; i++) {
  const color = random();
  const start = performance.now();
  if (!table.lookup(color)) {
    finder.nearest(color, 5);
    twoStep.findBest(color);
  }
  times.push(performance.now() - start);
  const m = process.memoryUsage();
  peak = Math.max(peak, m.heapUsed + m.arrayBuffers - settled);
}
times.sort((a, b) => a - b);
const at = (q) => times[Math.min(times.length - 1, Math.floor(times.length * q))].toFixed(0);
console.log(`queries (500 random colors): median ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms`);
console.log(`extra memory at peak during queries (before GC): ${mb(peak)}`);
