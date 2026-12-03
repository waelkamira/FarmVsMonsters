import { inflateRawSync } from "node:zlib";

const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const REQUIRED = new Set(["manifest.json", "preview.png", "monster-def.json", "pvz-rig.json", "pvz-effects.json"]);

function readU16(bytes, offset) { return bytes.readUInt16LE(offset); }
function readU32(bytes, offset) { return bytes.readUInt32LE(offset); }

export function extractCutoutPackageZip(input) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (bytes.length < 22 || bytes.length > MAX_ARCHIVE_BYTES) throw new TypeError("Package ZIP size is invalid.");
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (readU32(bytes, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new TypeError("ZIP central directory was not found.");
  if (readU16(bytes, eocd + 4) !== 0 || readU16(bytes, eocd + 6) !== 0) throw new TypeError("Multi-disk ZIP packages are not supported.");
  const entriesOnDisk = readU16(bytes, eocd + 8);
  const entries = readU16(bytes, eocd + 10);
  if (entriesOnDisk !== entries) throw new TypeError("ZIP entry counts do not match.");
  const centralSize = readU32(bytes, eocd + 12);
  let cursor = readU32(bytes, eocd + 16);
  if (!entries || entries > 32 || cursor + centralSize > eocd) throw new TypeError("ZIP directory metadata is invalid.");
  const output = new Map();
  for (let index = 0; index < entries; index++) {
    if (readU32(bytes, cursor) !== 0x02014b50) throw new TypeError("Invalid ZIP directory entry.");
    const flags = readU16(bytes, cursor + 8);
    const method = readU16(bytes, cursor + 10);
    const compressedSize = readU32(bytes, cursor + 20);
    const uncompressedSize = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    const localOffset = readU32(bytes, cursor + 42);
    const name = bytes.toString("utf8", cursor + 46, cursor + 46 + nameLength).replace(/\\/g, "/");
    cursor += 46 + nameLength + extraLength + commentLength;
    if (!name || name.startsWith("/") || name.split("/").includes("..") || name.includes("\0")) throw new TypeError("Unsafe ZIP entry path.");
    if (name.endsWith("/")) continue;
    const clean = name.replace(/^[^/]+\//, "");
    if (!REQUIRED.has(clean) || output.has(clean)) throw new TypeError("Unexpected or duplicate package file: " + name);
    if ((flags & 1) !== 0 || ![0, 8].includes(method)) throw new TypeError("Encrypted or unsupported ZIP compression.");
    if (uncompressedSize > MAX_ENTRY_BYTES || compressedSize > MAX_ENTRY_BYTES || !uncompressedSize) throw new TypeError("Package entry exceeds size limits.");
    if (localOffset + 30 > bytes.length || readU32(bytes, localOffset) !== 0x04034b50) throw new TypeError("Invalid ZIP local header.");
    const localNameLength = readU16(bytes, localOffset + 26);
    const localExtraLength = readU16(bytes, localOffset + 28);
    const localName = bytes.toString("utf8", localOffset + 30, localOffset + 30 + localNameLength).replace(/\\/g, "/");
    if (localName !== name) throw new TypeError("ZIP local and central entry names do not match.");
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) throw new TypeError("Truncated ZIP entry.");
    const compressed = bytes.subarray(dataStart, dataEnd);
    const data = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
    if (data.length !== uncompressedSize) throw new TypeError("ZIP entry size mismatch.");
    output.set(clean, data);
  }
  if (output.size !== REQUIRED.size || [...REQUIRED].some((name) => !output.has(name))) throw new TypeError("Package is missing one or more required files.");
  const png = output.get("preview.png");
  if (png.length < 26 || png.toString("hex", 0, 8) !== "89504e470d0a1a0a" || png.readUInt32BE(16) !== 512 || png.readUInt32BE(20) !== 512 || ![4, 6].includes(png[25])) {
    throw new TypeError("preview.png must be a valid 512×512 PNG.");
  }
  const parse = (name) => {
    try { return JSON.parse(output.get(name).toString("utf8")); }
    catch { throw new TypeError(name + " is not valid UTF-8 JSON."); }
  };
  return {
    manifest: parse("manifest.json"),
    definition: parse("monster-def.json"),
    rig: parse("pvz-rig.json"),
    effects: parse("pvz-effects.json"),
    previewBytes: new Uint8Array(png)
  };
}
