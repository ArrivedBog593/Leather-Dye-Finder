import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTable, mix, toHex } from '../src/leather-dye.js';
import { ColorFinder, DEFAULT_SUGGESTIONS, deltaE, srgbToOklab } from '../src/nearest.js';

const table = buildTable();
const finder = new ColorFinder(table);

// Linear scan over every color with the same metric and tie rule (distance,
// then lower color), keeping the best k in a small sorted list.
const allLab = new Float64Array(table.size * 3);
table.colors.forEach((c, i) => allLab.set(srgbToOklab(c), i * 3));
function bruteForce(color, k) {
  const q = srgbToOklab(color);
  const best = [];
  const before = (a, b) => a.d < b.d || (a.d === b.d && a.color < b.color);
  for (let i = 0; i < table.size; i++) {
    const dL = q[0] - allLab[i * 3];
    const dA = q[1] - allLab[i * 3 + 1];
    const dB = q[2] - allLab[i * 3 + 2];
    const cand = { d: dL * dL + dA * dA + dB * dB, color: table.colors[i] };
    if (best.length === k && !before(cand, best[k - 1])) continue;
    let j = best.findIndex((b) => before(cand, b));
    if (j < 0) j = best.length;
    best.splice(j, 0, cand);
    if (best.length > k) best.pop();
  }
  return best.map(({ d, color: c }) => ({ color: c, deltaE: 100 * Math.sqrt(d) }));
}

const summary = (list) => list.map((r) => ({ color: toHex(r.color), deltaE: r.deltaE }));

test('OKLab conversion matches reference values', () => {
  const close = (actual, expected) => actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-6, `${actual} vs ${expected}`));
  close(srgbToOklab(0xFFFFFF), [1, 0, 0]);
  close(srgbToOklab(0x000000), [0, 0, 0]);
  close(srgbToOklab(0xFF0000), [0.627955, 0.224863, 0.125846]);
  assert.equal(deltaE(0xA6352D, 0xA6352D), 0);
  assert.equal(deltaE(0xA6352D, 0xA4322B), deltaE(0xA4322B, 0xA6352D));
});

test('#A6352D has no exact recipe; suggestions include the nearest RGB neighbors', () => {
  const result = finder.find(0xA6352D);
  assert.equal(result.exact, null);
  assert.equal(result.suggestions.length, DEFAULT_SUGGESTIONS);
  const byHex = new Map(result.suggestions.map((s) => [toHex(s.color), s]));
  const expected = {
    '#A4322B': ['gray', 'red', 'red', 'red', 'red', 'red', 'red', 'red'],
    '#A43729': ['brown', 'red', 'red', 'red'],
    '#A73528': ['brown', 'red', 'red', 'red', 'red'],
  };
  for (const [hex, dyes] of Object.entries(expected)) {
    const s = byHex.get(hex);
    assert.ok(s, `${hex} missing from ${[...byHex.keys()]}`);
    assert.equal(toHex(mix(dyes)), hex);
    assert.equal(toHex(mix(s.dyes)), hex);
    assert.equal(s.count, dyes.length);
  }
  // In OKLab the 5-dye recipe is the closest one.
  assert.equal(toHex(result.suggestions[0].color), '#A73528');
});

test('unreachable colors get 5 sorted, non-exact suggestions with valid recipes', () => {
  for (const color of [0xA6352D, 0xFF0000, 0x00FF00, 0x0000FF, 0x000000, 0xFFFFFF, 0xFF00FF, 0x123456]) {
    assert.equal(table.lookup(color), null, `${toHex(color)} should be unreachable`);
    const { suggestions } = finder.find(color);
    assert.equal(suggestions.length, 5);
    for (let j = 0; j < suggestions.length; j++) {
      const s = suggestions[j];
      assert.ok(s.deltaE > 0);
      assert.equal(mix(s.dyes), s.color);
      assert.ok(Math.abs(s.deltaE - deltaE(color, s.color)) < 1e-9);
      if (j > 0) assert.ok(s.deltaE >= suggestions[j - 1].deltaE);
    }
  }
});

test('reachable colors return the exact recipe and no suggestions', () => {
  const red = finder.find(0xB02E26);
  assert.deepEqual(red.exact.dyes, [14]);
  assert.deepEqual(red.suggestions, []);
  const first = finder.nearest(0xAE4368)[0];
  assert.equal(first.color, 0xAE4368);
  assert.equal(first.deltaE, 0);
});

test('k-d tree results equal a brute-force scan', () => {
  let seed = 12345;
  const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) & 0xFFFFFF;
  const queries = [0x000000, 0xFFFFFF, 0xFF0000, 0x00FF00, 0x0000FF, 0xA6352D];
  for (let i = 0; i < 150; i++) queries.push(random());
  for (let i = 0; i < 30; i++) queries.push(table.colors[random() % table.size]);
  for (const q of queries) {
    const expected = summary(bruteForce(q, 12));
    for (const k of [1, 5, 12]) {
      assert.deepEqual(summary(finder.nearest(q, k)), expected.slice(0, k), `${toHex(q)} k=${k}`);
    }
  }
});

test('within(radius) returns exactly the colors a scan finds, in the same order', () => {
  let seed = 999;
  const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) & 0xFFFFFF;
  for (let i = 0; i < 25; i++) {
    const q = random();
    const radius = finder.nearest(q, 1)[0].deltaE + 0.5;
    const got = summary(finder.within(q, radius));
    const qLab = srgbToOklab(q);
    const want = [];
    for (let s = 0; s < table.size; s++) {
      const dL = qLab[0] - allLab[s * 3];
      const dA = qLab[1] - allLab[s * 3 + 1];
      const dB = qLab[2] - allLab[s * 3 + 2];
      const d = dL * dL + dA * dA + dB * dB;
      if (d <= (radius / 100) ** 2) want.push({ d, color: table.colors[s] });
    }
    want.sort((a, b) => a.d - b.d || a.color - b.color);
    assert.deepEqual(got, summary(want.map(({ d, color }) => ({ color, deltaE: 100 * Math.sqrt(d) }))), toHex(q));
    assert.ok(got.length >= 1);
  }
  assert.deepEqual(finder.within(0xB02E26, 0).map((r) => r.color), [0xB02E26]);
  assert.throws(() => finder.within(0, -1), RangeError);
});

test('nearest validates k', () => {
  assert.throws(() => finder.nearest(0, 0), RangeError);
  assert.throws(() => finder.nearest(0, 1.5), RangeError);
});
