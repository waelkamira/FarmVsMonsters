import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(resolve(root, file), "utf8");

test("FX Studio character publishing uses the validated release gate", () => {
  const route = read("app/api/studio/asset-release/route.js");
  const workspace = read("app/fx-studio/FxStudioWorkspace.jsx");
  const workflow = read("../.github/workflows/studio-release.yml");

  assert.match(route, /asset\.status !== "testing"/);
  assert.match(route, /scripts", "sync-studio-source-assets\.mjs/);
  assert.match(route, /studio-release\.yml\/dispatches/);
  assert.match(route, /source_sha: source\.sha/);
  assert.match(route, /status: 202/);
  assert.match(workspace, /isPublish \? "\/api\/studio\/asset-release" : "\/api\/studio\/assets"/);
  assert.match(workspace, /method: isPublish \? "POST" : "PATCH"/);
  assert.match(workspace, /releaseSubmittedKey/);
  assert.match(workflow, /studio-release-gate/i);
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run build/);
});
