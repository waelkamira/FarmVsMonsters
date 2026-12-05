import { inflateSync } from "node:zlib";
import { readSafeZipEntries } from "./safeZipReader.server.mjs";

const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const REQUIRED = new Set(["manifest.json", "preview.png", "plant-def.json"]);
const OPTIONAL = new Set(["pvz-rig.json", "pvz-effects.json", "P001-orb-projectile.png", "electric-tree-fx.js", "parts-overview.png", "REPORT.md"]);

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

export function extractPlantPackageFiles(output) {
  if (!(output instanceof Map)) throw new TypeError("Plant package files must be a Map.");
  if (output.size > 16 || (output.entryCount ?? output.size) > 16) throw new TypeError("Plant package contains too many entries.");
  if ([...REQUIRED].some((name) => !output.has(name))) throw new TypeError("الحزمة يجب أن تحتوي manifest.json وpreview.png وplant-def.json.");
  for (const name of output.keys()) {
    if (!REQUIRED.has(name) && !OPTIONAL.has(name)) throw new TypeError("ملف غير متوقع داخل الحزمة: " + name);
  }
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

export function extractPlantPackageZip(input) {
  const output = readSafeZipEntries(input, { maxEntries: 16, rootMode: "single", allowedFiles: new Set([...REQUIRED, ...OPTIONAL]) });
  return extractPlantPackageFiles(output);
}
