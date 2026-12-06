import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink, cp, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeDiagnostic, normalizeValidationResult } from "../game/studio/packageDiagnostics.mjs";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(WEB_ROOT, "scripts", "validate-package.mjs");
const M003_ZIP = fileURLToPath(new URL("../../files from claude/M003.zip", import.meta.url));
const SHAPE = ["code", "file", "path", "message", "severity"];

function runCli(input) {
  return spawnSync(process.execPath, [SCRIPT, input, "--json"], { cwd: WEB_ROOT, encoding: "utf8" });
}
async function withTempFolder(run) {
  const root = await mkdtemp(path.join(tmpdir(), "fvm-diagnostics-"));
  try { await run(root); }
  finally { await rm(root, { recursive: true, force: true }); }
}
function assertSpecShape(entry, severity) {
  for (const key of SHAPE) assert.ok(Object.hasOwn(entry, key), "diagnostic is missing " + key + ": " + JSON.stringify(entry));
  assert.equal(entry.severity, severity);
  assert.equal(typeof entry.code, "string");
  assert.equal(typeof entry.message, "string");
  assert.ok(entry.file === null || typeof entry.file === "string");
  assert.ok(entry.path === null || typeof entry.path === "string");
}

test("normalizeDiagnostic emits code/file/path/message/severity and keeps existing fields", () => {
  const entry = normalizeDiagnostic({ code: "UNKNOWN_FIELD", path: "manifest.unexpected", category: "correctable_errors", message: "Unknown manifest field: unexpected" }, "error");
  assert.deepEqual(entry, {
    code: "UNKNOWN_FIELD", file: "manifest.json", path: "manifest.unexpected",
    message: "Unknown manifest field: unexpected", severity: "error", category: "correctable_errors"
  });
});

test("normalizeDiagnostic never guesses a file", () => {
  assert.equal(normalizeDiagnostic({ code: "INVALID_PACKAGE", message: "Unsafe package folder path: ../x" }, "error").file, null);
  assert.equal(normalizeDiagnostic({ code: "ANIMATIONS_NEED_REVIEW", message: "review" }, "warning").file, null);
  assert.equal(normalizeDiagnostic({ code: "X", path: "somewhere.else", message: "m" }, "error").file, null);
});

test("normalizeDiagnostic honors explicit or contextual file attribution", () => {
  assert.equal(normalizeDiagnostic({ code: "X", file: "plant-def.json", path: "rows", message: "m" }, "error").file, "plant-def.json");
  assert.equal(normalizeDiagnostic({ code: "X", context: { file: "pvz-rig.json" }, message: "m" }, "warning").file, "pvz-rig.json");
});

test("normalizeDiagnostic ignores a caller-supplied severity and rejects unknown severities", () => {
  assert.equal(normalizeDiagnostic({ code: "X", message: "m", severity: "fatal" }, "warning").severity, "warning");
  assert.throws(() => normalizeDiagnostic({ code: "X", message: "m" }, "fatal"), /Unknown diagnostic severity/);
});

test("normalizeValidationResult leaves non-diagnostic fields untouched", () => {
  const result = normalizeValidationResult({ valid: true, packageType: "plant", input: "p", packageId: "p", assetIds: ["p"], warnings: [{ code: "W", message: "w" }], errors: [] });
  assert.equal(result.valid, true);
  assert.deepEqual(result.assetIds, ["p"]);
  assertSpecShape(result.warnings[0], "warning");
});

test("package:validate reports spec-shaped warnings for the committed M003 ZIP", () => {
  const result = runCli(M003_ZIP);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.valid, true);
  const warning = report.warnings.find((item) => item.code === "ANIMATIONS_NEED_REVIEW");
  assert.ok(warning);
  assertSpecShape(warning, "warning");
  assert.equal(warning.file, "monster-def.json");
});

test("package:validate reports spec-shaped P001 warnings with actual package file context", () => {
  const P001_DIR = fileURLToPath(new URL("../../files from claude/P001", import.meta.url));
  const result = runCli(P001_DIR);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  const warning = report.warnings.find((item) => item.code === "UNTRUSTED_FX_SOURCE");
  assert.ok(warning);
  assertSpecShape(warning, "warning");
  assert.equal(warning.file, "electric-tree-fx.js");
});

test("package:validate reports spec-shaped plant package errors", async () => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "invalid-plant");
    await cp(fileURLToPath(new URL("../../files from claude/P001", import.meta.url)), folder, { recursive: true });
    const definitionPath = path.join(folder, "plant-def.json");
    const definition = JSON.parse(await readFile(definitionPath, "utf8"));
    definition.sourceImage.canvasWidth = 1024;
    await writeFile(definitionPath, JSON.stringify(definition));
    const result = runCli(folder);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.ok(report.errors.length);
    for (const error of report.errors) assertSpecShape(error, "error");
  });
});

test("package:validate preserves strict plant unknown-field file and path diagnostics", async () => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "unknown-plant-field");
    const fixture = fileURLToPath(new URL("../../files from claude/P001", import.meta.url));
    await cp(fixture, folder, { recursive: true });
    const definitionPath = path.join(folder, "plant-def.json");
    const definition = JSON.parse(await readFile(definitionPath, "utf8"));
    definition.rogue = true;
    await writeFile(definitionPath, JSON.stringify(definition));

    const result = runCli(folder);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    const error = report.errors.find((entry) => entry.code === "UNKNOWN_FIELD");
    assert.ok(error);
    assertSpecShape(error, "error");
    assert.equal(error.file, "plant-def.json");
    assert.equal(error.path, "plant-def.rogue");
  });
});

test("package:validate reports spec-shaped errors with the manifest file for unknown universal fields", async () => {
  await withTempFolder(async (root) => {
    const folder = path.join(root, "unknown-field");
    await mkdir(folder);
    await writeFile(path.join(folder, "manifest.json"), JSON.stringify({
      packageFormat: "fvm-universal-package", packageVersion: 1, schemaVersion: "1.0",
      metadata: { packageId: "diag-universal", name: "Diag" },
      assets: [{ id: "diag-universal", type: "plant", name: "Diag", componentIds: [] }],
      unexpected: true
    }));
    const result = runCli(folder);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    const error = report.errors.find((item) => item.code === "UNKNOWN_FIELD");
    assert.ok(error);
    assertSpecShape(error, "error");
    assert.equal(error.file, "manifest.json");
    assert.equal(error.path, "manifest.unexpected");
    assert.ok(Object.hasOwn(error, "category"), "existing category field must be preserved");
  });
});

test("package:validate reports spec-shaped thrown errors without inventing a file", async (t) => {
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
    assertSpecShape(report.errors[0], "error");
    assert.equal(report.errors[0].file, null);
    assert.equal(report.errors[0].category, "security_violations");
  });
});
