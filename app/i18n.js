// Minimal i18n: one module per language in app/locales/. The language comes
// from ?lang=, then the saved choice, then the browser, falling back to Spanish.

import en from './locales/en.js';
import es from './locales/es.js';

/** Supported languages, in the order the language switch shows them. */
export const LOCALES = { es, en };
export const DEFAULT_LOCALE = 'es';

/** First supported language among the requested ones ('es-MX' matches 'es'). */
export function pickLocale(requested = []) {
  for (const tag of requested) {
    if (!tag) continue;
    const lower = String(tag).toLowerCase();
    if (LOCALES[lower]) return lower;
    const base = lower.split('-')[0];
    if (LOCALES[base]) return base;
  }
  return DEFAULT_LOCALE;
}

export function createI18n(lang = DEFAULT_LOCALE) {
  const messages = LOCALES[lang] ?? LOCALES[DEFAULT_LOCALE];
  const fallback = LOCALES[DEFAULT_LOCALE];
  const numberFormat = new Intl.NumberFormat(messages.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function t(key, vars = {}) {
    const value = messages.strings[key] ?? fallback.strings[key];
    if (value === undefined) return key;
    if (typeof value === 'function') return value(vars);
    return value.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
  }

  return {
    lang: messages.lang,
    t,
    dyeName: (id) => messages.dyes[id] ?? fallback.dyes[id] ?? id,
    number: (x) => numberFormat.format(x),
    /** Fills elements marked with data-i18n (text) or data-i18n-<attribute>. */
    applyStatic(root) {
      for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
      for (const attr of ['placeholder', 'aria-label', 'content']) {
        for (const el of root.querySelectorAll(`[data-i18n-${attr}]`)) {
          el.setAttribute(attr, t(el.getAttribute(`data-i18n-${attr}`)));
        }
      }
    },
  };
}
