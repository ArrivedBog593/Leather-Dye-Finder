// One entry point for the UI: everything the page shows for a requested color.

import { buildTable } from './leather-dye.js';
import { ColorFinder, DEFAULT_SUGGESTIONS, deltaE } from './nearest.js';
import { TwoStepSearch } from './two-step.js';

/** A cheaper 1-step recipe is offered when it is less than this much further from the request (deltaE)… */
export const CHEAPER_MAX_EXTRA_DELTA_E = 0.5;
/**
 * …and its color is less than this far from the precise recipe's color.
 * Two colors can be about equally far from the request in different
 * directions and still look clearly different from each other.
 */
export const CHEAPER_MAX_RESULT_DELTA_E = 1;
/** Dyes it must save against the closest non-exact recipe. */
export const CHEAPER_MIN_SAVED = 1;
/** Dyes it must save against an exact recipe ("several fewer"). */
export const CHEAPER_MIN_SAVED_WHEN_EXACT = 2;

export class DyeEngine {
  constructor() {
    this.table = buildTable();
    this.finder = new ColorFinder(this.table);
    this.twoStep = new TwoStepSearch(this.table);
  }

  /**
   * Recipes for a color, for the 1-step and 2-step options side by side.
   *
   * - oneStep: the most precise 1-step recipe; exact (deltaE 0) when one
   *   exists, otherwise the closest reachable color with its deltaE.
   * - cheaper: a 1-step recipe that uses fewer dyes than oneStep, is less
   *   than CHEAPER_MAX_EXTRA_DELTA_E further from the request, and whose
   *   color is less than CHEAPER_MAX_RESULT_DELTA_E from oneStep's color
   *   (so the two look alike), with `saved` = dyes saved; the cheapest such
   *   recipe, ties to the closest. null when there is none.
   * - suggestions: the closest 1-step colors (empty when exact).
   * - twoStep: when no 1-step recipe is exact, the cheapest exact 2-step
   *   recipe (dyes listed per step) and the other recipes tied with it; null
   *   when the color is exact in 1 step or not reachable in 2.
   *
   * Plain data only, so it can cross a worker boundary.
   */
  find(color, { suggestions = DEFAULT_SUGGESTIONS } = {}) {
    if (!Number.isInteger(color) || color < 0 || color > 0xFFFFFF) {
      throw new RangeError(`color must be an integer 0x000000–0xFFFFFF, got ${String(color)}`);
    }
    const exact = this.table.lookup(color);
    if (exact) {
      const oneStep = { ...exact, exact: true, deltaE: 0 };
      return {
        query: color,
        oneStep,
        cheaper: this.cheaperThan(color, oneStep, CHEAPER_MIN_SAVED_WHEN_EXACT),
        suggestions: [],
        twoStep: null,
      };
    }
    const nearest = this.finder.nearest(color, suggestions);
    const oneStep = { ...nearest[0], exact: false };
    const recipes = this.twoStep.findBest(color);
    return {
      query: color,
      oneStep,
      cheaper: this.cheaperThan(color, oneStep, CHEAPER_MIN_SAVED),
      suggestions: nearest,
      twoStep: recipes.length ? { recipe: recipes[0], alternatives: recipes.slice(1) } : null,
    };
  }

  /**
   * Cheapest 1-step recipe that saves at least `minSaved` dyes, is less than
   * CHEAPER_MAX_EXTRA_DELTA_E further from `color` than `precise`, and is
   * less than CHEAPER_MAX_RESULT_DELTA_E from `precise`'s color; or null.
   */
  cheaperThan(color, precise, minSaved) {
    const limit = precise.deltaE + CHEAPER_MAX_EXTRA_DELTA_E;
    let best = null;
    // within() is sorted by deltaE, so the first recipe at the lowest count is the closest one.
    for (const candidate of this.finder.within(color, limit)) {
      if (candidate.deltaE >= limit || candidate.count > precise.count - minSaved) continue;
      if (best !== null && candidate.count >= best.count) continue;
      if (deltaE(candidate.color, precise.color) >= CHEAPER_MAX_RESULT_DELTA_E) continue;
      best = candidate;
    }
    return best && { ...best, exact: false, saved: precise.count - best.count };
  }
}
