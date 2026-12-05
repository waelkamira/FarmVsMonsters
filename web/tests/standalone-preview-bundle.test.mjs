import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isValidStandaloneResourceId, replaceResourcePaths } from "../game/preview/standalonePreviewResources.mjs";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(webRoot, "public", "studio-preview.html");

test("preview bundle compiles the real BattleScene into one standalone HTML file", () => {
  const existedBefore = existsSync(outputPath);
  const original = existedBefore ? readFileSync(outputPath) : null;
  try {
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
  } finally {
    if (existedBefore) {
      if (original) writeFileSync(outputPath, original);
    } else if (existsSync(outputPath)) {
      unlinkSync(outputPath);
    }
  }
});

test("standalone preview accepts only bounded validated resource payloads and maps package APIs in memory", () => {
  const entry = readFileSync(path.join(webRoot, "game/preview/standalonePreviewEntry.mjs"), "utf8");
  const page = readFileSync(path.join(webRoot, "app/studio/universal-package-import/page.jsx"), "utf8");
  const bundler = readFileSync(path.join(webRoot, "scripts/build-preview-bundle.mjs"), "utf8");
  const route = readFileSync(path.join(webRoot, "app/api/studio/universal-package-preview/route.js"), "utf8");
  const packageJson = JSON.parse(readFileSync(path.join(webRoot, "package.json"), "utf8"));
  assert.equal(packageJson.scripts["preview:bundle"], "node scripts/build-preview-bundle.mjs");
  assert.equal(packageJson.devDependencies.esbuild, "0.28.2");
  assert.match(entry, /from "phaser"/);
  assert.match(entry, /from "\.\.\/scenes\/BattleScene\.js"/);
  assert.match(entry, /from "\.\.\/scenes\/PauseScene\.js"/);
  assert.match(entry, /standalonePreviewResources\.mjs/);
  assert.match(entry, /isValidStandaloneResourceId\(resource\.id\)/);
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
  assert.match(page, /standaloneRequestGenerationRef/);
  assert.match(page, /requestGeneration !== standaloneRequestGenerationRef\.current/);
  assert.match(page, /invalidateStandalonePreviewRequest/);
  assert.match(bundler, /\.replace\("\/\* FVM_STANDALONE_RUNTIME \*\/", \(\) => bundle\)/);
});

test("standalone preview preserves asset metadata while rewriting only resource paths", () => {
  assert.equal(isValidStandaloneResourceId("TowerPreview"), true);
  assert.equal(isValidStandaloneResourceId(""), false);
  assert.equal(isValidStandaloneResourceId(" leading"), false);
  const asset = {
    id: "tower-preview",
    type: "monster",
    path: "monster",
    previewUrl: "monster",
    universalPackage: {
      manifest: {
        resources: [{ id: "TowerPreview", path: "monster", type: "image", format: "png" }]
      },
      resourcePaths: { TowerPreview: "monster" }
    }
  };
  const replacements = new Map([["monster", "/api/studio/assets?preview=standalone&resource=TowerPreview"]]);
  const replaced = replaceResourcePaths(asset, replacements);
  assert.equal(replaced.id, "tower-preview");
  assert.equal(replaced.type, "monster");
  assert.equal(replaced.path, replacements.get("monster"));
  assert.equal(replaced.previewUrl, replacements.get("monster"));
  assert.equal(replaced.universalPackage.manifest.resources[0].id, "TowerPreview");
  assert.equal(replaced.universalPackage.manifest.resources[0].type, "image");
  assert.equal(replaced.universalPackage.manifest.resources[0].format, "png");
  assert.equal(replaced.universalPackage.manifest.resources[0].path, replacements.get("monster"));
});
