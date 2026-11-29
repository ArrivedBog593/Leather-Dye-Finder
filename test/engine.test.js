import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mix, toHex } from '../src/leather-dye.js';
import { deltaE, srgbToOklab } from '../src/nearest.js';
import {
  CHEAPER_MAX_EXTRA_DELTA_E, CHEAPER_MAX_RESULT_DELTA_E, CHEAPER_MIN_SAVED, CHEAPER_MIN_SAVED_WHEN_EXACT, DyeEngine,
} from '../src/engine.js';

const engine = new DyeEngine();
const { table } = engine;

// Same arithmetic as the k-d tree, so thresholds compare equal values.
const allLab = new Float64Array(table.size * 3);
table.colors.forEach((c, i) => allLab.set(srgbToOklab(c), i * 3));
function cheaperByScan(query, precise, minSaved) {
  const q = srgbToOklab(query);
  const limit = precise.deltaE + CHEAPER_MAX_EXTRA_DELTA_E;
  let best = null;
  for (let s = 0; s < table.size; s++) {
    const dL = q[0] - allLab[s * 3];
    const dA = q[1] - allLab[s * 3 + 1];
    const dB = q[2] - allLab[s * 3 + 2];
    const distance = 100 * Math.sqrt(dL * dL + dA * dA + dB * dB);
    const count = table.countAt(s);
    if (distance >= limit || count > precise.count - minSaved) continue;
    const color = table.colors[s];
    if (deltaE(color, precise.color) >= CHEAPER_MAX_RESULT_DELTA_E) continue;
    if (!best || count < best.count || (count === best.count && (distance < best.deltaE || (distance === best.deltaE && color < best.color)))) {
      best = { color, count, deltaE: distance };
    }
  }
  return best;
}

test('cheaper option is the cheapest recipe within +0.5 dE that looks like the precise one, ties to the closest', () => {
  let seed = 31337;
  const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
  const queries = [0x808080, 0xA6352D, 0xFF0000, 0x00FF00, 0xA06540, 0x9B9C95];
  for (let i = 0; i < 15; i++) queries.push(random() & 0xFFFFFF);
  for (let i = 0; i < 10; i++) queries.push(table.colors[random() % table.size]);
  for (const q of queries) {
    const r = engine.find(q);
    const minSaved = r.oneStep.exact ? CHEAPER_MIN_SAVED_WHEN_EXACT : CHEAPER_MIN_SAVED;
    const want = cheaperByScan(q, r.oneStep, minSaved);
    if (want === null) {
      assert.equal(r.cheaper, null, toHex(q));
      continue;
    }
    assert.ok(r.cheaper, `${toHex(q)} should offer a cheaper recipe`);
    assert.equal(r.cheaper.color, want.color, toHex(q));
    assert.equal(r.cheaper.count, want.count);
    assert.equal(r.cheaper.saved, r.oneStep.count - r.cheaper.count);
    assert.ok(r.cheaper.saved >= minSaved);
    assert.ok(r.cheaper.deltaE - r.oneStep.deltaE < CHEAPER_MAX_EXTRA_DELTA_E);
    assert.ok(deltaE(r.cheaper.color, r.oneStep.color) < CHEAPER_MAX_RESULT_DELTA_E);
    assert.equal(mix(r.cheaper.dyes), r.cheaper.color);
  }
});

test('a cheaper color equally far from the request but unlike the precise one is not offered', () => {
  // #B5D92B (3 dyes) is within +0.5 dE of the request, like #A1D741 (8 dyes),
  // but the two differ by dE 2.59: one is visibly more yellow.
  const green = engine.find(0x00FF00);
  assert.equal(toHex(green.oneStep.color), '#A1D741');
  assert.ok(Math.abs(deltaE(0xB5D92B, 0xA1D741) - 2.59) < 0.01);
  assert.notEqual(green.cheaper?.color, 0xB5D92B);
  if (green.cheaper) assert.ok(deltaE(green.cheaper.color, green.oneStep.color) < CHEAPER_MAX_RESULT_DELTA_E);

  // Same situation for pure red: #D45721 is dE 2.16 from the precise #D85C3A.
  assert.notEqual(engine.find(0xFF0000).cheaper?.color, 0xD45721);
});

test('cheaper option on the reference colors', () => {
  const gray = engine.find(0x808080);
  assert.equal(toHex(gray.oneStep.color), '#7F8181');
  assert.equal(gray.oneStep.count, 8);
  assert.equal(toHex(gray.cheaper.color), '#81827E');
  assert.equal(gray.cheaper.saved, 4);

  // Brown + 3 red, dE 0.61 from the precise #A73528: still offered.
  const target = engine.find(0xA6352D);
  assert.equal(toHex(target.oneStep.color), '#A73528');
  assert.equal(toHex(target.cheaper.color), '#A43729');
  assert.deepEqual(target.cheaper.dyes, [12, 14, 14, 14]);
  assert.equal(target.cheaper.saved, 1);
  assert.ok(Math.abs(deltaE(target.cheaper.color, target.oneStep.color) - 0.61) < 0.01);
  assert.equal(target.twoStep.recipe.total, 10);

  // Exact in one craft with 8 dyes, but 1 Light Gray Dye is almost identical.
  const exact = engine.find(0x9B9C95);
  assert.equal(exact.oneStep.exact, true);
  assert.equal(exact.oneStep.count, 8);
  assert.equal(toHex(exact.cheaper.color), '#9D9D97');
  assert.equal(exact.cheaper.count, 1);
  assert.equal(exact.cheaper.saved, 7);
  assert.ok(exact.cheaper.deltaE < CHEAPER_MAX_EXTRA_DELTA_E);

  // A one-dye exact recipe cannot get any cheaper.
  assert.equal(engine.find(0xB02E26).cheaper, null);
  assert.deepEqual(structuredClone(exact), exact, 'plain data for postMessage');
});
