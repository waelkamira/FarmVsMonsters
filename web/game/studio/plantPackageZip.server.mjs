import { inflateRawSync } from "node:zlib";

const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const REQUIRED = new Set(["manifest.json", "preview.png", "plant-def.json"]);

function readU16(bytes, offset) { return bytes.readUInt16LE(offset); }
function readU32(bytes, offset) { return bytes.readUInt32LE(offset); }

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
    const clean = name.replace(/^[^/]+\\//, "");
    if (!REQUIRED.has(clean) || output.has(clean)) throw new TypeError("ملف غير متوقع أو مكرر داخل الحزمة: " + name);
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
  if (output.size !== REQUIRED.size || [...REQUIRED].some(name => !output.has(name))) throw new TypeError("الحزمة يجب أن تحتوي manifest.json وpreview.png وplant-def.json.");
  const png = output.get("preview.png");
  if (png.length < 26 || png.toString("hex", 0, 8) !== "89504e470d0a1a0a" || png.readUInt32BE(16) !== 512 || png.readUInt32BE(20) !== 512 || ![4, 6].includes(png[25])) {
    throw new TypeError("preview.png يجب أن تكون PNG شفافة بمقاس 512×512.");
  }
  const parse = name => { try { return JSON.parse(output.get(name).toString("utf8")); } catch { throw new TypeError(name + " لا يحتوي JSON صالحاً بترميز UTF-8."); } };
  return { manifest: parse("manifest.json"), definition: parse("plant-def.json"), previewBytes: new Uint8Array(png) };
}
