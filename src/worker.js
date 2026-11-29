// Web Worker that owns the DyeEngine, so building the tables (~0.5 s) and
// two-step searches (up to ~0.3 s) never block the page.
//
// Protocol: the worker posts {type: 'ready', ms} once built (or
// {type: 'error', message}); then each {id, color} message gets
// {type: 'result', id, result} or {type: 'error', id, message}.

import { DyeEngine } from './engine.js';

let engine = null;
try {
  const start = performance.now();
  engine = new DyeEngine();
  self.postMessage({ type: 'ready', ms: performance.now() - start });
} catch (error) {
  self.postMessage({ type: 'error', message: String(error?.message ?? error) });
}

self.onmessage = ({ data }) => {
  const { id, color } = data;
  try {
    if (!engine) throw new Error('Engine failed to start');
    self.postMessage({ type: 'result', id, result: engine.find(color) });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message ?? error) });
  }
};
