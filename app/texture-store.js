// Keeps the loaded armor textures in IndexedDB, so the player doesn't have to
// pick their .jar on every visit. Only the decoded leather textures are
// stored (a few KB), never the .jar. Every call tolerates IndexedDB being
// unavailable (private mode, blocked storage): loads give null, saves report false.

const DB_NAME = 'leather-dye-finder';
const STORE = 'textures';
const KEY = 'current';
const FORMAT = 1; // bump if the stored shape changes; older entries are ignored

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** The saved textures, or null. */
export async function loadSavedTextures() {
  try {
    const saved = await run('readonly', (store) => store.get(KEY));
    return saved?.format === FORMAT ? saved.textures : null;
  } catch {
    return null;
  }
}

/** Saves the textures; resolves to whether it worked. */
export async function saveTextures(textures) {
  try {
    await run('readwrite', (store) => store.put({ format: FORMAT, textures }, KEY));
    return true;
  } catch {
    return false;
  }
}

/** Deletes the saved textures. */
export async function clearSavedTextures() {
  try {
    await run('readwrite', (store) => store.delete(KEY));
  } catch {
    // Nothing saved, or storage unavailable: nothing to delete.
  }
}
