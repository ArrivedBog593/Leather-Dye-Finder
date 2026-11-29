import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DYES, buildTable, dyeIndex, mix, toHex } from '../src/leather-dye.js';
import { TwoStepSearch, compareTwoStep } from '../src/two-step.js';
import { DyeEngine } from '../src/engine.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/two-step.json', import.meta.url), 'utf8'));
const parseHex = (s) => parseInt(s.slice(1), 16);
const ids = (dyes) => dyes.map((i) => DYES[i].id);
const repeat = (n, dye) => new Array(n).fill(dye);

const engine = new DyeEngine();
const { table, twoStep: search } = engine;

// Counting every solution cannot stop early (~0.2 s per color), so full
// counts are checked on an evenly spaced subset of the cheaper cases.
const MAX_COUNTED_SOLUTIONS = 20_000;
const COUNTED_CASES = 40;

function assertValidRecipe(recipe, target) {
  const [step1, step2] = recipe.steps;
  assert.equal(mix(step1.dyes), step1.color, 'step 1 color');
  assert.equal(mix(step2.dyes, step1.color), target, 'step 2 color');
  assert.equal(step2.color, target);
  assert.equal(recipe.total, step1.dyes.length + step2.dyes.length);
  assert.equal(recipe.distinct, new Set([...step1.dyes, ...step2.dyes]).size);
  assert.equal(step1.inventoryGrid, step1.dyes.length <= 3);
  assert.equal(step2.inventoryGrid, step2.dyes.length <= 3);
  assert.equal(table.lookup(step1.color).count, step1.dyes.length, 'step 1 uses the cheapest recipe for its color');
}

test('#A6352D: 322 two-step solutions, minimum 10 dyes, 4 tied', () => {
  const target = 0xA6352D;
  assert.equal(table.lookup(target), null);
  assert.equal(search.countSolutions(target).solutions, 322);
  const best = search.findBest(target);
  assert.equal(best.length, 4);
  for (const r of best) {
    assert.equal(r.total, 10);
    assertValidRecipe(r, target);
  }
  const summary = best.map((r) => `${ids(r.steps[0].dyes)} -> ${toHex(r.steps[0].color)} | ${ids(r.steps[1].dyes)}`);
  assert.ok(summary.includes('magenta,yellow,gray,black,black -> #785951 | red,red,red,red,red'));
  assert.ok(summary.includes('yellow,gray,purple,red,black,black -> #7F514D | red,red,red,red'));
});

test('how dyes are split between steps changes the result', () => {
  const first = mix(['magenta', 'yellow', 'gray', 'black', 'black']);
  assert.equal(toHex(first), '#785951');
  assert.equal(toHex(mix(repeat(5, 'red'), first)), '#A6352D');
  const redsFirst = mix([...repeat(5, 'red'), 'black', 'black', 'gray']);
  assert.equal(toHex(mix(['yellow', 'magenta'], redsFirst)), '#C17161');
  assert.equal(toHex(mix(['magenta', 'yellow', 'gray', 'black', 'black'], mix(repeat(5, 'red')))), '#81514A');
});

test(`matches the brute-force oracle on ${fixture.cases.length} sampled colors`, () => {
  const countable = fixture.cases.filter((c) => c.twoStep && c.twoStep.solutions <= MAX_COUNTED_SOLUTIONS);
  const stride = Math.max(1, Math.floor(countable.length / COUNTED_CASES));
  const toCount = new Set(countable.filter((_, i) => i % stride === 0).slice(0, COUNTED_CASES));
  let counted = 0;
  for (const c of fixture.cases) {
    const target = parseHex(c.color);
    assert.equal(table.lookup(target)?.count ?? null, c.oneStepDyes, `${c.color} one-step`);
    const best = search.findBest(target);
    if (c.twoStep === null) {
      assert.deepEqual(best, [], `${c.color} should have no two-step recipe`);
      continue;
    }
    assert.ok(best.length > 0, `${c.color} has two-step recipes`);
    for (const r of best) {
      assert.equal(r.total, c.twoStep.minTotal, `${c.color} min total`);
      assertValidRecipe(r, target);
    }
    const got = best.map((r) => `${toHex(r.steps[0].color)} ${ids(r.steps[1].dyes)}`).sort();
    const want = c.twoStep.minimal.map((m) => `${m.base} ${m.step2.map((id) => DYES[dyeIndex(id)].id)}`).sort();
    assert.deepEqual(got, want, `${c.color} tied recipes`);
    for (let i = 1; i < best.length; i++) assert.ok(compareTwoStep(best[i - 1], best[i]) < 0, 'sorted');
    if (toCount.has(c)) {
      assert.equal(search.countSolutions(target).solutions, c.twoStep.solutions, `${c.color} solution count`);
      counted++;
    }
  }
  assert.equal(counted, COUNTED_CASES, 'solution counts checked');
});

test('engine returns the 1-step and 2-step options side by side', () => {
  const r = engine.find(0xA6352D);
  assert.equal(r.oneStep.exact, false);
  assert.equal(toHex(r.oneStep.color), '#A73528');
  assert.ok(r.oneStep.deltaE > 0 && r.oneStep.deltaE < 1);
  assert.equal(r.suggestions.length, 5);
  assert.equal(r.twoStep.recipe.total, 10);
  assert.equal(r.twoStep.alternatives.length, 3);
  assert.deepEqual(ids(r.twoStep.recipe.steps[1].dyes), repeat(5, 'red'));
  assert.deepEqual(structuredClone(r), r, 'plain data for postMessage');

  const exact = engine.find(0xB02E26);
  assert.equal(exact.oneStep.exact, true);
  assert.equal(exact.oneStep.deltaE, 0);
  assert.deepEqual(exact.suggestions, []);
  assert.equal(exact.twoStep, null);

  const outOfReach = engine.find(0xFF0000);
  assert.equal(outOfReach.oneStep.exact, false);
  assert.equal(outOfReach.twoStep, null);
  assert.throws(() => engine.find(-1), RangeError);
});

test('two-step search works on its own table instance', () => {
  const own = new TwoStepSearch(buildTable());
  assert.equal(own.findBest(0xA6352D)[0].total, 10);
  assert.deepEqual(own.findBest(0x000000), []);
});
