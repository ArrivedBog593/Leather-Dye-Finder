import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseColor } from '../app/parse-color.js';
import { LOCALES, createI18n, pickLocale } from '../app/i18n.js';
import { DYES } from '../src/leather-dye.js';

test('parseColor accepts hex and RGB in the usual spellings', () => {
  for (const text of ['#A6352D', 'a6352d', ' #a6352d ', 'A6352D', '166, 53, 45', '166,53,45', '166 53 45',
    'rgb(166, 53, 45)', 'RGB(166,53,45)', 'rgb(166 53 45)']) {
    assert.equal(parseColor(text), 0xA6352D, text);
  }
  assert.equal(parseColor('#a63'), 0xAA6633);
  assert.equal(parseColor('0, 0, 0'), 0);
  assert.equal(parseColor('255,255,255'), 0xFFFFFF);
});

test('parseColor rejects incomplete or out-of-range input', () => {
  for (const text of ['', '   ', '166', '166, 53', '256, 0, 0', '1,2,3,4', '#GGGGGG', 'a63', '#A6352D7F', 'rojo', null, undefined]) {
    assert.equal(parseColor(text), null, String(text));
  }
});

test('locale selection: first supported language wins, Spanish by default', () => {
  assert.equal(pickLocale(['es-MX']), 'es');
  assert.equal(pickLocale(['en-US', 'es']), 'en');
  assert.equal(pickLocale(['fr-FR', 'en-GB']), 'en');
  assert.equal(pickLocale(['fr']), 'es');
  assert.equal(pickLocale([null, undefined]), 'es');
  // main.js passes [?lang=, saved choice, ...browser languages] in that order.
  assert.equal(pickLocale(['en', 'es', 'es-MX']), 'en', 'URL beats saved choice');
  assert.equal(pickLocale([null, 'en', 'es-MX']), 'en', 'saved choice beats browser');
  assert.equal(pickLocale([null, null, 'en-US']), 'en', 'browser when nothing else');
  assert.equal(pickLocale(['xx', null, 'en-US']), 'en', 'unknown ?lang= is ignored');
});

test('every locale has the same texts as Spanish, with the same kind of value', () => {
  const es = LOCALES.es.strings;
  for (const [lang, locale] of Object.entries(LOCALES)) {
    assert.deepEqual(Object.keys(locale.strings).sort(), Object.keys(es).sort(), `${lang} keys`);
    for (const key of Object.keys(es)) assert.equal(typeof locale.strings[key], typeof es[key], `${lang} ${key}`);
    assert.ok(locale.name && locale.short, `${lang} name and short label`);
  }
});

test('English uses the official dye item names', () => {
  const { dyeName } = createI18n('en');
  assert.equal(dyeName('white'), 'White Dye');
  assert.equal(dyeName('light_blue'), 'Light Blue Dye');
  assert.equal(dyeName('brown'), 'Brown Dye');
  for (const dye of DYES) assert.match(dyeName(dye.id), /^[A-Z][a-z]+( [A-Z][a-z]+)* Dye$/, dye.id);
  const { t, number } = createI18n('en');
  assert.equal(t('dyes.count', { count: 1 }), '1 dye');
  assert.equal(t('tag.saves', { count: 4 }), 'Saves 4 dyes');
  assert.equal(number(0.5664), '0.57');
});

test('every locale names every dye', () => {
  for (const [lang, locale] of Object.entries(LOCALES)) {
    for (const dye of DYES) assert.ok(locale.dyes[dye.id], `${lang}: ${dye.id}`);
  }
});

test('Spanish plurals and placeholders', () => {
  const { t } = createI18n('es');
  assert.equal(t('dyes.count', { count: 1 }), '1 tinte');
  assert.equal(t('dyes.count', { count: 10 }), '10 tintes');
  assert.equal(t('delta.value', { value: '0,57', label: 'imperceptible' }), 'ΔE 0,57 · imperceptible');
  assert.equal(t('alternatives.summary', { count: 1, total: 10 }), 'Otra receta de 2 pasos con 10 tintes');
  assert.equal(createI18n('es').number(0.5664), '0,57');
});

test('index.html fallback texts match the Spanish locale', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const es = LOCALES.es.strings;
  const textKeys = [...html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]*)</g)];
  assert.ok(textKeys.length > 10);
  for (const [, key, text] of textKeys) assert.equal(text, es[key], key);
  for (const [, attr, key] of html.matchAll(/data-i18n-([a-z-]+)="([^"]+)"/g)) {
    const value = new RegExp(`data-i18n-${attr}="${key}"[^>]*?\\s${attr}="([^"]*)"`).exec(html)
      ?? new RegExp(`\\s${attr}="([^"]*)"[^>]*?data-i18n-${attr}="${key}"`).exec(html);
    assert.ok(value, `${attr} for ${key}`);
    assert.equal(value[1], es[key], `${attr} ${key}`);
  }
});
