import { inflateRawSync } from "node:zlib";

export const MAX_PACKAGE_ARCHIVE_BYTES = 20 * 1024 * 1024;
export const MAX_PACKAGE_FILE_BYTES = 8 * 1024 * 1024;
const MAX_COMMENT_BYTES = 0xffff;
const ROOTED_PREFIXES = new Set(["assets", "resources", "components"]);

function u16(bytes, offset) {
  if (offset < 0 || offset + 2 > bytes.length) throw new TypeError("Truncated ZIP metadata.");
  return bytes.readUInt16LE(offset);
}
function u32(bytes, offset) {
  if (offset < 0 || offset + 4 > bytes.length) throw new TypeError("Truncated ZIP metadata.");
  return bytes.readUInt32LE(offset);
}
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function isMetadataPath(name) {
  const segments = name.split("/");
  return segments.some((segment) => segment === "__MACOSX" || segment === ".DS_Store" || segment === "Thumbs.db");
}
function normalizePath(name, rootMode) {
  const normalized = name.replace(/\\/g, "/");
  if (!normalized || normalized.includes("\0") || normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized) || normalized.startsWith("//")) {
    throw new TypeError("Unsafe ZIP entry path.");
  }
  const segments = normalized.split("/");
  if (segments.some((part) => !part || part === "." || part === "..")) {
    throw new TypeError("Unsafe ZIP entry path.");
  }
  if (rootMode === "single" && segments.length > 1 && !ROOTED_PREFIXES.has(segments[0])) {
    return segments.slice(1).join("/");
  }
  return normalized;
}

/**
 * Shared ZIP central-directory reader. It returns validated, decompressed files
 * without applying any package-specific allowlist or manifest semantics.
 */
export function readSafeZipEntries(input, { maxEntries = 64, rootMode = "none", allowedFiles = null } = {}) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
  if (bytes.length < 22 || bytes.length > MAX_PACKAGE_ARCHIVE_BYTES) throw new TypeError("ZIP archive size is invalid or exceeds 20 MB.");

  let eocd = -1;
  const searchStart = Math.max(0, bytes.length - (22 + MAX_COMMENT_BYTES));
  for (let offset = bytes.length - 22; offset >= searchStart; offset--) {
    if (offset + 22 <= bytes.length && u32(bytes, offset) === 0x06054b50) {
      const commentLength = u16(bytes, offset + 20);
      if (offset + 22 + commentLength === bytes.length) { eocd = offset; break; }
    }
  }
  if (eocd < 0) throw new TypeError("ZIP end-of-central-directory record was not found.");

  if (u16(bytes, eocd + 4) !== 0 || u16(bytes, eocd + 6) !== 0) throw new TypeError("Multi-disk ZIP archives are not supported.");
  const diskEntries = u16(bytes, eocd + 8);
  const entryCount = u16(bytes, eocd + 10);
  if (diskEntries !== entryCount || !entryCount || entryCount > maxEntries) throw new TypeError("ZIP entry count is invalid.");
  const centralSize = u32(bytes, eocd + 12);
  const centralOffset = u32(bytes, eocd + 16);
  if (centralOffset + centralSize !== eocd) throw new TypeError("ZIP central-directory bounds are invalid.");

  const files = new Map();
  const originalNames = new Set();
  let totalUncompressedBytes = 0;
  let cursor = centralOffset;
  for (let index = 0; index < entryCount; index++) {
    if (u32(bytes, cursor) !== 0x02014b50) throw new TypeError("Invalid ZIP central-directory entry.");
    const flags = u16(bytes, cursor + 8);
    const method = u16(bytes, cursor + 10);
    const expectedCrc = u32(bytes, cursor + 16);
    const compressedSize = u32(bytes, cursor + 20);
    const uncompressedSize = u32(bytes, cursor + 24);
    const nameLength = u16(bytes, cursor + 28);
    const extraLength = u16(bytes, cursor + 30);
    const commentLength = u16(bytes, cursor + 32);
    const diskStart = u16(bytes, cursor + 34);
    const localOffset = u32(bytes, cursor + 42);
    const recordEnd = cursor + 46 + nameLength + extraLength + commentLength;
    if (recordEnd > centralOffset + centralSize) throw new TypeError("Truncated ZIP central-directory entry.");
    if (diskStart !== 0) throw new TypeError("Multi-disk ZIP entries are not supported.");
    const rawName = bytes.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    cursor = recordEnd;
    if (!rawName || originalNames.has(rawName)) throw new TypeError("Empty or duplicate ZIP entry path.");
    originalNames.add(rawName);

    const directory = rawName.endsWith("/") || rawName.endsWith("\\");
    const slashName = rawName.replace(/\\/g, "/");
    const clean = normalizePath(directory ? slashName.slice(0, -1) : slashName, rootMode);
    if (directory) continue;
    if ((flags & 1) !== 0 || (flags & 0x40) !== 0 || ![0, 8].includes(method)) throw new TypeError("Encrypted or unsupported ZIP entry.");
    if (!uncompressedSize || uncompressedSize > MAX_PACKAGE_FILE_BYTES || compressedSize > MAX_PACKAGE_FILE_BYTES) throw new TypeError("ZIP entry exceeds the 8 MB limit.");
    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > MAX_PACKAGE_ARCHIVE_BYTES) throw new TypeError("ZIP entries exceed the 20 MB total uncompressed limit.");
    if (!isMetadataPath(slashName) && allowedFiles && !allowedFiles.has(clean)) throw new TypeError("Unexpected ZIP package file: " + clean);
    if (!isMetadataPath(slashName) && files.has(clean)) throw new TypeError("Duplicate normalized ZIP entry path: " + clean);
    if (localOffset + 30 > centralOffset || u32(bytes, localOffset) !== 0x04034b50) throw new TypeError("Invalid ZIP local file header.");
    const localFlags = u16(bytes, localOffset + 6);
    const localMethod = u16(bytes, localOffset + 8);
    const localNameLength = u16(bytes, localOffset + 26);
    const localExtraLength = u16(bytes, localOffset + 28);
    const localNameEnd = localOffset + 30 + localNameLength;
    const dataStart = localNameEnd + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataStart > centralOffset || dataEnd > centralOffset) throw new TypeError("Truncated ZIP entry data.");
    const localName = bytes.toString("utf8", localOffset + 30, localNameEnd);
    if (localName !== rawName || localFlags !== flags || localMethod !== method) throw new TypeError("ZIP local and central entry metadata do not match.");
    const compressed = bytes.subarray(dataStart, dataEnd);
    let data;
    try {
      data = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: MAX_PACKAGE_FILE_BYTES });
    } catch {
      throw new TypeError("ZIP entry could not be safely decompressed.");
    }
    if (data.length !== uncompressedSize || crc32(data) !== expectedCrc) throw new TypeError("ZIP entry size or CRC does not match.");
    if (isMetadataPath(slashName)) continue;
    files.set(clean, data);
  }
  if (cursor !== centralOffset + centralSize) throw new TypeError("ZIP central-directory entry count does not match its bounds.");
  return files;
}
