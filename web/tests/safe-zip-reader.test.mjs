import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { MAX_PACKAGE_ARCHIVE_BYTES, MAX_PACKAGE_FILE_BYTES, readSafeZipEntries } from "../game/studio/safeZipReader.server.mjs";
import { extractCutoutPackageZip } from "../game/studio/cutoutPackageZip.server.mjs";
import { extractPlantPackageZip } from "../game/studio/plantPackageZip.server.mjs";

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const [name, value, method = 8] of entries) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(value);
    const compressed = method === 8 ? deflateRawSync(data) : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(local, 30);
    localParts.push(local, compressed);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(localOffset, 42);
    nameBytes.copy(central, 46);
    centralParts.push(central);
    localOffset += local.length + compressed.length;
  }
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, central, end]);
}

test("shared ZIP reader preserves nested resource roots and strips a single package folder", () => {
  const zip = makeZip([
    ["bundle/manifest.json", Buffer.from("{}")],
    ["bundle/resources/bolt.png", Buffer.from("bolt")]
  ]);
  const files = readSafeZipEntries(zip, { rootMode: "single" });
  assert.deepEqual([...files.keys()], ["manifest.json", "resources/bolt.png"]);
  assert.equal(files.get("resources/bolt.png").toString(), "bolt");
});

test("shared ZIP reader ignores macOS and Windows metadata files without exposing them", () => {
  const zip = makeZip([
    ["bundle/manifest.json", Buffer.from("{}")],
    ["bundle/__MACOSX/._manifest.json", Buffer.from("metadata")],
    ["bundle/.DS_Store", Buffer.from("metadata")],
    ["bundle/folder/Thumbs.db", Buffer.from("metadata")]
  ]);
  const files = readSafeZipEntries(zip, { rootMode: "single" });
  assert.deepEqual([...files.keys()], ["manifest.json"]);
});

test("shared ZIP reader rejects traversal, absolute, drive-qualified and dot-segment paths", () => {
  for (const name of ["../escape.txt", "bundle/../../escape.txt", "/absolute.txt", "C:/escape.txt", "bundle/./file.txt"]) {
    assert.throws(() => readSafeZipEntries(makeZip([[name, Buffer.from("x")]])), /Unsafe ZIP entry path/);
  }
});

test("shared ZIP reader rejects duplicate original and normalized paths", () => {
  const duplicate = makeZip([
    ["same.txt", Buffer.from("one")],
    ["same.txt", Buffer.from("two")]
  ]);
  assert.throws(() => readSafeZipEntries(duplicate), /duplicate ZIP entry path/i);

  const normalizedDuplicate = makeZip([
    ["one/manifest.json", Buffer.from("{}")],
    ["two/manifest.json", Buffer.from("{}")]
  ]);
  assert.throws(() => readSafeZipEntries(normalizedDuplicate, { rootMode: "single" }), /Duplicate normalized/);
});

test("shared ZIP reader verifies CRC and local/central metadata consistency", () => {
  const valid = makeZip([["data.txt", Buffer.from("verified")]]);
  assert.equal(readSafeZipEntries(valid).get("data.txt").toString(), "verified");
  const corruptedCrc = Buffer.from(valid);
  const centralOffset = corruptedCrc.readUInt32LE(corruptedCrc.length - 6);
  corruptedCrc.writeUInt32LE(corruptedCrc.readUInt32LE(centralOffset + 16) ^ 0x01, centralOffset + 16);
  assert.throws(() => readSafeZipEntries(corruptedCrc), /CRC/);

  const mismatchedLocalHeader = Buffer.from(valid);
  mismatchedLocalHeader[6] ^= 0x01;
  assert.throws(() => readSafeZipEntries(mismatchedLocalHeader), /metadata do not match/);
});

test("the committed M003 archive still extracts through the shared reader", async () => {
  const archive = await readFile(new URL("../../files from claude/M003.zip", import.meta.url));
  const result = extractCutoutPackageZip(archive);
  assert.equal(result.manifest.assetId, "M003");
  assert.equal(result.definition.externalId, "M003");
  assert.equal(result.rig.parts.filter((part) => part.type === "wheel").length, 2);
});

test("the P001 fixture extracts with harmless macOS and Windows metadata entries", async () => {
  const packageFiles = [
    "manifest.json", "preview.png", "plant-def.json", "pvz-rig.json", "pvz-effects.json",
    "P001-orb-projectile.png", "electric-tree-fx.js", "parts-overview.png", "REPORT.md"
  ];
  const entries = await Promise.all(packageFiles.map(async (name) => [
    "P001/" + name,
    await readFile(new URL("../../files from claude/P001/" + name, import.meta.url))
  ]));
  entries.push(
    ["P001/__MACOSX/._manifest.json", Buffer.from("metadata")],
    ["P001/.DS_Store", Buffer.from("metadata")],
    ["P001/Thumbs.db", Buffer.from("metadata")]
  );
  const result = extractPlantPackageZip(makeZip(entries));
  assert.equal(result.manifest.assetId, "P001");
  assert.equal(result.definition.externalId, "P001");
  assert.equal(result.projectileBytes.length > 0, true);
});

test("shared ZIP reader enforces package-specific allowlists after path normalization", () => {
  const zip = makeZip([
    ["plant/manifest.json", Buffer.from("{}")],
    ["plant/extra.bin", Buffer.from("unexpected")]
  ]);
  assert.throws(() => readSafeZipEntries(zip, {
    rootMode: "single",
    allowedFiles: new Set(["manifest.json", "preview.png"])
  }), /Unexpected ZIP package file/);
});

test("shared ZIP reader enforces the common archive and uncompressed-file limits", () => {
  assert.throws(
    () => readSafeZipEntries(Buffer.alloc(MAX_PACKAGE_ARCHIVE_BYTES + 1)),
    /exceeds 20 MB/
  );
  assert.doesNotThrow(() => readSafeZipEntries(makeZip([["large.bin", Buffer.alloc(MAX_PACKAGE_FILE_BYTES, 0x41), 0]])));
  assert.throws(
    () => readSafeZipEntries(makeZip([["large.bin", Buffer.alloc(MAX_PACKAGE_FILE_BYTES + 1, 0x41), 0]])),
    /exceeds the 8 MB limit/
  );
});

test("shared ZIP reader enforces a common total uncompressed-size limit", () => {
  const zip = makeZip([
    ["one.bin", Buffer.alloc(8 * 1024 * 1024, 0x41)],
    ["two.bin", Buffer.alloc(8 * 1024 * 1024, 0x42)],
    ["three.bin", Buffer.alloc(5 * 1024 * 1024, 0x43)]
  ]);
  assert.ok(zip.length < MAX_PACKAGE_ARCHIVE_BYTES);
  assert.throws(() => readSafeZipEntries(zip), /20 MB total uncompressed limit/);
});
