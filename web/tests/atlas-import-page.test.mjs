import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/atlas-import/page.jsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const importer = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");

test("Atlas import and folder import live on a standalone authenticated Studio page", () => {
  assert.match(page, /<AtlasImportPanel assets=\{assets\} busy=\{busy\} onImported=\{refreshAssets\} \/>/);
  assert.match(page, /fetch\("\/api\/studio\/session"/);
  assert.match(page, /fetch\("\/api\/studio\/assets"/);
  assert.match(page, /href="\/fx-studio"/);
  assert.ok(importer.includes("<AtlasFolderImport"));
  assert.ok(!workspace.includes("AtlasImportPanel"), "FX Studio must not render the Atlas import form");
  assert.ok(workspace.includes('href="/studio/atlas-import"'), "FX Studio should link to the standalone importer");
});
