import test from "node:test";
import assert from "node:assert/strict";
import {
  acquirePlantSubmission,
  createPlantCreationState,
  plantCreationReducer,
  releasePlantSubmission,
  validatePlantCreationDraft
} from "../game/studio/plantCreationWorkflow.mjs";

function validDraft(overrides = {}) {
  return {
    id: "test-pepper",
    name: "Test Pepper",
    file: { name: "test-pepper.png", type: "image/png", size: 1024 },
    spritePreviewStatus: "ready",
    rows: 3,
    columns: 3,
    frameCount: 9,
    animationProfile: {
      idle: { startFrame: 0, endFrame: 2, fps: 6, loop: true },
      move: { startFrame: 0, endFrame: 8, fps: 10, loop: true },
      attack: { startFrame: 3, endFrame: 8, fps: 12, loop: false }
    },
    behavior: "melee",
    assets: [],
    combat: { energyCost: 60, hp: 150, damage: 30, cooldownMs: 1800, range: 500, sizePercent: 100 },
    ...overrides
  };
}

test("plant creation state has explicit create, edit, save, success, failure, and retry transitions", () => {
  const create = createPlantCreationState();
  assert.equal(create.phase, "editing");
  assert.equal(plantCreationReducer(create, { type: "open-edit", assetId: "test-pepper" }).mode, "edit");
  const ready = plantCreationReducer(create, { type: "validation-passed" });
  assert.equal(ready.phase, "ready");
  const saving = plantCreationReducer(ready, { type: "save-started" });
  assert.equal(saving.phase, "saving");
  assert.equal(plantCreationReducer(saving, { type: "save-succeeded", assetId: "test-pepper" }).phase, "saved");
  assert.equal(plantCreationReducer(saving, { type: "save-failed", error: "disk failure" }).phase, "failed");
});

test("plant submission lock prevents duplicate saves and releases for retry", () => {
  const lock = { current: false };
  assert.equal(acquirePlantSubmission(lock), true);
  assert.equal(acquirePlantSubmission(lock), false);
  releasePlantSubmission(lock);
  assert.equal(acquirePlantSubmission(lock), true);
});

test("valid plant drafts pass required identity, asset, animation, and combat validation", () => {
  const result = validatePlantCreationDraft(validDraft());
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("missing required plant fields block save", () => {
  const result = validatePlantCreationDraft(validDraft({ id: "", name: "", file: null, spritePreviewStatus: "idle" }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => /ID|identifier|معر/.test(error)));
  assert.ok(result.errors.some((error) => /name|plant|النبتة/.test(error)));
  assert.ok(result.errors.some((error) => /sprite sheet|صورة/.test(error)));
});

test("duplicate IDs and invalid sprite or animation grids are rejected", () => {
  const duplicate = validatePlantCreationDraft(validDraft({ assets: [{ id: "test-pepper", type: "plant" }] }));
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.errors.some((error) => /already exists|unique/.test(error)));
  const invalidGrid = validatePlantCreationDraft(validDraft({ rows: 4, columns: 4, frameCount: 2 }));
  assert.equal(invalidGrid.valid, false);
  assert.ok(invalidGrid.errors.some((error) => /rows|columns|frame/.test(error)));
});

test("unavailable and failed image previews block saving", () => {
  const sprite = validatePlantCreationDraft(validDraft({ spritePreviewStatus: "error" }));
  assert.equal(sprite.valid, false);
  assert.ok(sprite.errors.some((error) => /could not be previewed|unavailable/.test(error)));
  const projectile = validatePlantCreationDraft(validDraft({
    behavior: "projectile",
    selectedProjectile: { id: "test-projectile", path: "/assets/projectiles/plants/test-projectile.png", frameCount: 1, rows: 1, columns: 1 },
    projectilePreviewStatus: "error",
    assets: [{ id: "test-projectile", type: "plantProjectile", status: "testing", path: "/assets/projectiles/plants/test-projectile.png" }]
  }));
  assert.equal(projectile.valid, false);
  assert.ok(projectile.errors.some((error) => /projectile preview|projectile/.test(error)));
});

test("projectile plants require a projectile and combat validation remains enforced", () => {
  const missing = validatePlantCreationDraft(validDraft({ behavior: "projectile", projectilePreviewStatus: "ready" }));
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.some((error) => /projectile/.test(error)));
  const invalidCombat = validatePlantCreationDraft(validDraft({ combat: { energyCost: 60, hp: 150, damage: 5001, cooldownMs: 1800, range: 500 } }));
  assert.equal(invalidCombat.valid, false);
  assert.ok(invalidCombat.errors.some((error) => /Combat|damage|between/.test(error)));
});

test("editing existing plants preserves the existing asset and projectile settings", () => {
  const existing = { id: "test-pepper", type: "plant", name: "Test Pepper", path: "/assets/plants/test-pepper.png", combat: { mode: "projectile", projectile: { id: "test-projectile", path: "/assets/projectiles/plants/test-projectile.png", frameCount: 1, rows: 1, columns: 1 } } };
  const result = validatePlantCreationDraft(validDraft({
    existingAsset: existing,
    existingProjectile: existing.combat.projectile,
    behavior: "projectile",
    projectilePreviewStatus: "ready",
    file: null,
    spritePreviewStatus: "ready"
  }));
  assert.equal(result.valid, true);
});
