import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, openAsBlob } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { FIGURE_HEIGHT, FIGURE_WIDTH, ICON_PIECES, dyeLayer, tintChannel, wornFront } from '../app/dye-texture.js';
import { TextureError, loadGameTextures } from '../app/game-textures.js';
import { decodePng } from '../app/png.js';
import { ZipError, openZip } from '../app/zip.js';

// ---------- Helpers: tiny synthetic PNGs and zips (no game files) ----------

function image(width, height, pixels) {
  return { width, height, data: Uint8ClampedArray.from(pixels.flat()) };
}

function crc32(bytes) {
  let c = ~0;
  for (const byte of bytes) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c & 1) !== 0 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

/** PNG with the given color type (0 gray, 2 RGB, 3 palette, 4 gray+alpha, 6 RGBA), 8 bits, filter 0. */
function png(width, height, type, rows, { palette, trns } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = type;
  const raw = Buffer.concat(rows.map((row) => Buffer.from([0, ...row])));
  return new Uint8Array(Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    palette ? chunk('PLTE', Buffer.from(palette)) : Buffer.alloc(0),
    trns ? chunk('tRNS', Buffer.from(trns)) : Buffer.alloc(0),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]));
}

/** Zip with each entry deflated (or stored, for names ending in .txt). */
function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const stored = name.endsWith('.txt');
    const packed = stored ? data : deflateRawSync(data);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Blob([...locals, cd, end]);
}

// ---------- Composition ----------

test('a dyed pixel is round(gray × color / 255) per channel', () => {
  const color = 0xA6352D;
  for (const gray of [0, 53, 83, 115, 150, 179, 207, 255]) {
    const out = dyeLayer(image(1, 1, [[gray, gray, gray, 255]]), null, color).data;
    assert.deepEqual([...out], [
      Math.round((gray * 0xA6) / 255),
      Math.round((gray * 0x35) / 255),
      Math.round((gray * 0x2D) / 255),
      255,
    ], `gray ${gray}`);
  }
  assert.deepEqual([...dyeLayer(image(1, 1, [[207, 207, 207, 255]]), null, color).data], [135, 43, 37, 255]);
  assert.equal(tintChannel(255, 0x80), 0x80, 'white texture gives the color itself');
  assert.equal(tintChannel(53, 166), 35, '34.502 rounds up');
});

test('non-gray base pixels are tinted channel by channel', () => {
  // 1.21.1 horse armor has brown pixels in its dyed layer; the game multiplies them too.
  const out = dyeLayer(image(1, 1, [[0x42, 0x2B, 0x1B, 255]]), null, 0xA6352D).data;
  assert.deepEqual([...out], [tintChannel(0x42, 0xA6), tintChannel(0x2B, 0x35), tintChannel(0x1B, 0x2D), 255]);
});

test('the overlay goes on top undyed, composited with its alpha', () => {
  const color = 0x3AB3DA;
  const base = image(4, 1, [[150, 150, 150, 255], [150, 150, 150, 255], [0, 0, 0, 0], [150, 150, 150, 255]]);
  const overlay = image(4, 1, [[0x95, 0x5E, 0x3B, 255], [0x95, 0x5E, 0x3B, 0], [0x95, 0x5E, 0x3B, 255], [200, 100, 0, 128]]);
  const out = dyeLayer(base, overlay, color).data;
  const tinted = [tintChannel(150, 0x3A), tintChannel(150, 0xB3), tintChannel(150, 0xDA)];
  assert.deepEqual([...out.subarray(0, 4)], [0x95, 0x5E, 0x3B, 255], 'opaque overlay replaces the dyed pixel');
  assert.deepEqual([...out.subarray(4, 8)], [...tinted, 255], 'transparent overlay leaves it dyed');
  assert.deepEqual([...out.subarray(8, 12)], [0x95, 0x5E, 0x3B, 255], 'overlay over a transparent base');
  const a = 128 / 255;
  assert.deepEqual([...out.subarray(12, 16)],
    [Math.round(200 * a + tinted[0] * (1 - a)), Math.round(100 * a + tinted[1] * (1 - a)), Math.round(tinted[2] * (1 - a)), 255],
    'half-transparent overlay blends');
});

test('transparent base pixels stay transparent, and the base is not modified', () => {
  const base = image(2, 1, [[0, 0, 0, 0], [100, 100, 100, 255]]);
  const out = dyeLayer(base, null, 0xFFFFFF);
  assert.deepEqual([...out.data], [0, 0, 0, 0, 100, 100, 100, 255]);
  assert.deepEqual([...base.data], [0, 0, 0, 0, 100, 100, 100, 255]);
});

test('an overlay of a different size is scaled to the base', () => {
  const base = image(2, 2, Array(4).fill([255, 255, 255, 255]));
  const overlay = image(1, 1, [[1, 2, 3, 255]]);
  assert.deepEqual([...dyeLayer(base, overlay, 0).data], Array(4).fill([1, 2, 3, 255]).flat());
});

test('worn front view takes each face from the armor texture, legs mirrored', () => {
  const layer = (fill) => {
    const img = image(64, 32, Array(64 * 32).fill([0, 0, 0, 0]));
    fill(img);
    return { base: img, overlay: null };
  };
  const put = (img, x, y, gray) => img.data.set([gray, gray, gray, 255], (y * 64 + x) * 4);
  const layer1 = layer((img) => {
    put(img, 8, 8, 255); // helmet front, top-left pixel
    put(img, 4, 20, 200); // boots: right leg front, top-left pixel
  });
  const layer2 = layer((img) => {
    put(img, 21, 21, 100); // leggings: body front
  });
  const figure = wornFront({ layer1, layer2 }, 0xFFFFFF);
  assert.equal(figure.width, FIGURE_WIDTH);
  assert.equal(figure.height, FIGURE_HEIGHT);
  const at = (x, y) => [...figure.data.subarray((y * FIGURE_WIDTH + x) * 4, (y * FIGURE_WIDTH + x) * 4 + 4)];
  assert.deepEqual(at(4, 0), [255, 255, 255, 255], 'helmet');
  assert.deepEqual(at(4, 20), [200, 200, 200, 255], 'right leg');
  assert.deepEqual(at(11, 20), [200, 200, 200, 255], 'left leg is the mirror');
  assert.deepEqual(at(5, 9), [100, 100, 100, 255], 'leggings on the body');
  assert.deepEqual(at(0, 0), [0, 0, 0, 0]);
  assert.deepEqual(at(5, 0), [0, 0, 0, 0], 'gap in the armor');

  const filled = wornFront({ layer1, layer2 }, 0xFFFFFF, { silhouette: 0x123456 });
  const filledAt = (x, y) => [...filled.data.subarray((y * FIGURE_WIDTH + x) * 4, (y * FIGURE_WIDTH + x) * 4 + 4)];
  assert.deepEqual(filledAt(5, 0), [0x12, 0x34, 0x56, 255], 'silhouette shows through gaps');
  assert.deepEqual(filledAt(4, 0), [255, 255, 255, 255], 'armor covers the silhouette');
  assert.deepEqual(filledAt(0, 0), [0, 0, 0, 0], 'outside the body stays transparent');
});

// ---------- Zip and PNG reading ----------

test('PNG decoding: gray with tRNS, palette, RGB and RGBA', async () => {
  const gray = await decodePng(png(3, 1, 0, [[0, 53, 207]], { trns: [0, 0] }));
  assert.deepEqual([...gray.data], [0, 0, 0, 0, 53, 53, 53, 255, 207, 207, 207, 255]);
  const palette = await decodePng(png(2, 1, 3, [[0, 1]], { palette: [10, 20, 30, 40, 50, 60], trns: [0] }));
  assert.deepEqual([...palette.data], [10, 20, 30, 0, 40, 50, 60, 255]);
  const rgb = await decodePng(png(1, 2, 2, [[1, 2, 3], [4, 5, 6]]));
  assert.deepEqual([...rgb.data], [1, 2, 3, 255, 4, 5, 6, 255]);
  const rgba = await decodePng(png(1, 1, 6, [[9, 8, 7, 6]]));
  assert.deepEqual([...rgba.data], [9, 8, 7, 6]);
});

test('zip reader lists entries and reads stored and deflated ones', async () => {
  const archive = await openZip(zip({ 'a.txt': 'stored text', 'dir/b.json': '{"x":1}' }));
  assert.deepEqual(archive.names.sort(), ['a.txt', 'dir/b.json']);
  assert.equal(new TextDecoder().decode(await archive.read('a.txt')), 'stored text');
  assert.equal(new TextDecoder().decode(await archive.read('dir/b.json')), '{"x":1}');
  await assert.rejects(openZip(new Blob(['definitely not a zip file at all'])), (e) => e instanceof ZipError && e.code === 'not-zip');
});

test('texture loading detects 1.21.1 and 1.21.2+ worn armor paths', async () => {
  const tex = (gray) => png(1, 1, 0, [[gray]]);
  const T = 'assets/minecraft/textures/';
  const legacy = await loadGameTextures(zip({
    'version.json': '{"id":"1.21.1","name":"1.21.1"}',
    [`${T}item/leather_helmet.png`]: tex(207),
    [`${T}item/leather_helmet_overlay.png`]: tex(10),
    [`${T}item/leather_horse_armor.png`]: tex(200),
    [`${T}models/armor/leather_layer_1.png`]: tex(150),
  }), '1.21.1.jar');
  assert.equal(legacy.layout, 'legacy');
  assert.deepEqual(legacy.source, { fileName: '1.21.1.jar', kind: 'jar', version: '1.21.1', packFormat: null });
  assert.deepEqual(Object.keys(legacy.icons), ['helmet', 'horse_armor']);
  assert.equal(legacy.icons.horse_armor.overlay, null, 'missing overlay is skipped');
  assert.equal(legacy.worn.layer2, null);

  const pack = await loadGameTextures(zip({
    'MyPack/pack.mcmeta': '{"pack":{"pack_format":46,"description":"x"}}',
    [`MyPack/${T}entity/equipment/humanoid/leather.png`]: tex(150),
    [`MyPack/${T}entity/equipment/humanoid_leggings/leather.png`]: tex(150),
  }), 'pack.zip');
  assert.equal(pack.layout, 'modern');
  assert.deepEqual(pack.source, { fileName: 'pack.zip', kind: 'pack', version: null, packFormat: 46 });
  assert.deepEqual(pack.icons, {});
  assert.ok(pack.worn.layer2);

  await assert.rejects(loadGameTextures(zip({ 'readme.txt': 'hi' }), 'other.zip'), TextureError);
});

// ---------- Optional: the player's own jars (never copied into the repo) ----------

const versionsDir = process.env.MC_VERSIONS_DIR
  ?? (process.env.APPDATA ? join(process.env.APPDATA, '.minecraft', 'versions') : null);

for (const [version, layout] of [['1.21.1', 'legacy'], ['26.3', 'modern']]) {
  const jar = versionsDir && join(versionsDir, version, `${version}.jar`);
  test(`local Minecraft ${version} jar: textures load and dye like the formula`, { skip: !(jar && existsSync(jar)) && `no ${version}.jar installed` }, async () => {
    const textures = await loadGameTextures(await openAsBlob(jar), `${version}.jar`);
    assert.equal(textures.source.version, version);
    assert.equal(textures.layout, layout);
    assert.deepEqual(Object.keys(textures.icons), ICON_PIECES);
    const color = 0xA6352D;
    for (const piece of ICON_PIECES) {
      const { base, overlay } = textures.icons[piece];
      const out = dyeLayer(base, overlay, color).data;
      for (let k = 0; k < out.length; k += 4) {
        const covered = overlay && overlay.data[k + 3] === 255;
        if (base.data[k + 3] === 0 || covered || (overlay && overlay.data[k + 3] > 0)) continue;
        assert.deepEqual([...out.subarray(k, k + 3)],
          [tintChannel(base.data[k], 0xA6), tintChannel(base.data[k + 1], 0x35), tintChannel(base.data[k + 2], 0x2D)], `${piece} pixel ${k / 4}`);
      }
    }
    const figure = wornFront(textures.worn, color);
    assert.ok(figure.data.some((v, i) => i % 4 === 3 && v === 255), 'worn view has pixels');
  });
}
