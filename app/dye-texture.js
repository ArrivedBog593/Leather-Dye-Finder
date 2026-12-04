// How the game draws dyed leather: each piece has a gray base layer that is
// tinted by multiplying every channel by the dye color, and an _overlay layer
// drawn on top untinted (alpha-composited). Images are {width, height, data}
// with straight RGBA data, as returned by app/png.js.

/** Pieces with an inventory icon, in the order the preview shows them. */
export const ICON_PIECES = Object.freeze(['helmet', 'chestplate', 'leggings', 'boots', 'horse_armor']);

/** Tinted channel: round(texture × color / 255). */
export const tintChannel = (texture, color) => Math.round((texture * color) / 255);

function blank(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/** Nearest-neighbor resize, for an overlay whose size differs from its base (resource packs). */
export function resize(image, width, height) {
  if (image.width === width && image.height === height) return image;
  const out = blank(width, height);
  for (let y = 0; y < height; y++) {
    const sy = Math.floor((y * image.height) / height);
    for (let x = 0; x < width; x++) {
      const sx = Math.floor((x * image.width) / width);
      out.data.set(image.data.subarray((sy * image.width + sx) * 4, (sy * image.width + sx) * 4 + 4), (y * width + x) * 4);
    }
  }
  return out;
}

/** Draws RGBA pixel `src` over the pixel at offset k of `dst` (source-over, straight alpha). */
function over(dst, k, r, g, b, a) {
  if (a === 0) return;
  if (a === 255 || dst[k + 3] === 0) {
    dst[k] = r;
    dst[k + 1] = g;
    dst[k + 2] = b;
    dst[k + 3] = a;
    return;
  }
  const sa = a / 255;
  const da = (dst[k + 3] / 255) * (1 - sa);
  const outA = sa + da;
  dst[k] = Math.round((r * sa + dst[k] * da) / outA);
  dst[k + 1] = Math.round((g * sa + dst[k + 1] * da) / outA);
  dst[k + 2] = Math.round((b * sa + dst[k + 2] * da) / outA);
  dst[k + 3] = Math.round(outA * 255);
}

/**
 * One dyed layer: base tinted with `color` (0xRRGGBB), then `overlay`
 * (optional) on top untinted.
 */
export function dyeLayer(base, overlay, color) {
  const cr = (color >> 16) & 0xFF;
  const cg = (color >> 8) & 0xFF;
  const cb = color & 0xFF;
  const out = blank(base.width, base.height);
  const src = base.data;
  const dst = out.data;
  for (let k = 0; k < dst.length; k += 4) {
    if (src[k + 3] === 0) continue;
    dst[k] = tintChannel(src[k], cr);
    dst[k + 1] = tintChannel(src[k + 1], cg);
    dst[k + 2] = tintChannel(src[k + 2], cb);
    dst[k + 3] = src[k + 3];
  }
  if (overlay) {
    const top = resize(overlay, base.width, base.height).data;
    for (let k = 0; k < dst.length; k += 4) over(dst, k, top[k], top[k + 1], top[k + 2], top[k + 3]);
  }
  return out;
}

// Front view of the worn armor, flattened: the front faces of the humanoid
// model's boxes laid out as a 16×32 figure facing the viewer. Coordinates are
// in the 64×32 armor texture (scaled for bigger textures). Left limbs reuse
// the right limbs' texture mirrored, as the model does.
const FRONT = {
  head: { u: 8, v: 8, w: 8, h: 8 },
  body: { u: 20, v: 20, w: 8, h: 12 },
  arm: { u: 44, v: 20, w: 4, h: 12 },
  leg: { u: 4, v: 20, w: 4, h: 12 },
};
// Where each face goes in the figure. The player's right side is on the viewer's left.
const PLACES = {
  head: [{ x: 4, y: 0 }],
  body: [{ x: 4, y: 8 }],
  arm: [{ x: 0, y: 8 }, { x: 12, y: 8, mirror: true }],
  leg: [{ x: 4, y: 20 }, { x: 8, y: 20, mirror: true }],
};
// Back to front, like the game: leggings (layer 2) sit under the other pieces.
const WORN_PIECES = [
  { layer: 'layer2', parts: ['body', 'leg'] }, // leggings
  { layer: 'layer1', parts: ['leg'] }, // boots
  { layer: 'layer1', parts: ['body', 'arm'] }, // chestplate
  { layer: 'layer1', parts: ['head'] }, // helmet
];
export const FIGURE_WIDTH = 16;
export const FIGURE_HEIGHT = 32;

/**
 * Flat front view of a full set of dyed leather armor.
 *
 * @param {{layer1: {base, overlay?}, layer2?: {base, overlay?}}} worn Armor model textures.
 * @param {number} color 0xRRGGBB
 * @param {{silhouette?: number}} [options] Opaque 0xRRGGBB to fill the body
 *   shape under the armor (where the player would show through); none by default.
 * @returns {{width, height, data}} A 16×32 image (times the texture's scale).
 */
export function wornFront(worn, color, { silhouette } = {}) {
  const scale = Math.max(1, Math.round(worn.layer1.base.width / 64));
  const figure = blank(FIGURE_WIDTH * scale, FIGURE_HEIGHT * scale);
  if (silhouette !== undefined) {
    for (const [part, places] of Object.entries(PLACES)) {
      for (const place of places) {
        for (let y = 0; y < FRONT[part].h * scale; y++) {
          for (let x = 0; x < FRONT[part].w * scale; x++) {
            const k = ((place.y * scale + y) * figure.width + place.x * scale + x) * 4;
            figure.data.set([(silhouette >> 16) & 0xFF, (silhouette >> 8) & 0xFF, silhouette & 0xFF, 255], k);
          }
        }
      }
    }
  }
  const dyed = {};
  for (const name of ['layer1', 'layer2']) {
    const layer = worn[name];
    if (!layer) continue;
    dyed[name] = resize(dyeLayer(layer.base, layer.overlay, color), 64 * scale, 32 * scale);
  }
  for (const { layer, parts } of WORN_PIECES) {
    const texture = dyed[layer];
    if (!texture) continue;
    for (const part of parts) {
      const face = FRONT[part];
      for (const place of PLACES[part]) {
        for (let y = 0; y < face.h * scale; y++) {
          for (let x = 0; x < face.w * scale; x++) {
            const sx = face.u * scale + (place.mirror ? face.w * scale - 1 - x : x);
            const s = ((face.v * scale + y) * texture.width + sx) * 4;
            const k = ((place.y * scale + y) * figure.width + place.x * scale + x) * 4;
            const t = texture.data;
            over(figure.data, k, t[s], t[s + 1], t[s + 2], t[s + 3]);
          }
        }
      }
    }
  }
  return figure;
}
