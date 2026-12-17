import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parseAtlasImport } from "../game/studio/atlasImporter.mjs";
import {
  createStudioAtlasAnimationDefinition,
  getStudioAtlasFrameAnchor,
  getStudioAtlasVisibleFrameSize,
  registerStudioTrimmedAtlasFrames,
  resolveStudioAtlasAnimationName
} from "../game/studio/atlasRuntime.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";
import { cloneStudioAsset, createStudioAssetRevision, restoreStudioAssetRevision } from "../game/studio/assetVersions.mjs";
import { assetOwnedPaths, getAssetReleasePaths } from "../game/studio/assetDeletion.mjs";
import { buildAssetDependencyReport } from "../game/studio/assetDependencies.mjs";

const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const atlasImportPage = readFileSync(new URL("../app/studio/atlas-import/page.jsx", import.meta.url), "utf8");
const atlasImportPanel = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");
const atlasFolderImport = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const require = createRequire(import.meta.url);

function atlasAsset() {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 40, height: 20 },
    metadata: {
      frames: {
        stand: { frame: { x: 0, y: 0, w: 12, h: 16 } },
        strike: { frame: { x: 12, y: 0, w: 20, h: 20 } },
        recovery: { frame: { x: 32, y: 0, w: 8, h: 12 } }
      },
      animations: {
        attack: { frames: ["stand", "recovery", "stand"], fps: 12, loop: false, frameDurationsMs: [80, 190, 60] }
      },
      meta: { app: "Phaser", image: "hero.png", size: { w: 40, h: 20 } }
    }
  });
  return {
    id: "atlas-hero", type: "plant", name: "Atlas Hero",
    path: "/assets/plants/atlas-hero.png", atlasMetadataPath: "/assets/plants/atlas/atlas-hero.json",
    atlasAnimationMetadataPath: "/assets/plants/atlas/atlas-hero-animations.json",
    atlasFormat: parsed.format, atlasFrames: parsed.frames, atlasAnimations: parsed.animations,
    rows: 1, columns: parsed.frames.length, frameCount: parsed.frames.length, spriteSheet: true,
    atlasWarnings: ["Preserved source metadata warning."],
    animationProfile: { idle: { startFrame: 0, endFrame: 0, fps: 6, loop: true } },
    combat: { mode: "melee" }, status: "draft"
  };
}

test("saved Atlas drafts reopen with source paths, revision metadata, and exact BattleScene animation frames", () => {
  const asset = atlasAsset();
  const edited = createStudioAssetRevision(asset, {
    ...asset,
    fxProfile: { version: 1, profile: { move: { speed: 5 } } }
  });
  const restored = restoreStudioAssetRevision(edited, 1, "2026-12-07T00:00:00.000Z");
  const catalog = createStudioCatalogRecord(restored);
  const attack = createStudioAtlasAnimationDefinition(catalog, "studio-plant-testing-atlas-hero", "attack", "studio-atlas-hero");
  assert.equal(restored.atlasMetadataPath, asset.atlasMetadataPath);
  assert.deepEqual(restored.atlasWarnings, asset.atlasWarnings);
  assert.deepEqual(catalog.atlasWarnings, asset.atlasWarnings);
  assert.deepEqual(restored.atlasAnimations.attack.frames.map((frame) => frame.frame), ["stand", "recovery", "stand"]);
  assert.deepEqual(attack.frames.map(({ frame, duration }) => [frame, duration]), [["stand", 80], ["recovery", 190], ["stand", 60]]);
  assert.equal(attack.repeat, 0);
  assert.equal(attack.frameRate, 12);
  assert.equal(catalog.frameCount, asset.frameCount);
  assert.equal(resolveStudioAtlasAnimationName(catalog, "move"), null);
});

test("BattleScene registers atlas textures and feeds explicit authored frames to Phaser animations", () => {
  assert.match(battleScene, /this\.load\.atlas\(textureKey, sourcePath, metadataPath\)/);
  assert.match(battleScene, /getStudioAtlasAnimationDefinitions\(asset, asset\.textureKey, keyPrefix\)/);
  assert.match(battleScene, /this\.anims\.create\(definition\)/);
  assert.match(battleScene, /registerStudioTrimmedAtlasFrames\(texture, asset\.atlasFrames\)/);
  assert.match(battleScene, /monster\.runtimeReady = registerStudioAtlasAnimations\(monster, "monster"\)/);
  assert.match(battleScene, /for \(const monster of this\.studioMonsters\) \{[\s\S]*?\n    \}\s*this\.stageMonsterEntries = this\.stageMonsterEntries\.filter/);
  assert.match(battleScene, /resolveStudioAtlasAnimationName\(monster\.studioMonster, action\)/);
  assert.match(atlasImportPage, /<AtlasImportPanel/);
  assert.match(atlasImportPanel, /import AtlasAnimationPreview from "\.\/AtlasImportAnimationPreview\.jsx"/);
});

test("published Atlas characters keep logical frame metadata and render their individual frames", () => {
  const asset = { ...atlasAsset(), spriteSheet: false };
  const catalog = createStudioCatalogRecord(asset);
  assert.equal(catalog.frameCount, asset.frameCount);
  assert.equal(catalog.spriteSheet, false);
  assert.deepEqual(catalog.atlasFrames, asset.atlasFrames);
  assert.equal(catalog.atlasFormat, asset.atlasFormat);
  assert.match(battleScene, /hasAtlasFrames = Boolean\(Array\.isArray\(studioPlant\.atlasFrames\)/);
  assert.match(battleScene, /hasMonsterAtlasFrames = Boolean\(Array\.isArray\(studioMonster\.atlasFrames\)/);
  assert.match(battleScene, /usesMonsterFrame\s*\? this\.add\.sprite\(0, 0, customMonsterTexture, customMonsterIdleFrame\)/);
  assert.match(battleScene, /getFrame\(textureKey, sheet \? getStudioAtlasFrameName\(studioPlant\)/);
  assert.match(battleScene, /getFrame\(customMonsterTexture, usesMonsterFrame \? customMonsterIdleFrame/);
});

test("Atlas character sizing uses the reference animation's trimmed visible envelope", () => {
  const asset = {
    atlasFrames: [
      { name: "walk-0", index: 0, width: 204, height: 418, spriteSourceSize: { w: 204, h: 418 } },
      { name: "walk-1", index: 1, width: 214, height: 460, spriteSourceSize: { w: 214, h: 460 } },
      { name: "attack-0", index: 2, width: 748, height: 460, spriteSourceSize: { w: 748, h: 460 } }
    ],
    atlasAnimations: {
      walk: { frames: ["walk-0", "walk-1"] },
      attack: { frames: ["attack-0"] }
    }
  };
  assert.deepEqual(getStudioAtlasVisibleFrameSize(asset, "move"), { width: 214, height: 460 });
  assert.deepEqual(getStudioAtlasVisibleFrameSize(asset, "idle"), { width: 214, height: 460 });
  assert.equal(getStudioAtlasVisibleFrameSize({ atlasFrames: [] }), null);
  assert.match(battleScene, /getStudioAtlasVisibleFrameSize\(studioPlant, "idle"\)/);
  assert.match(battleScene, /getStudioAtlasVisibleFrameSize\(studioMonster, "move"\)/);
});

test("runtime rejects rotated Atlas frames instead of registering incorrectly oriented artwork", () => {
  const texture = { add() { throw new Error("A rotated frame must be rejected before texture.add."); } };
  assert.throws(
    () => registerStudioTrimmedAtlasFrames(texture, [{
      name: "rotated_plant", x: 0, y: 0, width: 18, height: 12, rotated: true
    }]),
    /Phaser 3\.90 does not support rotated texture frames/
  );
});

test("TexturePacker trim metadata is normalized into Phaser logical frame geometry", () => {
  const calls = [];
  const texture = {
    add(name, sourceIndex, x, y, width, height) {
      calls.push({ type: "cut", name, sourceIndex, x, y, width, height });
      return { setTrim(...trim) { calls.push({ type: "trim", trim }); } };
    }
  };
  const frames = [{
    name: "plant_idle", index: 0, x: 16, y: 8, width: 12, height: 20,
    trimmed: true, rotated: false,
    sourceSize: { w: 32, h: 32 },
    spriteSourceSize: { x: 8, y: 4, w: 12, h: 20 }
  }];

  assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
  assert.deepEqual(calls, [
    { type: "cut", name: "plant_idle", sourceIndex: 0, x: 16, y: 8, width: 12, height: 20 },
    { type: "trim", trim: [32, 32, 8, 4, 12, 20] }
  ]);
});

test("Atlas frame registration replaces an existing frame when crop dimensions change", () => {
  const calls = [];
  const existing = {
    cutX: 16, cutY: 8, cutWidth: 12, cutHeight: 20,
    data: {
      sourceSize: { w: 32, h: 32 },
      spriteSourceSize: { x: 8, y: 4, w: 10, h: 20 }
    }
  };
  const texture = {
    has(name) { return name === "plant_idle"; },
    get() { return existing; },
    remove(name) { calls.push({ type: "remove", name }); return true; },
    add(name, sourceIndex, x, y, width, height) {
      calls.push({ type: "add", name, sourceIndex, x, y, width, height });
      return { setTrim(...trim) { calls.push({ type: "trim", trim }); } };
    }
  };
  const frames = [{
    name: "plant_idle", index: 0, x: 16, y: 8, width: 12, height: 20,
    trimmed: true, rotated: false,
    sourceSize: { w: 32, h: 32 },
    spriteSourceSize: { x: 8, y: 4, w: 12, h: 20 }
  }];

  assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
  assert.deepEqual(calls, [
    { type: "remove", name: "plant_idle" },
    { type: "add", name: "plant_idle", sourceIndex: 0, x: 16, y: 8, width: 12, height: 20 },
    { type: "trim", trim: [32, 32, 8, 4, 12, 20] }
  ]);
});

test("trimmed Atlas plant frames anchor their visible crop at the planting point", () => {
  const asset = {
    atlasFrames: [{
      name: "0", width: 204, height: 418,
      offsetX: 54, offsetY: 42, logicalWidth: 792, logicalHeight: 466,
      sourceSize: { w: 792, h: 466 },
      spriteSourceSize: { x: 54, y: 42, w: 204, h: 418 },
      trimmed: true
    }]
  };
  const anchor = getStudioAtlasFrameAnchor(asset, "0");
  assert.equal(anchor.x, 156 / 792);
  assert.equal(anchor.y, 460 / 466);
  assert.deepEqual(getStudioAtlasFrameAnchor({ atlasFrames: [{ name: "1", width: 100, height: 80 }] }, "1"), { x: 0.5, y: 1 });
  assert.match(battleScene, /applyStudioPlantAtlasFrameAnchor\(artwork, studioPlant\)/);
  assert.match(battleScene, /artwork\.on\("animationupdate", applyFrameAnchor\)/);
  assert.match(battleScene, /this\.add\.sprite\(0, 2, textureKey, idleFrame\)\.setOrigin\(0\.5, 1\)\.setScale\(uniformScale\)/);
  assert.doesNotMatch(battleScene, /this\.add\.sprite\(0, 2, textureKey, idleFrame\)[^\n]*\.setDisplaySize\(width, displayHeight\)/);
});

test("Atlas import API validates reviewed animation drafts and uses them for cue timing", () => {
  assert.match(api, /atlasAnimationDraft/);
  assert.match(api, /atlasAnimations:draft/);
  assert.match(api, /resolvedAtlasEdits\.atlasAnimations\?\.\[audioStates\[index\]\]/);
  assert.match(api, /atlasAnimations:\s*resolvedAtlasEdits\.atlasAnimations/);
  assert.match(api, /atlasAnimations:\{\.\.\.\(priorEdits\.atlasAnimations\|\|\{\}\),userEdited:true/);
  assert.match(atlasImportPanel, /animationDraftEdited: editedAnimations !== null/);
});

test("both original Atlas source files participate in dependencies, revisions, and deletion plans", () => {
  const asset = atlasAsset();
  const paths = assetOwnedPaths(asset);
  assert.ok(paths.includes(asset.path));
  assert.ok(paths.includes(asset.atlasMetadataPath));
  assert.ok(paths.includes(asset.atlasAnimationMetadataPath));
  assert.deepEqual(buildAssetDependencyReport([asset], asset.id).sharedFiles, []);
  const releasePaths = getAssetReleasePaths([asset], asset);
  assert.ok(releasePaths.includes(asset.atlasMetadataPath));
  assert.ok(releasePaths.includes(asset.atlasAnimationMetadataPath));
  const edited = createStudioAssetRevision(asset, { ...asset, updatedAt: "2026-12-07T00:00:00.000Z" });
  assert.equal(edited.versions[0].atlasMetadataPath, asset.atlasMetadataPath);
  assert.equal(edited.versions[0].atlasAnimationMetadataPath, asset.atlasAnimationMetadataPath);
});

test("Studio assigns Atlas identities server-side and exposes only type and display name", () => {
  assert.match(api, /createStudioCharacterIdentity\(type/);
  assert.match(api, /readAtlasIdentityCatalogRecords/);
  assert.match(api, /saveAtlasImport\(form,old,registrySha,identity\.id,type,null\)/);
  assert.match(api, /deletedAssetIds:Array\.isArray/);
  assert.match(api, /withFileRollback\(transactionPaths/);
  assert.match(atlasImportPanel, /import AtlasFolderImport from "\.\/AtlasFolderImport\.jsx"/);
  assert.doesNotMatch(atlasImportPanel, /المعرّف البرمجي/);
  assert.match(atlasFolderImport, /اسم الشخصية/);
  assert.doesNotMatch(atlasFolderImport, /المعرّف البرمجي/);
});

test("Atlas combat configuration survives drafts, revision restore, cloning, and catalog publication", () => {
  const config = {
    facing: "left", walkSpeed: 40, range: 190, damage: 25, hitFrame: 2,
    cooldownMs: 2400, hurtImmunityMs: 500, fps: 12, attackSequenceLength: 4, unsupportedFields: []
  };
  const asset = { ...atlasAsset(), type: "monster", atlasCombat: config };
  const edited = createStudioAssetRevision(asset, { ...asset, name: "Edited Atlas" });
  const restored = restoreStudioAssetRevision(edited, 1, "2026-12-07T00:00:00.000Z");
  const cloned = cloneStudioAsset(asset, "atlas-hero-copy", "Atlas Hero Copy");
  const catalog = createStudioCatalogRecord(restored);
  assert.deepEqual(edited.versions[0].atlasCombat, config);
  assert.deepEqual(restored.atlasCombat, config);
  assert.deepEqual(cloned.atlasCombat, config);
  assert.deepEqual(catalog.atlasCombat, config);
  assert.match(api, /atlasCombat:resolvedAtlasEdits\.atlasCombat\|\|undefined/);
});

test("BattleScene routes Atlas monsters through the unified engine and retains the test-arena combat debug message", () => {
  assert.match(battleScene, /createDefaultUnifiedMonsterCombatProfile\(studioMonster/);
  assert.match(battleScene, /advanceUnifiedCombat\(state/);
  assert.match(battleScene, /targetIsAlive: \(candidate\) => combatTargets\.includes\(candidate\)/);
  assert.match(battleScene, /updateUnifiedCombatMonster\(monster, delta, statusModifiers\)/);
  assert.doesNotMatch(battleScene, /updateAtlasCombatMonster\(/);
  assert.match(battleScene, /farm-monster-combat-debug/);
});

test("custom trimmed Atlas Phaser frames use source rectangles and logical trim offsets", () => {
  const parsed = parseAtlasImport({
    imageDimensions: { width: 24, height: 12 },
    metadata: {
      fps: 12, frame_width: 12, frame_height: 10, atlas_width: 24, atlas_height: 12,
      frames: [{ x: 2, y: 1, w: 6, h: 8, ox: 3, oy: 1 }],
      states: { victory: { count: 2, sequence: [0, 0] } }
    }
  });
  const calls = [];
  const texture = {
    add(name, sourceIndex, x, y, width, height) {
      calls.push({ type: "cut", name, sourceIndex, x, y, width, height });
      return {
        setTrim(...trim) { calls.push({ type: "trim", trim }); }
      };
    }
  };
  assert.equal(registerStudioTrimmedAtlasFrames(texture, parsed.frames), true);
  assert.deepEqual(calls, [
    { type: "cut", name: "0", sourceIndex: 0, x: 2, y: 1, width: 6, height: 8 },
    { type: "trim", trim: [12, 10, 3, 1, 6, 8] }
  ]);
  const animation = createStudioAtlasAnimationDefinition(
    { atlasAnimations: parsed.animations, atlasFrameConfig: parsed.frameConfig },
    "texture", "victory", "studio-trimmed"
  );
  assert.deepEqual(animation.frames.map((frame) => frame.frame), ["0", "0"]);
  assert.equal(animation.frameRate, 12);
  assert.equal(animation.repeat, 0);
});

test("custom trimmed Atlas registration reuses matching frames and repairs stale frame-name collisions", () => {
  const entries = new Map();
  let additions = 0;
  const texture = {
    has(name) { return entries.has(String(name)); },
    get(name) { return entries.get(String(name)); },
    remove(name) { return entries.delete(String(name)); },
    add(name, sourceIndex, x, y, width, height) {
      additions += 1;
      if (this.has(name)) return null;
      const frame = {
        cutX: x, cutY: y, cutWidth: width, cutHeight: height,
        setTrim(actualWidth, actualHeight, destX, destY, destWidth, destHeight) {
          this.data = {
            sourceSize: { w: actualWidth, h: actualHeight },
            spriteSourceSize: { x: destX, y: destY, w: destWidth, h: destHeight }
          };
        }
      };
      entries.set(String(name), frame);
      return frame;
    }
  };
  const frames = [{
    name: "0", index: 0, x: 2, y: 1, width: 6, height: 8,
    logicalWidth: 12, logicalHeight: 10, offsetX: 3, offsetY: 1
  }];

  assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
  assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
  assert.equal(additions, 1);
  entries.get("0").data.spriteSourceSize.w = 5;
  assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
  assert.equal(additions, 2);
  assert.equal(entries.get("0").data.spriteSourceSize.w, 6);
  entries.get("0").cutX = 999;
  assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
  assert.equal(additions, 3);
  assert.equal(entries.get("0").cutX, 2);
});

test("custom trimmed Atlas registration works with Phaser Texture and replaces a stale frame zero", () => {
  const previousCanvas = globalThis.HTMLCanvasElement;
  const previousWindow = globalThis.window;
  globalThis.HTMLCanvasElement = class HTMLCanvasElement {};
  globalThis.window = { hasOwnProperty: () => false };
  try {
    const PhaserTexture = require("phaser/src/textures/Texture");
    const parseImage = require("phaser/src/textures/parsers/Image");
    const texture = new PhaserTexture(
      { game: { renderer: null, config: { antialias: true } } },
      "trimmed-atlas-test",
      { width: 24, height: 12 }
    );
    parseImage(texture, 0);
    texture.add("0", 0, 0, 0, 5, 5);
    const frames = [{
      name: "0", index: 0, x: 2, y: 1, width: 6, height: 8,
      logicalWidth: 12, logicalHeight: 10, offsetX: 3, offsetY: 1
    }];

    assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
    assert.equal(registerStudioTrimmedAtlasFrames(texture, frames), true);
    const frame = texture.get("0");
    assert.deepEqual([frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight], [2, 1, 6, 8]);
    assert.deepEqual([frame.realWidth, frame.realHeight], [12, 10]);
    assert.deepEqual([frame.data.spriteSourceSize.x, frame.data.spriteSourceSize.y], [3, 1]);
  } finally {
    if (previousCanvas === undefined) delete globalThis.HTMLCanvasElement;
    else globalThis.HTMLCanvasElement = previousCanvas;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
