import { inflateRawSync } from "node:zlib";

const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;

function readU16(bytes, offset) { return bytes.readUInt16LE(offset); }
function readU32(bytes, offset) { return bytes.readUInt32LE(offset); }
const stripPackageFolder = (name) => {
  if (!name.includes("/")) return name;
  const first = name.slice(0, name.indexOf("/"));
  if (["assets", "resources", "components"].includes(first)) return name;
  return name.slice(name.indexOf("/") + 1);
};

export function extractUniversalPackageZip(input) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (bytes.length < 22 || bytes.length > MAX_ARCHIVE_BYTES) throw new TypeError("Universal package ZIP size is invalid or exceeds 20 MB.");
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (readU32(bytes, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new TypeError("ZIP central directory was not found.");
  if (readU16(bytes, eocd + 4) !== 0 || readU16(bytes, eocd + 6) !== 0) throw new TypeError("Multi-disk ZIP packages are not supported.");
  const entriesOnDisk = readU16(bytes, eocd + 8), entries = readU16(bytes, eocd + 10);
  if (entriesOnDisk !== entries || !entries || entries > 64) throw new TypeError("ZIP entry count is invalid.");
  const centralSize = readU32(bytes, eocd + 12), cursorStart = readU32(bytes, eocd + 16);
  if (cursorStart + centralSize > eocd) throw new TypeError("ZIP directory metadata is invalid.");
  let cursor = cursorStart;
  const files = new Map();
  const unknownFiles = [];
  for (let index = 0; index < entries; index++) {
    if (readU32(bytes, cursor) !== 0x02014b50) throw new TypeError("Invalid ZIP directory entry.");
    const flags = readU16(bytes, cursor + 8), method = readU16(bytes, cursor + 10);
    const compressedSize = readU32(bytes, cursor + 20), uncompressedSize = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28), extraLength = readU16(bytes, cursor + 30), commentLength = readU16(bytes, cursor + 32);
    const localOffset = readU32(bytes, cursor + 42);
    const name = bytes.toString("utf8", cursor + 46, cursor + 46 + nameLength).replace(/\\/g, "/");
    cursor += 46 + nameLength + extraLength + commentLength;
    if (!name || name.startsWith("/") || name.split("/").includes("..") || name.includes("\0")) throw new TypeError("Unsafe ZIP entry path.");
    if (name.endsWith("/")) continue;
    const clean = stripPackageFolder(name);
    if (files.has(clean)) throw new TypeError("Duplicate normalized package file: " + clean);
    if ((flags & 1) !== 0 || ![0, 8].includes(method)) throw new TypeError("Encrypted or unsupported ZIP compression.");
    if (!uncompressedSize || uncompressedSize > MAX_ENTRY_BYTES || compressedSize > MAX_ENTRY_BYTES) throw new TypeError("Package entry exceeds 8 MB.");
    if (localOffset + 30 > bytes.length || readU32(bytes, localOffset) !== 0x04034b50) throw new TypeError("Invalid ZIP local header.");
    const localNameLength = readU16(bytes, localOffset + 26), localExtraLength = readU16(bytes, localOffset + 28);
    const localName = bytes.toString("utf8", localOffset + 30, localOffset + 30 + localNameLength).replace(/\\/g, "/");
    if (localName !== name) throw new TypeError("ZIP local and central entry names do not match.");
    const dataStart = localOffset + 30 + localNameLength + localExtraLength, dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) throw new TypeError("Truncated ZIP entry.");
    const data = method === 0
      ? Buffer.from(bytes.subarray(dataStart, dataEnd))
      : inflateRawSync(bytes.subarray(dataStart, dataEnd), { maxOutputLength: MAX_ENTRY_BYTES });
    if (data.length !== uncompressedSize) throw new TypeError("ZIP entry size mismatch.");
    files.set(clean, new Uint8Array(data));
  }
  if (!files.has("manifest.json")) throw new TypeError("Universal package requires manifest.json.");
  let manifest;
  try { manifest = JSON.parse(Buffer.from(files.get("manifest.json")).toString("utf8")); }
  catch { throw new TypeError("manifest.json is not valid UTF-8 JSON."); }
  const declaredResourcePaths = new Set(
    Array.isArray(manifest.resources)
      ? manifest.resources.map((resource) => typeof resource?.path === "string" ? resource.path.replace(/\\/g, "/") : null).filter(Boolean)
      : []
  );
  for (const name of files.keys()) {
    if (name === "manifest.json") continue;
    if (declaredResourcePaths.has(name)) continue;
    const lower = name.toLowerCase();
    if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs") || lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".jsx") ||
        lower.endsWith(".sh") || lower.endsWith(".py") || lower.endsWith(".exe") || lower.endsWith(".dll") || lower.endsWith(".ps1") ||
        /(?:^|\/)(?:scripts?|bin)\//.test(lower)) {
      unknownFiles.push(name);
      continue;
    }
    const knownPrefix = /^(?:assets\/|resources\/|components\/|data\/|animations\/|rigs\/|effects\/|audio\/)/.test(lower);
    if (!knownPrefix && name !== "preview.png") unknownFiles.push(name);
  }
  return { manifest, files, fileNames: [...files.keys()], unknownFiles };
}
