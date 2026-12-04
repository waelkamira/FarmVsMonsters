import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(resolve(root, file), "utf8");

test("FX Studio character publish request is stored locally for the Release Center", () => {
  const route = read("app/api/studio/assets/route.js");
  const workspace = read("app/fx-studio/FxStudioWorkspace.jsx");
  assert.match(route, /operation==="request-publish"/);
  assert.match(route, /scope:"local-release-center"/);
  assert.match(route, /state:"queued-local"/);
  assert.match(route, /storage:"local"/);
  assert.match(route, /لن يتم الاتصال بـ GitHub/);
  assert.match(workspace, /assetAction\("request-publish"\)/);
  assert.match(workspace, /fetch\("\/api\/studio\/assets"/);
  assert.doesNotMatch(workspace, /\/api\/studio\/asset-release/);
});
