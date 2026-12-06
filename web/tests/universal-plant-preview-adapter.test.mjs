import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { adaptUniversalPlantVisualForStandalone } from "../game/studio/universalPlantPreviewAdapter.mjs";

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const visualPath = "/api/studio/assets?preview=standalone&resource=visual-sheet";
const attackPath = "/api/studio/assets?preview=standalone&resource=attack-sheet";

function makePlant({ visualResource = "visual-sheet", animation = true } = {}) {
  const components = [
    { id:"visual", type:"VisualComponent", config:{ resourceId:visualResource, fit:"contain" } }
  ];
  if (animation) {
    components.push({
      id:"animation",
      type:"AnimationComponent",
      config:{
        spriteSheet:{ rows:2, columns:4, frameCount:8 },
        states:{
          idle:{ frameCount:4, startFrame:0, endFrame:3, fps:8, loop:false },
          attack:{ frameCount:8, startFrame:4, endFrame:7, fps:14, loop:true },
          death:{ resourceId:"attack-sheet", frameCount:4, startFrame:2, endFrame:3, fps:9, loop:false }
        }
      }
    });
  }
  return {
    id:"visual-test-plant",
    type:"plant",
    path:"/api/studio/assets?preview=standalone&resource=cover",
    universalPackage:{
      manifest:{
        assets:[{ id:"visual-test-plant", type:"plant", componentIds:components.map((component) => component.id) }],
        components,
        capabilities:[],
        resources:[{ id:"visual-sheet" },{ id:"attack-sheet" }]
      },
      resourcePaths:{ "visual-sheet":visualPath, "attack-sheet":attackPath }
    }
  };
}

test("standalone adapter maps a visual-only plant and preserves declared sheet and profile data", () => {
  const adapted = adaptUniversalPlantVisualForStandalone(makePlant());

  assert.equal(adapted.ok, true);
  assert.equal(adapted.asset.path, visualPath);
  assert.equal(adapted.asset.previewUrl, visualPath);
  assert.deepEqual(
    { rows:adapted.asset.rows, columns:adapted.asset.columns, frameCount:adapted.asset.frameCount },
    { rows:2, columns:4, frameCount:8 }
  );
  assert.deepEqual(adapted.asset.animationProfile, {
    idle:{ startFrame:0, endFrame:3, fps:8, loop:false },
    attack:{ startFrame:4, endFrame:7, fps:14, loop:true }
  });
  assert.equal(adapted.asset.universalVisualOnly, true);
  assert.deepEqual(adapted.asset.universalAnimationStateIds, ["idle","attack","death"]);
  assert.equal(adapted.asset.stateAnimations.death.path, attackPath);
  assert.equal(adapted.asset.stateAnimations.death.startFrame, 2);
  assert.equal(Object.hasOwn(adapted.asset, "combat"), false);
});

test("P003 3x4 sheet preserves absolute idle and attack frame ranges", () => {
  const plant = makePlant();
  const animation = plant.universalPackage.manifest.components[1].config;
  animation.spriteSheet = { rows:3, columns:4, frameCount:12 };
  animation.states = {
    idle:{ frameCount:12, startFrame:0, endFrame:3, fps:6, loop:true },
    attack:{ frameCount:12, startFrame:4, endFrame:11, fps:12, loop:false }
  };

  const adapted = adaptUniversalPlantVisualForStandalone(plant);

  assert.equal(adapted.ok, true);
  assert.deepEqual(adapted.asset.animationProfile, {
    idle:{ startFrame:0, endFrame:3, fps:6, loop:true },
    attack:{ startFrame:4, endFrame:11, fps:12, loop:false }
  });
  assert.equal(adapted.asset.frameCount, 12);
});

test("animation endFrame equal to the declared frameCount is rejected", () => {
  const plant = makePlant();
  plant.universalPackage.manifest.components[1].config.states.attack.endFrame = 8;
  const adapted = adaptUniversalPlantVisualForStandalone(plant);

  assert.equal(adapted.ok, false);
  assert.equal(adapted.diagnostic.code, "UNIVERSAL_ANIMATION_STATE_RANGE_INVALID");
});

test("static visual-only plants adapt without inventing combat or animation states", () => {
  const adapted = adaptUniversalPlantVisualForStandalone(makePlant({ animation:false }));

  assert.equal(adapted.ok, true);
  assert.equal(adapted.asset.path, visualPath);
  assert.equal(adapted.asset.frameCount, 1);
  assert.deepEqual(adapted.asset.universalAnimationStateIds, []);
  assert.deepEqual(adapted.asset.animationProfile, {});
  assert.equal(adapted.asset.universalVisualOnly, true);
});

test("standalone adapter maps a declared idle state to its separate temporary resource", () => {
  const plant = makePlant();
  plant.universalPackage.manifest.components[1].config.states.idle.resourceId = "attack-sheet";
  const adapted = adaptUniversalPlantVisualForStandalone(plant);

  assert.equal(adapted.ok, true);
  assert.equal(Object.hasOwn(adapted.asset.animationProfile, "idle"), false);
  assert.equal(adapted.asset.stateAnimations.idle.path, attackPath);
  assert.equal(adapted.asset.stateAnimations.idle.startFrame, 0);
  assert.equal(adapted.asset.stateAnimations.idle.endFrame, 3);
});

test("missing resources and invalid animation ranges return actionable diagnostics", () => {
  const missingResource = adaptUniversalPlantVisualForStandalone(makePlant({ visualResource:"missing" }));
  assert.equal(missingResource.ok, false);
  assert.equal(missingResource.diagnostic.code, "UNIVERSAL_VISUAL_RESOURCE_MISSING");

  const invalidRangePlant = makePlant();
  invalidRangePlant.universalPackage.manifest.components[1].config.states.attack.endFrame = 8;
  const invalidRange = adaptUniversalPlantVisualForStandalone(invalidRangePlant);
  assert.equal(invalidRange.ok, false);
  assert.equal(invalidRange.diagnostic.code, "UNIVERSAL_ANIMATION_STATE_RANGE_INVALID");

  const inconsistentCountPlant = makePlant();
  inconsistentCountPlant.universalPackage.manifest.components[1].config.states.attack.frameCount = 7;
  const inconsistentCount = adaptUniversalPlantVisualForStandalone(inconsistentCountPlant);
  assert.equal(inconsistentCount.ok, false);
  assert.equal(inconsistentCount.diagnostic.code, "UNIVERSAL_ANIMATION_STATE_RANGE_INVALID");
});

test("visual-only preview wiring stays test-only and startup/events are reported to the parent", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  const parent = await read("../app/studio/universal-package-import/page.jsx");
  const previewEntry = await read("../game/preview/standalonePreviewEntry.mjs");

  assert.match(battle, /adaptUniversalPlantVisualForStandalone\(rawEntry\)/);
  assert.match(battle, /testOnly &&\s*this\.isStudioPlaytest &&\s*this\.studioTestType === "plant"/);
  assert.match(battle, /!combat\?\.mode\) \{\s*if \(isRequestedTestPlant[\s\S]*?visualOnlyTestPlantMap\.set\(entry\.id, createStudioPlantEntry\(entry, true\)\);[\s\S]*?continue;\s*\}/);
  assert.match(battle, /this\.studioVisualOnlyPlants = \[\.\.\.visualOnlyTestPlantMap\.values\(\)\]/);
  assert.match(battle, /this\.studioPlantsByType = Object\.fromEntries\(this\.studioPlants\.map/);
  assert.match(battle, /createStudioTestPlant\(\)/);
  assert.match(battle, /this\.drawStudioCatalogPlant\(studioPlant/);
  assert.match(battle, /container\.add\(artwork\);\s*if \(sheet\)/);
  assert.match(battle, /this\.emitStudioTestSignal\("farm-studio-test-ready"\)/);
  assert.match(battle, /STUDIO_TEST_UNSUPPORTED_STATE/);
  assert.match(battle, /STUDIO_TEST_RESOURCE_LOAD_FAILED/);
  assert.match(battle, /STUDIO_TEST_ANIMATION_REGISTRATION_FAILED/);
  assert.match(battle, /STUDIO_TEST_ASSET_NOT_READY/);
  assert.match(battle, /if \(command === "spawn"\) return this\.createStudioTestPlant\(\);\s*const plant = this\.studioTestPlant/);
  assert.match(battle, /if \(this\.studioVisualOnlyTest\) this\.caveman\?\.setVisible\(false\)/);

  assert.match(parent, /data\.type === "farm-studio-test-ready"/);
  assert.match(parent, /data\.type === "farm-studio-test-error"/);
  assert.match(parent, /data\.type === "farm-studio-test-diagnostic"/);
  assert.match(parent, /STUDIO_TEST_START_TIMEOUT/);
  assert.match(parent, /disabled=\{standaloneStartup\?\.status !== "ready"/);
  assert.match(parent, /Observed BattleScene events/);
  assert.match(parent, /\["idle","attack","hit","death","spawn"\]/);
  assert.match(previewEntry, /BattleScene starting/);
  assert.match(previewEntry, /STANDALONE_PREVIEW_LOAD_FAILED/);
});
