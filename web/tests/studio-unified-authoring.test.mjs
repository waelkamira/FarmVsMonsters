import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { updateStudioAuthoringProfile, getMonsterAnimationAvailability } from "../game/studio/authoringProfiles.mjs";

const registry = JSON.parse(readFileSync(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
const assets = registry.assets;
const plant = assets.find((asset) => asset.type === "plant" && asset.status !== "archived");
const monster = assets.find((asset) => asset.type === "monster" && asset.status !== "archived");
const source = readFileSync(new URL("../app/fx-studio/TypeSpecificAuthoring.jsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../app/fx-studio/FxStudioWorkspace.jsx", import.meta.url), "utf8");
const assetApi = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const stateApi = readFileSync(new URL("../app/api/studio/character-states/route.js", import.meta.url), "utf8");
const animationEditor = readFileSync(new URL("../app/studio/CharacterAnimationStates.jsx", import.meta.url), "utf8");
const rigEditor = readFileSync(new URL("../app/fx-studio/rig/SkeletalRigStudio.jsx", import.meta.url), "utf8");
const behaviorEditor = readFileSync(new URL("../app/studio/single-image/MonsterBehaviorEditor.jsx", import.meta.url), "utf8");

test("the existing registry fixtures contain both supported character types", () => {
  assert.ok(plant, "plant fixture is required");
  assert.ok(monster, "monster fixture is required");
  assert.ok(workspace.includes('filter((asset) => ["plant", "monster"].includes(asset.type)'));
  assert.ok(workspace.includes("assetFilter"));
  assert.ok(workspace.includes("const registry = data.assets || []"));
  assert.ok(!workspace.includes("TypeSpecificAuthoring"), "type-specific profile editor is intentionally absent from FX Studio");
  assert.ok(!workspace.includes("registryAssets"), "the removed authoring panels no longer need a full registry copy");
});

test("plant profile edits own only combat or animation fields", () => {
  const combat = updateStudioAuthoringProfile(plant, "plantCombat", {
    behavior: "melee", hp: 140, cooldownMs: 1800, damage: 45, range: 180, energyCost: 60, sizePercent: 100
  }, assets);
  assert.deepEqual(Object.keys(combat), ["combat"]);
  const withCombat = { ...plant, ...combat };
  assert.equal(withCombat.combat.damage, 45);
  assert.deepEqual(withCombat.fxProfile, plant.fxProfile);
  assert.deepEqual(withCombat.animationProfile, plant.animationProfile);

  const animation = updateStudioAuthoringProfile(plant, "plantAnimation", {
    idle: { startFrame: 0, endFrame: 0, fps: 6 },
    move: { startFrame: 0, endFrame: 0, fps: 10 },
    attack: { startFrame: 0, endFrame: 0, fps: 12 }
  }, assets);
  assert.deepEqual(Object.keys(animation), ["animationProfile"]);
  assert.throws(() => updateStudioAuthoringProfile(plant, "plantAnimation", {
    move: { startFrame: 0, endFrame: 100, fps: 10 }
  }, assets), /between 0 and/);
});

test("invalid plant projectile references and profile type mutations are rejected", () => {
  assert.throws(() => updateStudioAuthoringProfile(plant, "plantCombat", {
    behavior: "projectile", projectile: { id: "missing-projectile", path: "/assets/missing.png" }
  }, assets), /registered plant projectile/);
  assert.throws(() => updateStudioAuthoringProfile(plant, "monsterProfile", {}, assets), /cannot be applied to a plant/);
  assert.throws(() => updateStudioAuthoringProfile(monster, "plantCombat", {}, assets), /cannot be applied to a monster/);
  assert.throws(() => updateStudioAuthoringProfile(monster, "monsterCombat", {
    mode: "projectile", projectile: { id: "missing-projectile", path: "/assets/missing.png" },
    hp: 100, damage: 20, cooldownMs: 1800, range: 300
  }, assets), /registered, active monster projectile/);
});

test("monster behavior and status edits preserve unrelated monster profiles", () => {
  const effects = updateStudioAuthoringProfile(monster, "monsterStatusEffects", monster.monsterStatusEffects || {}, assets);
  assert.deepEqual(Object.keys(effects), ["monsterStatusEffects"]);
  const withEffects = { ...monster, ...effects };
  assert.deepEqual(withEffects.monsterBehavior, monster.monsterBehavior);
  assert.deepEqual(withEffects.monsterProductionProfile, monster.monsterProductionProfile);
  assert.deepEqual(withEffects.fxProfile, monster.fxProfile);

  const behavior = updateStudioAuthoringProfile(monster, "monsterBehavior", {
    version: 2, attacks: [{ id: "primary", kind: "melee", enabled: true }], events: {}
  }, assets);
  assert.deepEqual(Object.keys(behavior).sort(), ["monsterBehavior", "monsterProductionProfile"]);
  const removedRig = updateStudioAuthoringProfile(monster, "skeletalRig", null, assets);
  const updatedMonster = { ...monster, ...removedRig };
  assert.deepEqual(updatedMonster.combat, monster.combat);
  assert.deepEqual(updatedMonster.monsterBehavior, monster.monsterBehavior);
  assert.deepEqual(updatedMonster.monsterStatusEffects, monster.monsterStatusEffects);
  assert.throws(() => updateStudioAuthoringProfile(monster, "monsterBehavior", {
    version: 2, attacks: [{ id: "primary", kind: "projectile", enabled: true, projectile: {
      assetId: "unregistered", path: "/assets/projectiles/monsters/unregistered.png",
      key: "studio-monster-projectile-unregistered"
    } }], events: {}
  }, assets), /unavailable registered asset/);
});

test("reviewed, pending, missing, and runtime-fallback cutout states remain distinct", () => {
  const states = getMonsterAnimationAvailability({
    cutoutRigProfile: { reviewedAnimations: ["walk"], needsReview: ["attack"] }
  });
  assert.deepEqual(states.find((state) => state.id === "walk"), { id: "walk", status: "available", fallback: null });
  assert.deepEqual(states.find((state) => state.id === "attack"), { id: "attack", status: "pending", fallback: "walk" });
  assert.deepEqual(states.find((state) => state.id === "spawn"), { id: "spawn", status: "missing", fallback: "walk" });
  assert.ok(source.includes("ليست حركة مؤلفة"));
});

test("the unified workspace uses existing animation, behavior, status, and safe profile endpoints", () => {
  for (const kind of ["plantCombat", "plantAnimation", "monsterCombat", "monsterProfile", "monsterBehavior", "monsterStatusEffects"]) {
    assert.ok(source.includes(`profileType="${kind}"`), `missing authoring panel: ${kind}`);
  }
  assert.ok(source.includes("<CharacterAnimationStates"));
  assert.ok(source.includes("<MonsterBehaviorEditor"));
  assert.ok(source.includes("<MonsterStatusEffectsEditor"));
  assert.ok(assetApi.includes('operation==="set-authoring-profile"'));
  assert.ok(assetApi.includes("STUDIO_REVISION_CONFLICT"));
  assert.ok(assetApi.includes("updateStudioAuthoringProfile"));
  assert.ok(stateApi.includes("expectedRevision"));
  assert.ok(animationEditor.includes("expectedRevision:asset.revision"));
  assert.ok(animationEditor.includes('file.name.replace(/\\.[^.]+$/'));
  assert.ok(animationEditor.includes("window.location.reload()"));
});

test("rig profile edits use a narrow revision-checked update and previews clean up", () => {
  assert.ok(rigEditor.includes('operation: "set-authoring-profile"'));
  assert.ok(rigEditor.includes('profileType: "skeletalRig"'));
  assert.match(rigEditor, /async function save\(\)[\s\S]*?method: "PATCH"/);
  assert.match(rigEditor, /async function removeRigFromAsset\(\)[\s\S]*?method: "PATCH"/);
  assert.ok(source.includes("active = false"));
  assert.ok(animationEditor.includes("window.clearInterval(timer)"));
  assert.ok(behaviorEditor.includes("previewAdapterRef.current?.dispose()"));
});
