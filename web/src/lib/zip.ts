/**
 * Tiny ZIP reader for .beastpack files. Uses the browser-native
 * DecompressionStream("deflate-raw") for method 8; method 0 is stored.
 * Verified against the ZIP local/central directory layout and MDN
 * DecompressionStream.
 */

export interface ZipEntry {
  path: string;
  bytes: Uint8Array;
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function findEocd(dv: DataView): number {
  const minimum = Math.max(0, dv.byteLength - 65557);
  for (let offset = dv.byteLength - 22; offset >= minimum; offset--) {
    if (dv.getUint32(offset, true) === 0x06054b50) return offset;
  }
  throw new Error("not a ZIP file (EOCD not found)");
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("DecompressionStream('deflate-raw') is not available");
  }
  const copy = data.slice();
  const decompressor = new DecompressionStream("deflate-raw");
  const writer = decompressor.writable.getWriter();
  const reader = decompressor.readable.getReader();
  const write = writer.write(copy).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  await write;
  const size = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const dv = view(bytes);
  const eocd = findEocd(dv);
  const entries = dv.getUint16(eocd + 10, true);
  const centralOffset = dv.getUint32(eocd + 16, true);
  if (entries === 0xffff || centralOffset === 0xffffffff) throw new Error("ZIP64 is not supported");
  const decoder = new TextDecoder();
  const result = new Map<string, Uint8Array>();
  let cursor = centralOffset;
  for (let index = 0; index < entries; index++) {
    if (dv.getUint32(cursor, true) !== 0x02014b50) throw new Error("bad central directory");
    const method = dv.getUint16(cursor + 10, true);
    const compressedSize = dv.getUint32(cursor + 20, true);
    const nameLength = dv.getUint16(cursor + 28, true);
    const extraLength = dv.getUint16(cursor + 30, true);
    const commentLength = dv.getUint16(cursor + 32, true);
    const localOffset = dv.getUint32(cursor + 42, true);
    const path = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (path.startsWith("/") || path.split("/").includes("..")) throw new Error(`unsafe ZIP path ${path}`);
    const localName = dv.getUint16(localOffset + 26, true);
    const localExtra = dv.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localName + localExtra;
    const compressed = bytes.subarray(start, start + compressedSize);
    if (method === 0) result.set(path, compressed.slice());
    else if (method === 8) result.set(path, await inflateRaw(compressed));
    else throw new Error(`unsupported ZIP method ${method}`);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return result;
}
