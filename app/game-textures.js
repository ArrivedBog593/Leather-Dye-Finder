// Reads the leather armor textures from the player's own Minecraft client
// .jar or a resource pack .zip, locally. Only the entries listed here are
// decompressed; nothing leaves the browser. The page never ships these
// textures: they belong to Mojang.

import { ICON_PIECES } from './dye-texture.js';
import { decodePng } from './png.js';
import { openZip } from './zip.js';

const TEXTURES = 'assets/minecraft/textures/';

/** Inventory icon textures (same paths in 1.21.1 and later). */
const ICON_FILES = {
  helmet: 'item/leather_helmet',
  chestplate: 'item/leather_chestplate',
  leggings: 'item/leather_leggings',
  boots: 'item/leather_boots',
  horse_armor: 'item/leather_horse_armor',
};

/**
 * Worn armor (armor model) textures. 1.21.1 keeps them in models/armor/;
 * 1.21.2 moved them to entity/equipment/.
 */
export const WORN_LAYOUTS = {
  modern: {
    layer1: 'entity/equipment/humanoid/leather',
    layer2: 'entity/equipment/humanoid_leggings/leather',
  },
  legacy: {
    layer1: 'models/armor/leather_layer_1',
    layer2: 'models/armor/leather_layer_2',
  },
};

export class TextureError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TextureError';
    /** 'no-textures' */
    this.code = code;
  }
}

/**
 * Prefix in front of "assets/" (resource packs zipped with their folder have
 * one; Minecraft would not load those, but the textures are still usable).
 */
function findRoot(names) {
  const marker = `${TEXTURES}${ICON_FILES.helmet}.png`;
  const hit = names.find((name) => name.endsWith(marker))
    ?? names.find((name) => name.endsWith(`${TEXTURES}${WORN_LAYOUTS.modern.layer1}.png`))
    ?? names.find((name) => name.endsWith(`${TEXTURES}${WORN_LAYOUTS.legacy.layer1}.png`));
  return hit === undefined ? null : hit.slice(0, hit.lastIndexOf('assets/minecraft/'));
}

/** 'modern' (1.21.2+), 'legacy' (1.21.1) or null when there are no worn armor textures. */
export function detectWornLayout(has, root = '') {
  for (const layout of ['modern', 'legacy']) {
    if (has(`${root}${TEXTURES}${WORN_LAYOUTS[layout].layer1}.png`)) return layout;
  }
  return null;
}

async function readJson(zip, name) {
  if (!zip.has(name)) return null;
  try {
    return JSON.parse(new TextDecoder().decode(await zip.read(name)));
  } catch {
    return null;
  }
}

/**
 * Loads the leather armor textures from a client .jar or resource pack .zip.
 *
 * @param {Blob} file
 * @param {string} fileName
 * @returns {Promise<{source: {fileName: string, kind: 'jar'|'pack', version: string|null, packFormat: number|null},
 *   layout: 'modern'|'legacy'|null, icons: Object<string, {base, overlay}>, worn: {layer1, layer2}|null}>}
 *   Pieces whose base texture is missing are left out; overlays are null when
 *   missing (1.21.1 has no horse armor overlay).
 */
export async function loadGameTextures(file, fileName) {
  const zip = await openZip(file);
  const root = findRoot(zip.names);
  if (root === null) throw new TextureError('no-textures', 'No leather armor textures in this file');

  const image = async (path) => {
    const name = `${root}${TEXTURES}${path}.png`;
    return zip.has(name) ? decodePng(await zip.read(name)) : null;
  };
  const layer = async (path) => {
    const base = await image(path);
    return base && { base, overlay: await image(`${path}_overlay`) };
  };

  const icons = {};
  for (const piece of ICON_PIECES) {
    const loaded = await layer(ICON_FILES[piece]);
    if (loaded) icons[piece] = loaded;
  }
  const layout = detectWornLayout(zip.has, root);
  let worn = null;
  if (layout) {
    worn = { layer1: await layer(WORN_LAYOUTS[layout].layer1), layer2: await layer(WORN_LAYOUTS[layout].layer2) };
  }
  if (!Object.keys(icons).length && !worn) throw new TextureError('no-textures', 'No leather armor textures in this file');

  // Client jars carry version.json; resource packs carry pack.mcmeta.
  const version = await readJson(zip, `${root}version.json`);
  const pack = await readJson(zip, `${root}pack.mcmeta`);
  return {
    source: {
      fileName,
      kind: version ? 'jar' : 'pack',
      version: typeof version?.name === 'string' ? version.name : typeof version?.id === 'string' ? version.id : null,
      packFormat: Number.isInteger(pack?.pack?.pack_format) ? pack.pack.pack_format : null,
    },
    layout,
    icons,
    worn,
  };
}
