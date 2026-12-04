// Minimal read-only zip reader for a Blob or File (a Minecraft .jar or a
// resource pack .zip). Reads only the central directory and the entries it is
// asked for, so a 40 MB jar is never loaded whole. Stored and deflated entries
// are supported; deflate uses the platform's DecompressionStream. No ZIP64 or
// encryption: Minecraft jars and resource packs don't need them.

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_MIN_SIZE = 22;
const MAX_COMMENT = 0xFFFF;

export class ZipError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ZipError';
    /** 'not-zip' | 'unsupported' | 'corrupt' */
    this.code = code;
  }
}

async function bytes(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

function findEndOfCentralDirectory(tail) {
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  for (let i = tail.length - EOCD_MIN_SIZE; i >= 0; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) return i;
  }
  return -1;
}

/**
 * Opens a zip archive.
 *
 * @param {Blob} blob
 * @returns {Promise<{names: string[], has: (name: string) => boolean, read: (name: string) => Promise<Uint8Array>}>}
 */
export async function openZip(blob) {
  if (blob.size < EOCD_MIN_SIZE) throw new ZipError('not-zip', 'File too small to be a zip archive');
  const tailStart = Math.max(0, blob.size - EOCD_MIN_SIZE - MAX_COMMENT);
  const tail = await bytes(blob, tailStart, blob.size);
  const eocd = findEndOfCentralDirectory(tail);
  if (eocd < 0) throw new ZipError('not-zip', 'No zip end-of-central-directory record');
  const end = new DataView(tail.buffer, eocd, EOCD_MIN_SIZE);
  const count = end.getUint16(10, true);
  const cdSize = end.getUint32(12, true);
  const cdOffset = end.getUint32(16, true);
  if (count === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) {
    throw new ZipError('unsupported', 'ZIP64 archives are not supported');
  }
  if (cdOffset + cdSize > blob.size) throw new ZipError('corrupt', 'Central directory out of range');

  const cd = await bytes(blob, cdOffset, cdOffset + cdSize);
  const view = new DataView(cd.buffer);
  const decoder = new TextDecoder();
  const entries = new Map();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || view.getUint32(p, true) !== CENTRAL_SIGNATURE) {
      throw new ZipError('corrupt', 'Bad central directory entry');
    }
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const size = view.getUint32(p + 24, true);
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = decoder.decode(cd.subarray(p + 46, p + 46 + nameLength));
    entries.set(name, { flags, method, compressedSize, size, localOffset });
    p += 46 + nameLength + extraLength + commentLength;
  }

  return {
    names: [...entries.keys()],
    has: (name) => entries.has(name),
    async read(name) {
      const entry = entries.get(name);
      if (!entry) throw new ZipError('corrupt', `No entry ${name}`);
      if ((entry.flags & 1) !== 0) throw new ZipError('unsupported', `Encrypted entry ${name}`);
      const header = await bytes(blob, entry.localOffset, entry.localOffset + 30);
      const local = new DataView(header.buffer);
      if (header.length < 30 || local.getUint32(0, true) !== LOCAL_SIGNATURE) {
        throw new ZipError('corrupt', `Bad local header for ${name}`);
      }
      const dataStart = entry.localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const data = blob.slice(dataStart, dataStart + entry.compressedSize);
      if (entry.method === 0) return new Uint8Array(await data.arrayBuffer());
      if (entry.method !== 8) throw new ZipError('unsupported', `Compression method ${entry.method} in ${name}`);
      return inflate(data, 'deflate-raw');
    },
  };
}

/** Decompresses a Blob or bytes with DecompressionStream ('deflate-raw' or 'deflate'). */
export async function inflate(data, format) {
  if (typeof DecompressionStream !== 'function') {
    throw new ZipError('unsupported', 'DecompressionStream is not available');
  }
  const blob = data instanceof Blob ? data : new Blob([data]);
  const stream = blob.stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
