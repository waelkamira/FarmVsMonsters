import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  mergeStudioReleaseRegistry,
  mergeStudioReleaseStageConfig
} from "../game/studio/studioReleaseMerge.mjs";
import { mergeBattleGridLayouts } from "../game/studio/battleGridSync.mjs";

test("release stage config takes Studio's authored value and preserves production-only stages", () => {
  const production = { version: 1, stages: { "1": { monsters: [{ id: "old" }] }, "2": { plants: [{ id: "p2" }] } } };
  const studio = { version: 1, stages: { "1": { monsters: [{ id: "m007" }] } } };
  assert.deepEqual(mergeStudioReleaseStageConfig({ production, studio }), {
    version: 1,
    stages: { "1": { monsters: [{ id: "m007" }] }, "2": { plants: [{ id: "p2" }] } }
  });
});

test("release registry keeps production-only assets, prefers Studio records, and applies explicit tombstones", () => {
  const production = {
    version: 1,
    assets: [
      { id: "shared", type: "plant", name: "Old name", sortOrder: 1, updatedAt: "2026-01-01T00:00:00Z" },
      { id: "production-only", type: "plant", name: "Keep me", sortOrder: 2, updatedAt: "2026-01-02T00:00:00Z" },
      { id: "deleted-in-studio", type: "monster", name: "Remove", sortOrder: 1, updatedAt: "2026-01-01T00:00:00Z" }
    ],
    deletedAssetIds: []
  };
  const studio = {
    version: 1,
    assets: [
      { id: "shared", type: "plant", name: "Studio name", sortOrder: 1, updatedAt: "2026-02-01T00:00:00Z" },
      { id: "studio-only", type: "plant", name: "New", sortOrder: 3, updatedAt: "2026-02-01T00:00:00Z" }
    ],
    deletedAssetIds: [{ id: "deleted-in-studio", deletedAt: "2026-02-01T00:00:00Z" }]
  };
  const result = mergeStudioReleaseRegistry({ production, studio });
  const byId = new Map(result.assets.map((asset) => [asset.id, asset]));
  assert.equal(byId.get("shared").name, "Studio name");
  assert.equal(byId.get("production-only").name, "Keep me");
  assert.equal(byId.get("studio-only").name, "New");
  assert.equal(byId.has("deleted-in-studio"), false);
  assert.equal(result.deletedAssetIds.some((entry) => entry.id === "deleted-in-studio"), true);
});

test("a newer re-import survives an older deletion tombstone", () => {
  const result = mergeStudioReleaseRegistry({
    production: { version: 1, assets: [], deletedAssetIds: [{ id: "revived", deletedAt: "2026-01-01T00:00:00Z" }] },
    studio: { version: 1, assets: [{ id: "revived", type: "plant", updatedAt: "2026-02-01T00:00:00Z" }], deletedAssetIds: [] }
  });
  assert.equal(result.assets.some((asset) => asset.id === "revived"), true);
  assert.equal(result.deletedAssetIds.some((entry) => entry.id === "revived"), false);
});

test("release battle grid merge keeps the Studio grid when production only has an empty baseline", () => {
  const result = mergeBattleGridLayouts({
    base: { version: 1, stages: {} },
    local: { version: 1, stages: {} },
    remote: { version: 1, stages: { "1": { columns: 8, rows: 5, controlPoints: [[{ x: 1, y: 2 }]] } } }
  });
  assert.equal(result.stages["1"].controlPoints[0][0].x, 1);
});

test("release workflow resolves only known Studio JSON conflicts and blocks any remaining conflict", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/studio-release.yml", import.meta.url), "utf8");
  assert.match(workflow, /resolve-studio-release-conflicts\.mjs/);
  assert.match(workflow, /git diff --name-only --diff-filter=U/);
  assert.match(workflow, /No files were published/);
});
