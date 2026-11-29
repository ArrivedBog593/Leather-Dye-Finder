import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DYES, MAX_DYES, buildTable, forEachCombination, mix, toHex } from '../src/leather-dye.js';

const golden = JSON.parse(readFileSync(new URL('./fixtures/golden.json', import.meta.url), 'utf8'));
const parseHex = (s) => parseInt(s.slice(1), 16);

test('dye colors match DyeColor.textureDiffuseColor (1.21.1)', () => {
  assert.deepEqual(DYES.map((d) => `${d.id} ${toHex(d.rgb)}`), [
    'white #F9FFFE', 'orange #F9801D', 'magenta #C74EBD', 'light_blue #3AB3DA',
    'yellow #FED83D', 'lime #80C71F', 'pink #F38BAA', 'gray #474F52',
    'light_gray #9D9D97', 'cyan #169C9C', 'purple #8932B8', 'blue #3C44AA',
    'brown #835432', 'green #5E7C16', 'red #B02E26', 'black #1D1D21',
  ]);
});

test('mix matches the Java float32 oracle bit for bit', () => {
  for (const c of golden.cases) {
    const base = c.base === null ? undefined : parseHex(c.base);
    assert.equal(toHex(mix(c.dyes, base)), c.color, `${c.note}: [${c.dyes}] base ${c.base}`);
  }
  assert.ok(golden.cases.some((c) => c.doubleWouldGive), 'fixture covers float-sensitive cases');
});

test('mix ignores dye order and accepts ids or indices', () => {
  assert.equal(mix(['red', 'blue', 'white']), mix([0, 11, 14]));
});

test('mix rejects crafts the grid cannot hold', () => {
  assert.throws(() => mix([]), RangeError);
  assert.throws(() => mix(new Array(MAX_DYES + 1).fill('red')), RangeError);
  assert.throws(() => mix(['nope']), RangeError);
  assert.throws(() => mix(['red'], 0x1000000), RangeError);
});

test('undyed armor, 1–8 dyes: 735,470 combinations and 606,315 colors', () => {
  const table = buildTable();
  assert.equal(table.combinations, 735_470);
  assert.equal(table.size, 606_315);
});

test('table keeps the best recipe: fewest dyes, then fewest dye types', () => {
  const table = buildTable();
  const best = new Map();
  forEachCombination((color, _packed, count, distinct) => {
    const key = count * 16 + distinct;
    if (!best.has(color) || key < best.get(color)) best.set(color, key);
  });
  for (let i = 0; i < table.size; i++) {
    const r = table.recipeAt(i);
    assert.equal(r.count * 16 + r.distinct, best.get(r.color));
    assert.equal(mix(r.dyes), r.color);
    assert.equal(new Set(r.dyes).size, r.distinct);
    assert.equal(r.inventoryGrid, r.count <= 3);
  }
  for (const dye of DYES) assert.equal(table.lookup(dye.rgb).count, 1);
  assert.equal(table.lookup(0x123456), null);
});
