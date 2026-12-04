// Small PNG decoder to straight (non-premultiplied) RGBA, so texture pixels
// come out exactly as stored. Decoding through a canvas could alter them with
// color management or premultiplied alpha. Supports every non-interlaced
// color type and bit depth, palettes and tRNS; interlaced images throw.

import { inflate } from './zip.js';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export class PngError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PngError';
  }
}

/**
 * @param {Uint8Array} png
 * @returns {Promise<{width: number, height: number, data: Uint8ClampedArray}>}
 */
export async function decodePng(png) {
  if (png.length < 8 || SIGNATURE.some((b, i) => png[i] !== b)) throw new PngError('Not a PNG file');
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  let depth = 0;
  let type = -1;
  let palette = null;
  let transparency = null;
  const idat = [];
  for (let p = 8; p + 8 <= png.length;) {
    const length = view.getUint32(p);
    const chunk = String.fromCharCode(...png.subarray(p + 4, p + 8));
    const body = png.subarray(p + 8, p + 8 + length);
    p += 12 + length;
    if (chunk === 'IHDR') {
      const header = new DataView(body.buffer, body.byteOffset, body.byteLength);
      width = header.getUint32(0);
      height = header.getUint32(4);
      [depth, type] = [body[8], body[9]];
      if (body[12] !== 0) throw new PngError('Interlaced PNG is not supported');
    } else if (chunk === 'PLTE') palette = body;
    else if (chunk === 'tRNS') transparency = body;
    else if (chunk === 'IDAT') idat.push(body);
    else if (chunk === 'IEND') break;
  }
  const channels = CHANNELS[type];
  if (!width || !height || !channels || ![1, 2, 4, 8, 16].includes(depth)) throw new PngError('Unsupported PNG format');
  if (type === 3 && !palette) throw new PngError('Palette PNG without PLTE');

  const raw = await inflate(new Blob(idat), 'deflate');
  const bitsPerPixel = channels * depth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const bpp = Math.max(1, bitsPerPixel >> 3); // filter distance in bytes
  if (raw.length < height * (stride + 1)) throw new PngError('Truncated PNG data');

  const out = new Uint8ClampedArray(width * height * 4);
  let previous = new Uint8Array(stride);
  const line = new Uint8Array(stride);
  const maxSample = (1 << Math.min(depth, 8)) - 1;
  const sample = (x, c) => {
    if (depth === 8) return line[x * channels + c];
    if (depth === 16) return line[(x * channels + c) * 2]; // high byte
    const index = x * channels + c;
    const perByte = 8 / depth;
    const shift = 8 - depth * ((index % perByte) + 1);
    return (line[Math.floor(index / perByte)] >> shift) & maxSample;
  };
  // tRNS for gray/RGB holds one 16-bit value per channel, at the image's bit
  // depth. (Ignored for 16-bit images, whose samples are reduced to 8 bits.)
  const keyed = (c) => (transparency[c * 2] << 8) | transparency[c * 2 + 1];
  const scale = (v) => (depth >= 8 ? v : Math.round((v * 255) / maxSample));

  for (let y = 0, o = 0; y < height; y++) {
    const filter = raw[o++];
    line.set(raw.subarray(o, o + stride));
    o += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = previous[i];
      const c = i >= bpp ? previous[i - bpp] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new PngError(`Bad filter ${filter}`);
      line[i] = (line[i] + predictor) & 0xFF;
    }
    for (let x = 0; x < width; x++) {
      const k = (y * width + x) * 4;
      if (type === 3) {
        const index = sample(x, 0);
        out[k] = palette[index * 3];
        out[k + 1] = palette[index * 3 + 1];
        out[k + 2] = palette[index * 3 + 2];
        out[k + 3] = transparency && index < transparency.length ? transparency[index] : 255;
      } else if (type === 0 || type === 4) {
        const gray = sample(x, 0);
        out[k] = out[k + 1] = out[k + 2] = scale(gray);
        if (type === 4) out[k + 3] = scale(sample(x, 1));
        else out[k + 3] = transparency && depth !== 16 && gray === keyed(0) ? 0 : 255;
      } else {
        const r = sample(x, 0);
        const g = sample(x, 1);
        const b = sample(x, 2);
        out[k] = r;
        out[k + 1] = g;
        out[k + 2] = b;
        if (type === 6) out[k + 3] = sample(x, 3);
        else out[k + 3] = transparency && depth !== 16 && r === keyed(0) && g === keyed(1) && b === keyed(2) ? 0 : 255;
      }
    }
    previous = Uint8Array.from(line);
  }
  return { width, height, data: out };
}
