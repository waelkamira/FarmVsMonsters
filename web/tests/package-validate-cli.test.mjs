import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(WEB_ROOT, "scripts", "validate-package.mjs");
const M003_ZIP = fileURLToPath(new URL("../../files from claude/M003.zip", import.meta.url));

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}
function makeTransparentPng(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const rowBytes = width * 4 + 1;
  const raw = Buffer.alloc(rowBytes * height);
  for (let row = 0; row < height; row++) raw[row * rowBytes] = row % 5;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}
function runCli(input, extra = []) {
  return spawnSync(process.execPath, [SCRIPT, input, "--json", ...extra], {
    cwd: WEB_ROOT,
    encoding: "utf8"
  });
}
async function withTempFolder(run) {
  const root = await mkdtemp(path.join(tmpdir(), "fvm-package-validate-"));
  try { await run(root); }
  finally { await rm(root, { recursive: true, force: true }); }
}

test("package:validate validates the committed M003 ZIP through the cutout importer", () => {
  const result = runCli(M003_ZIP);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.valid, true);
  assert.equal(report.packageType, "monster");
  assert.equal(report.packageId, "m003");
  assert.ok(report.warnings.some((warning) => warning.code === "ANIMATIONS_NEED_REVIEW"));
});

test("package:validate accepts a plant package directory and fully validates preview.png", async () => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "plant-package");
    const packageRoot = path.join(folder, "P001");
    await mkdir(packageRoot, { recursive: true });
    const manifest = {
      packageVersion: 1,
      schemaVersion: 1,
      assetType: "plant",
      assetId: "P001",
      files: { preview: "preview.png", definition: "plant-def.json" }
    };
    const definition = {
      assetType: "plant",
      id: "p001",
      name: "CLI Test Plant",
      rows: 1,
      columns: 1,
      frameCount: 1
    };
    await writeFile(path.join(packageRoot, "manifest.json"), JSON.stringify(manifest));
    await writeFile(path.join(packageRoot, "plant-def.json"), JSON.stringify(definition));
    await writeFile(path.join(packageRoot, "preview.png"), makeTransparentPng(512, 512));
    await writeFile(path.join(packageRoot, ".DS_Store"), "metadata");
    const result = runCli(folder);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.valid, true);
    assert.equal(report.packageType, "plant");
    assert.equal(report.packageId, "p001");
  });
});

test("package:validate accepts a universal package directory and validates its preview resource", async () => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "universal-package");
    await mkdir(folder);
    const manifest = {
      packageFormat: "fvm-universal-package",
      packageVersion: 1,
      schemaVersion: "1.0",
      metadata: { packageId: "cli-universal", name: "CLI Universal" },
      assets: [{ id: "cli-universal", type: "plant", name: "CLI Universal", previewResourceId: "preview", componentIds: ["visual"] }],
      components: [{ id: "visual", type: "VisualComponent", config: { resourceId: "preview", fit: "contain" } }],
      capabilities: [],
      relationships: [],
      resources: [{ id: "preview", path: "preview.png", type: "image", required: true, format: "png", role: "preview" }],
      dependencies: [],
      compatibility: { engine: "phaser", engineVersion: "3.90.0", minimumSchemaVersion: "1.0" }
    };
    await writeFile(path.join(folder, "manifest.json"), JSON.stringify(manifest));
    await writeFile(path.join(folder, "preview.png"), makeTransparentPng(512, 512));
    const result = runCli(folder);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.valid, true);
    assert.equal(report.packageType, "universal");
    assert.equal(report.packageId, "cli-universal");
    assert.deepEqual(report.assetIds, ["cli-universal"]);
  });
});

test("package:validate rejects a PNG preview with a corrupted chunk CRC", async () => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "bad-preview");
    await mkdir(folder);
    const manifest = {
      packageFormat: "fvm-universal-package",
      packageVersion: 1,
      schemaVersion: "1.0",
      metadata: { packageId: "bad-preview", name: "Bad Preview" },
      assets: [{ id: "bad-preview", type: "plant", name: "Bad Preview", previewResourceId: "preview", componentIds: ["visual"] }],
      components: [{ id: "visual", type: "VisualComponent", config: { resourceId: "preview", fit: "contain" } }],
      resources: [{ id: "preview", path: "preview.png", type: "image", required: true, format: "png", role: "preview" }],
      compatibility: { engine: "phaser", engineVersion: "3.90.0", minimumSchemaVersion: "1.0" }
    };
    const corrupted = makeTransparentPng(16, 16);
    corrupted[corrupted.length - 1] ^= 0xff;
    await writeFile(path.join(folder, "manifest.json"), JSON.stringify(manifest));
    await writeFile(path.join(folder, "preview.png"), corrupted);
    const result = runCli(folder);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.valid, false);
    assert.ok(report.errors.some((error) => error.code === "INVALID_RESOURCE" && /PNG preview/.test(error.message)));
  });
});

test("package:validate returns stable UNKNOWN_FIELD JSON and a nonzero exit code", async () => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "invalid-universal");
    await mkdir(folder);
    const manifest = {
      packageFormat: "fvm-universal-package",
      packageVersion: 1,
      schemaVersion: "1.0",
      metadata: { packageId: "invalid-cli", name: "Invalid CLI" },
      assets: [{ id: "invalid-cli", type: "plant", name: "Invalid CLI", componentIds: [] }],
      unexpected: true
    };
    await writeFile(path.join(folder, "manifest.json"), JSON.stringify(manifest));
    const result = runCli(folder);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.valid, false);
    assert.equal(report.packageType, "universal");
    assert.ok(report.errors.some((error) => error.code === "UNKNOWN_FIELD" && error.path === "manifest.unexpected"));
  });
});

test("package:validate rejects symbolic links in package folders", async (t) => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "symlink-package");
    await mkdir(folder);
    const outside = path.join(root, "outside");
    await mkdir(outside);
    await writeFile(path.join(outside, "manifest.json"), "{}");
    try {
      if (process.platform === "win32") {
        await symlink(outside, path.join(folder, "manifest.json"), "junction");
      } else {
        await symlink(path.join(outside, "manifest.json"), path.join(folder, "manifest.json"));
      }
    } catch (error) {
      if (["EPERM", "EACCES", "ENOSYS"].includes(error.code)) {
        t.skip("This Windows environment does not permit creating a junction or symbolic link.");
        return;
      }
      throw error;
    }
    const result = runCli(folder);
    assert.equal(result.status, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.errors[0].category, "security_violations");
    assert.match(report.errors[0].message, /Symbolic links/);
  });
});
