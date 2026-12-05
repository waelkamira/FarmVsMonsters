import test from "node:test";
import assert from "node:assert/strict";
import { validatePlantPackage } from "../game/studio/plantPackageImporter.mjs";

const previewBytes = new Uint8Array(32);
const base = {
  manifest: { packageVersion: 1, schemaVersion: 1, assetType: "plant", assetId: "sunflower", files: { preview: "preview.png", definition: "plant-def.json" } },
  definition: { assetType: "plant", id: "sunflower", name: "Sunflower", rows: 3, columns: 3, frameCount: 9, combat: { behavior: "energy" } },
  previewBytes
};

test("valid plant package creates a draft-ready plant record", () => {
  const result = validatePlantPackage(base);
  assert.equal(result.id, "sunflower");
  assert.equal(result.type, "plant");
  assert.equal(result.frameCount, 9);
  assert.equal(result.combat.mode, "energy");
  assert.equal(result.animationProfile.move.endFrame, 8);
});

test("plant package validates Phaser compatibility when the manifest declares an engine", () => {
  for (const engineVersion of ["3.90.0", "3.90.12", "3.91.0"]) {
    assert.doesNotThrow(() => validatePlantPackage({
      ...base, manifest: { ...base.manifest, engine: "phaser", engineVersion }
    }));
  }
  for (const engineVersion of ["3.89.9", "4.0.0", "invalid", undefined]) {
    assert.throws(() => validatePlantPackage({
      ...base, manifest: { ...base.manifest, engine: "phaser", engineVersion }
    }), /إصدار محرك حزمة النبات غير متوافق/);
  }
  assert.throws(() => validatePlantPackage({
    ...base, manifest: { ...base.manifest, engineVersion: "3.90.0" }
  }), /إصدار محرك حزمة النبات غير متوافق/);
  assert.throws(() => validatePlantPackage({
    ...base, manifest: { ...base.manifest, engine: "other", engineVersion: "3.90.0" }
  }), /إصدار محرك حزمة النبات غير متوافق/);
});

test("legacy plant manifests without engine metadata remain backward compatible", () => {
  assert.doesNotThrow(() => validatePlantPackage(base));
});

test("plant package rejects monster package metadata", () => {
  assert.throws(() => validatePlantPackage({ ...base, manifest: { ...base.manifest, assetType: "monster" } }), /غير مدعوم/);
});

test("plant package rejects mismatched IDs and invalid sprite grids", () => {
  assert.throws(() => validatePlantPackage({ ...base, definition: { ...base.definition, id: "other" } }), /لا يطابق/);
  assert.throws(() => validatePlantPackage({ ...base, definition: { ...base.definition, frameCount: 10 } }), /شبكة إطارات/);
});

test("projectile plants must reference an existing plant projectile", () => {
  const definition = { ...base.definition, combat: { behavior: "projectile", projectileAssetId: "seed-shot" } };
  assert.throws(() => validatePlantPackage({ ...base, definition }), /قذيفة غير موجودة/);
  const result = validatePlantPackage({ ...base, definition }, [{ id: "seed-shot", type: "plantProjectile", status: "draft", path: "/assets/projectiles/plants/seed.png", filename: "seed.png", frameCount: 1, rows: 1, columns: 1 }]);
  assert.equal(result.combat.mode, "projectile");
  assert.equal(result.combat.projectile.id, "seed-shot");
});
