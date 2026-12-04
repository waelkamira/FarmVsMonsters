import { inflateRawSync, inflateSync } from "node:zlib";

const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const REQUIRED = new Set(["manifest.json", "preview.png", "plant-def.json"]);
const OPTIONAL = new Set(["pvz-rig.json", "pvz-effects.json", "P001-orb-projectile.png", "electric-tree-fx.js", "parts-overview.png", "REPORT.md"]);

function readU16(bytes, offset) { return bytes.readUInt16LE(offset); }
function readU32(bytes, offset) { return bytes.readUInt32LE(offset); }

function parseJson(output, name) {
  try { return JSON.parse(output.get(name).toString("utf8")); }
  catch { throw new TypeError(name + " لا يحتوي JSON صالحاً بترميز UTF-8."); }
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index++) {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  CRC_TABLE[index] = value >>> 0;
}
function pngCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function validatePlantPackagePng(bytes, name, width, height) {
  const fail = () => { throw new TypeError(name + " يجب أن تكون PNG شفافة سليمة وقابلة للفك بمقاس " + width + "×" + height + "."); };
  if (!Buffer.isBuffer(bytes)) bytes = Buffer.from(bytes || []);
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) fail();
  let offset = 8, seenHeader = false, seenData = false, dataEnded = false, seenEnd = false;
  let colorType = 0;
  const compressedParts = [];
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8, crcOffset = dataStart + length, next = crcOffset + 4;
    if (length > MAX_ENTRY_BYTES || next > bytes.length || !/^[A-Za-z]{4}$/.test(type)) fail();
    const chunkData = bytes.subarray(dataStart, crcOffset);
    if (pngCrc32(bytes.subarray(offset + 4, crcOffset)) !== bytes.readUInt32BE(crcOffset)) fail();
    if (!seenHeader && type !== "IHDR") fail();
    if (type === "IHDR") {
      if (seenHeader || length !== 13) fail();
      seenHeader = true;
      if (chunkData.readUInt32BE(0) !== width || chunkData.readUInt32BE(4) !== height) fail();
      if (chunkData[8] !== 8 || ![4, 6].includes(chunkData[9]) || chunkData[10] !== 0 || chunkData[11] !== 0 || chunkData[12] !== 0) fail();
      colorType = chunkData[9];
    } else if (type === "IDAT") {
      if (dataEnded || seenEnd) fail();
      seenData = true;
      compressedParts.push(chunkData);
    } else if (type === "IEND") {
      if (length !== 0 || !seenData || seenEnd) fail();
      seenEnd = true;
      offset = next;
      break;
    } else {
      if (seenData) dataEnded = true;
      if (type[0] === type[0].toUpperCase()) fail();
    }
    offset = next;
  }
  if (!seenHeader || !seenData || !seenEnd || offset !== bytes.length) fail();
  const bytesPerPixel = colorType === 6 ? 4 : 2;
  const rowBytes = width * bytesPerPixel;
  const expectedLength = (rowBytes + 1) * height;
  let decoded;
  try { decoded = inflateSync(Buffer.concat(compressedParts), { maxOutputLength: expectedLength }); }
  catch { fail(); }
  if (decoded.length !== expectedLength) fail();
  for (let row = 0; row < height; row++) if (decoded[row * (rowBytes + 1)] > 4) fail();
}

export function extractPlantPackageZip(input) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (bytes.length < 22 || bytes.length > MAX_ARCHIVE_BYTES) throw new TypeError("حجم ملف ZIP غير صالح أو يتجاوز 20 MB.");
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (readU32(bytes, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new TypeError("لم يتم العثور على فهرس ZIP.");
  if (readU16(bytes, eocd + 4) !== 0 || readU16(bytes, eocd + 6) !== 0) throw new TypeError("حزم ZIP متعددة الأقراص غير مدعومة.");
  const entriesOnDisk = readU16(bytes, eocd + 8), entries = readU16(bytes, eocd + 10);
  if (entriesOnDisk !== entries || !entries || entries > 16) throw new TypeError("عدد ملفات ZIP غير صالح.");
  const centralSize = readU32(bytes, eocd + 12);
  let cursor = readU32(bytes, eocd + 16);
  if (cursor + centralSize > eocd) throw new TypeError("بيانات فهرس ZIP غير صالحة.");
  const output = new Map();
  for (let index = 0; index < entries; index++) {
    if (readU32(bytes, cursor) !== 0x02014b50) throw new TypeError("مدخل ZIP غير صالح.");
    const flags = readU16(bytes, cursor + 8), method = readU16(bytes, cursor + 10);
    const compressedSize = readU32(bytes, cursor + 20), uncompressedSize = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28), extraLength = readU16(bytes, cursor + 30), commentLength = readU16(bytes, cursor + 32);
    const localOffset = readU32(bytes, cursor + 42);
    const name = bytes.toString("utf8", cursor + 46, cursor + 46 + nameLength).replace(/\\/g, "/");
    cursor += 46 + nameLength + extraLength + commentLength;
    if (!name || name.startsWith("/") || name.split("/").includes("..") || name.includes("\0")) throw new TypeError("مسار ملف غير آمن داخل ZIP.");
    if (name.endsWith("/")) continue;
    const clean = name.replace(/^[^/]+\//, "");
    if ((!REQUIRED.has(clean) && !OPTIONAL.has(clean)) || output.has(clean)) throw new TypeError("ملف غير متوقع أو مكرر داخل الحزمة: " + name);
    if ((flags & 1) !== 0 || ![0, 8].includes(method)) throw new TypeError("ضغط ZIP مشفر أو غير مدعوم.");
    if (!uncompressedSize || uncompressedSize > MAX_ENTRY_BYTES || compressedSize > MAX_ENTRY_BYTES) throw new TypeError("أحد ملفات الحزمة يتجاوز 8 MB.");
    if (localOffset + 30 > bytes.length || readU32(bytes, localOffset) !== 0x04034b50) throw new TypeError("ترويسة ZIP المحلية غير صالحة.");
    const localNameLength = readU16(bytes, localOffset + 26), localExtraLength = readU16(bytes, localOffset + 28);
    const localName = bytes.toString("utf8", localOffset + 30, localOffset + 30 + localNameLength).replace(/\\/g, "/");
    if (localName !== name) throw new TypeError("اسم الملف المحلي لا يطابق فهرس ZIP.");
    const dataStart = localOffset + 30 + localNameLength + localExtraLength, dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) throw new TypeError("ملف ZIP مبتور.");
    const compressed = bytes.subarray(dataStart, dataEnd);
    const data = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
    if (data.length !== uncompressedSize) throw new TypeError("حجم ملف ZIP بعد فك الضغط غير مطابق.");
    output.set(clean, data);
  }
  if ([...REQUIRED].some(name => !output.has(name))) throw new TypeError("الحزمة يجب أن تحتوي manifest.json وpreview.png وplant-def.json.");
  const manifest = parseJson(output, "manifest.json");
  if (manifest.files?.rig && manifest.files.rig !== "pvz-rig.json") throw new TypeError("مسار Rig في manifest.json غير مدعوم.");
  if (manifest.files?.effects && manifest.files.effects !== "pvz-effects.json") throw new TypeError("مسار المؤثرات في manifest.json غير مدعوم.");
  if (manifest.files?.rig && !output.has(manifest.files.rig)) throw new TypeError("حزمة النبات تفتقد ملف pvz-rig.json المشار إليه في manifest.json.");
  if (manifest.files?.effects && !output.has(manifest.files.effects)) throw new TypeError("حزمة النبات تفتقد ملف pvz-effects.json المشار إليه في manifest.json.");
  validatePlantPackagePng(output.get("preview.png"), "preview.png", 512, 512);
  const projectileName = manifest.files?.projectile || "P001-orb-projectile.png";
  if (projectileName !== "P001-orb-projectile.png" && !/^[a-z0-9-]+\.png$/.test(projectileName)) {
    throw new TypeError("اسم ملف القذيفة في manifest.json غير صالح.");
  }
  const projectileBytes = output.get(projectileName) || null;
  if (manifest.files?.projectile && !projectileBytes) throw new TypeError("حزمة النبات تفتقد ملف القذيفة المشار إليه في manifest.json.");
  if (projectileBytes) validatePlantPackagePng(projectileBytes, projectileName, 448, 224);
  const rig = output.has("pvz-rig.json") ? parseJson(output, "pvz-rig.json") : null;
  const effects = output.has("pvz-effects.json") ? parseJson(output, "pvz-effects.json") : null;
  return {
    manifest,
    definition: parseJson(output, "plant-def.json"),
    rig,
    effects,
    previewBytes: new Uint8Array(output.get("preview.png")),
    projectileBytes: projectileBytes ? new Uint8Array(projectileBytes) : null,
    projectileGrid: projectileBytes ? { frameCount: 8, rows: 2, columns: 4 } : null,
    hasUntrustedFxSource: output.has("electric-tree-fx.js")
  };
}
