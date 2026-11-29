// Page logic: reads the color, asks the engine (in a Web Worker) and renders
// the recipes. All user-visible text comes from the active locale, and the
// language can be switched at any time without losing the input or result.

import { createDyeClient } from '../src/client.js';
import { DYES, toHex } from '../src/leather-dye.js';
import { LOCALES, createI18n, pickLocale } from './i18n.js';
import { parseColor } from './parse-color.js';

const LANG_STORAGE_KEY = 'leather-dye-finder.lang'; // also read by the fallback script in index.html
const EXAMPLES = [
  { color: 0xD78331, hint: 'examples.oneStep' },
  { color: 0xA6352D, hint: 'examples.twoSteps' },
  { color: 0xFF0000, hint: 'examples.unreachable' },
];
const INPUT_DEBOUNCE_MS = 300;
const SHOW_SEARCHING_AFTER_MS = 200;

// ---------- Language ----------

function savedLanguage() {
  try {
    return localStorage.getItem(LANG_STORAGE_KEY);
  } catch {
    return null; // storage blocked (private mode, sandboxed preview…)
  }
}

let i18n = createI18n(pickLocale([
  new URLSearchParams(location.search).get('lang'),
  savedLanguage(),
  ...(navigator.languages ?? [navigator.language]),
]));
const t = (key, vars) => i18n.t(key, vars);
document.documentElement.dataset.app = 'started'; // tells the fallback in index.html we loaded

const $ = (id) => document.getElementById(id);
const form = $('search-form');
const input = $('color-input');
const picker = $('color-picker');
const errorEl = $('color-error');
const statusEl = $('status');
const results = $('results');

// What is on screen, kept so a language switch can redraw it.
let statusState = { kind: 'loading', vars: undefined };
let errorKey = null;
let lastResult = null;

// Small DOM builder; text always goes in as text nodes (never as HTML).
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style') Object.assign(el.style, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) el.append(child);
  }
  return el;
}

const langButtons = Object.values(LOCALES).map((locale) => h('button', {
  type: 'button',
  class: 'lang-switch__option',
  lang: locale.lang,
  title: locale.name,
  'data-lang': locale.lang,
  onclick: () => switchLanguage(locale.lang),
}, locale.short));
$('lang-switch').replaceChildren(...langButtons);

function switchLanguage(lang) {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Not saved; the ?lang= in the URL still keeps it for this page.
  }
  const url = new URL(location.href);
  url.searchParams.set('lang', lang);
  history.replaceState(history.state, '', url);
  if (lang === i18n.lang) return;
  i18n = createI18n(lang);
  applyLanguage();
}

function applyLanguage() {
  document.documentElement.lang = i18n.lang;
  i18n.applyStatic(document);
  for (const button of langButtons) button.setAttribute('aria-pressed', String(button.dataset.lang === i18n.lang));
  renderExamples();
  drawStatus();
  drawError();
  if (lastResult) render(lastResult);
}

// ---------- Status and errors ----------

function setStatus(kind, vars) {
  statusState = { kind, vars };
  drawStatus();
}

function drawStatus() {
  const { kind, vars } = statusState;
  statusEl.dataset.kind = kind ?? '';
  if (!kind) return statusEl.replaceChildren();
  statusEl.replaceChildren(
    kind === 'error' ? null : h('span', { class: 'spinner', 'aria-hidden': 'true' }),
    h('span', {}, t(`status.${kind}`, vars)),
  );
}

function showError(key) {
  errorKey = key;
  drawError();
}

function drawError() {
  errorEl.hidden = !errorKey;
  errorEl.textContent = errorKey ? t(errorKey) : '';
  if (errorKey) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

// ---------- Engine (Web Worker) ----------

const client = createDyeClient(new URL('../src/worker.js', import.meta.url));
let engineReady = false;
let engineFailed = false;
client.ready.then(
  () => {
    engineReady = true;
    if (!busy) setStatus(null);
  },
  (error) => {
    engineFailed = true;
    setStatus('error', { detail: error.message });
  },
);

// One query at a time; while one runs, only the latest request is kept.
let busy = false;
let queued = null;
let shown = null;

function requestSearch(color) {
  if (engineFailed) return;
  if (!busy && color === shown) return;
  queued = color;
  if (!busy) pump();
}

async function pump() {
  busy = true;
  const slow = engineReady ? setTimeout(() => setStatus('searching'), SHOW_SEARCHING_AFTER_MS) : null;
  try {
    while (queued !== null) {
      const color = queued;
      queued = null;
      const result = await client.find(color);
      if (queued === null) {
        lastResult = result;
        shown = color;
        render(result);
      }
    }
    if (engineReady) setStatus(null);
  } catch (error) {
    setStatus('error', { detail: error.message });
  } finally {
    clearTimeout(slow);
    busy = false;
  }
}

// ---------- Input ----------

function searchFromText({ fromSubmit }) {
  const color = parseColor(input.value);
  if (color === null) {
    if (fromSubmit) showError(input.value.trim() ? 'error.invalid' : 'error.empty');
    return;
  }
  showError(null);
  picker.value = toHex(color).toLowerCase();
  requestSearch(color);
}

let debounce;
input.addEventListener('input', () => {
  clearTimeout(debounce);
  if (!input.value.trim()) showError(null);
  debounce = setTimeout(() => searchFromText({ fromSubmit: false }), INPUT_DEBOUNCE_MS);
});
input.addEventListener('blur', () => {
  if (input.value.trim() && parseColor(input.value) === null) showError('error.invalid');
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(debounce);
  searchFromText({ fromSubmit: true });
});
picker.addEventListener('input', () => {
  input.value = picker.value.toUpperCase();
  showError(null);
  requestSearch(parseColor(picker.value));
});

function renderExamples() {
  $('examples').replaceChildren(...EXAMPLES.map(({ color, hint }) => h('button', {
    type: 'button',
    class: 'example',
    onclick: () => {
      input.value = toHex(color);
      picker.value = toHex(color).toLowerCase();
      showError(null);
      requestSearch(color);
    },
  }, dot(color), h('code', {}, toHex(color)), h('span', { class: 'example__hint' }, t(hint)))));
}

// ---------- Rendering ----------

function dot(color, small = false) {
  return h('span', {
    class: small ? 'dot dot--small' : 'dot',
    style: { backgroundColor: toHex(color) },
    'aria-hidden': 'true',
  });
}

function dyeChips(dyes) {
  const counts = new Map();
  for (const d of dyes) counts.set(d, (counts.get(d) ?? 0) + 1);
  return h('ul', { class: 'dyes' }, [...counts].map(([d, count]) => h('li', { class: 'dye' },
    dot(DYES[d].rgb),
    h('span', { class: 'dye__count' }, `${count} ×`),
    h('span', {}, i18n.dyeName(DYES[d].id)),
  )));
}

function gridBadge(inventoryGrid) {
  return h('span', { class: `badge ${inventoryGrid ? 'badge--inventory' : 'badge--table'}` },
    t(inventoryGrid ? 'grid.inventory' : 'grid.table'));
}

function tag(kind, text) {
  return h('span', { class: `tag tag--${kind}` }, text);
}

function deltaLabel(deltaE) {
  const level = deltaE < 1 ? 'imperceptible' : deltaE < 2 ? 'barely' : deltaE < 5 ? 'noticeable' : 'clear';
  return t('delta.value', { value: i18n.number(deltaE), label: t(`delta.${level}`) });
}

function compare(requested, obtained, small = false) {
  const half = (color, labelKey) => h('figure', {},
    h('div', { class: 'compare__swatch', style: { backgroundColor: toHex(color) }, role: 'img', 'aria-label': `${t(labelKey)} ${toHex(color)}` }),
    h('figcaption', {}, h('span', { class: 'compare__label' }, t(labelKey)), h('code', {}, toHex(color))));
  return h('div', { class: small ? 'compare compare--small' : 'compare' },
    half(requested, 'compare.requested'),
    half(obtained, 'compare.obtained'));
}

// `color` (the color after this step) is only shown for two-step recipes,
// where the intermediate color matters.
function step(labelKey, { dyes, inventoryGrid }, color) {
  return h('div', { class: 'step' },
    h('div', { class: 'step__head' }, h('span', { class: 'step__label' }, t(labelKey)), gridBadge(inventoryGrid)),
    dyeChips(dyes),
    color === undefined ? null : h('p', { class: 'step__result' }, t('step.gives'), dot(color, true), h('code', {}, toHex(color))));
}

function twoSteps(recipe) {
  const [first, second] = recipe.steps;
  return h('ol', { class: 'steps' },
    h('li', {}, step('step.first', first, first.color)),
    h('li', {}, step('step.second', second, second.color)));
}

function meta(...parts) {
  return h('p', { class: 'meta' }, parts.map((part) => h('span', {}, part)));
}

function oneStepMeta(recipe) {
  return meta(h('strong', {}, t('dyes.count', { count: recipe.count })), recipe.deltaE === 0 ? t('delta.exact') : deltaLabel(recipe.deltaE));
}

// The most precise recipe, folded away under the cheaper one shown first.
function preciseAlternative(query, precise) {
  return h('details', { class: 'precise' },
    h('summary', {}, t('precise.summary', { count: precise.count, delta: deltaLabel(precise.deltaE) })),
    h('div', { class: 'precise__body' }, compare(query, precise.color, true), step('step.single', precise)));
}

function renderExact(query, { oneStep: exact, cheaper }) {
  return h('div', { class: 'result' },
    h('header', { class: 'result-header' },
      h('h2', {}, t('result.exact.title')),
      h('p', {}, t('result.exact.lead', { count: exact.count }))),
    h('div', { class: 'options' },
      h('article', { class: 'card option' },
        h('h3', {}, t('option.exact')),
        compare(query, exact.color),
        oneStepMeta(exact),
        step('step.single', exact)),
      cheaper && h('article', { class: 'card option' },
        h('div', { class: 'option__title' }, h('h3', {}, t('option.cheaper')), tag('saves', t('tag.saves', { count: cheaper.saved }))),
        compare(query, cheaper.color),
        oneStepMeta(cheaper),
        step('step.single', cheaper))));
}

function renderTwoStep(query, result) {
  const two = result.twoStep.recipe;
  const precise = result.oneStep;
  const cheaper = result.cheaper;
  const shownOne = cheaper ?? precise;
  const saved = two.total - shownOne.count;
  const verdictVars = { saved, delta: deltaLabel(shownOne.deltaE) };
  const alternatives = result.twoStep.alternatives;
  return h('div', { class: 'result' },
    h('header', { class: 'result-header' },
      h('h2', {}, t('result.twoStep.title')),
      h('p', {}, t('result.twoStep.lead'))),
    h('div', { class: 'options' },
      h('article', { class: 'card option' },
        h('h3', {}, t('option.twoStep')),
        compare(query, query),
        meta(h('strong', {}, t('dyes.count', { count: two.total })), t('delta.exact')),
        twoSteps(two),
        alternatives.length === 0 ? null : h('details', { class: 'alternatives' },
          h('summary', {}, t('alternatives.summary', { count: alternatives.length, total: two.total })),
          h('ol', {}, alternatives.map((alt) => h('li', {}, twoSteps(alt)))))),
      h('article', { class: 'card option' },
        h('div', { class: 'option__title' },
          h('h3', {}, t('option.oneStep')),
          cheaper && tag('saves', t('tag.saves', { count: cheaper.saved }))),
        compare(query, shownOne.color),
        oneStepMeta(shownOne),
        step('step.single', shownOne),
        cheaper && preciseAlternative(query, precise))),
    h('p', { class: 'verdict' }, t(saved > 0 ? 'verdict.saves' : 'verdict.twoStepCheaper', verdictVars)));
}

function renderUnreachable(query, { suggestions, cheaper }) {
  // The cheaper recipe goes first; the closest one is labeled as the most precise.
  const items = cheaper
    ? [{ recipe: cheaper, tags: [tag('cheaper', t('tag.cheaper')), tag('saves', t('tag.saves', { count: cheaper.saved }))] },
      ...suggestions.filter((s) => s.color !== cheaper.color)
        .map((s, i) => ({ recipe: s, tags: i === 0 ? [tag('precise', t('tag.precise'))] : [] }))]
    : suggestions.map((s) => ({ recipe: s, tags: [] }));
  return h('div', { class: 'result' },
    h('header', { class: 'result-header' },
      h('h2', {}, t('result.unreachable.title')),
      h('p', {}, t('result.unreachable.lead'))),
    h('ol', { class: 'suggestions' }, items.map(({ recipe, tags }) => h('li', { class: 'card suggestion' },
      h('div', {}, compare(query, recipe.color, true)),
      h('div', { class: 'option' },
        tags.length ? h('div', { class: 'tags' }, tags) : null,
        oneStepMeta(recipe),
        step('step.single', recipe))))));
}

function render(result) {
  const { query } = result;
  let view;
  if (result.oneStep.exact) view = renderExact(query, result);
  else if (result.twoStep) view = renderTwoStep(query, result);
  else view = renderUnreachable(query, result);
  results.replaceChildren(view);
}

applyLanguage();
