// Page-side wrapper around worker.js: promise-based, safe to call before the
// worker is ready (queries wait for it).

/**
 * @returns {{ready: Promise<number>, find: (color: number) => Promise<object>, terminate: () => void}}
 *   `ready` resolves with the worker's build time in ms.
 */
export function createDyeClient(workerUrl = new URL('./worker.js', import.meta.url)) {
  const worker = new Worker(workerUrl, { type: 'module' });
  const pending = new Map();
  let nextId = 1;
  let settleReady;
  const ready = new Promise((resolve, reject) => {
    settleReady = { resolve, reject };
  });

  const failAll = (error) => {
    settleReady.reject(error);
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };

  worker.onmessage = ({ data }) => {
    if (data.type === 'ready') return settleReady.resolve(data.ms);
    const request = data.id === undefined ? null : pending.get(data.id);
    if (!request) return data.type === 'error' ? failAll(new Error(data.message)) : undefined;
    pending.delete(data.id);
    if (data.type === 'result') request.resolve(data.result);
    else request.reject(new Error(data.message));
  };
  worker.onerror = (event) => failAll(new Error(event.message || 'Worker failed'));

  return {
    ready,
    async find(color) {
      await ready;
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, color });
      });
    },
    terminate() {
      worker.terminate();
      failAll(new Error('Worker terminated'));
    },
  };
}
