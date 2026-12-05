import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, unlinkSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(webRoot, "public", "studio-preview.html");

test("preview bundle compiles the real BattleScene into one standalone HTML file", () => {
  const result = spawnSync(process.execPath, ["scripts/build-preview-bundle.mjs"], {
    cwd: webRoot,
    encoding: "utf8",
    timeout: 120000
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(existsSync(outputPath), true);
  const html = readFileSync(outputPath, "utf8");
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /FVMStandalonePreview/);
  assert.match(html, /BattleScene Preview/);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  unlinkSync(outputPath);
});

test("standalone preview accepts only bounded validated resource payloads and maps package APIs in memory", () => {
  const entry = readFileSync(path.join(webRoot, "game/preview/standalonePreviewEntry.mjs"), "utf8");
  const route = readFileSync(path.join(webRoot, "app/api/studio/universal-package-preview/route.js"), "utf8");
  const packageJson = JSON.parse(readFileSync(path.join(webRoot, "package.json"), "utf8"));
  assert.equal(packageJson.scripts["preview:bundle"], "node scripts/build-preview-bundle.mjs");
  assert.equal(packageJson.devDependencies.esbuild, "0.28.2");
  assert.match(entry, /from "phaser"/);
  assert.match(entry, /from "\.\.\/scenes\/BattleScene\.js"/);
  assert.match(entry, /from "\.\.\/scenes\/PauseScene\.js"/);
  assert.match(entry, /MAX_RESOURCE_BYTES = 3 \* 1024 \* 1024/);
  assert.match(entry, /MAX_TOTAL_BYTES = 3 \* 1024 \* 1024/);
  assert.match(entry, /XMLHttpRequest\.prototype\.open/);
  assert.match(entry, /fvm-standalone-preview-load/);
  assert.match(route, /includeRuntime/);
  assert.match(route, /runtimeResources/);
  assert.match(route, /runtimeBytes > 3 \* 1024 \* 1024/);
  assert.match(route, /MAX_STANDALONE_RESPONSE_BYTES = 4 \* 1024 \* 1024/);
  assert.match(route, /Buffer\.byteLength\(JSON\.stringify\(responseBody\)\)/);
  assert.match(route, /previewOnly: true/);
});
