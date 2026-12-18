import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseAtlasImport, validateAtlasStudioData, getAtlasReimportConflicts, resolveAtlasReimportEdits } from "../game/studio/atlasImporter.mjs";
import { createStudioAssetRevision, restoreStudioAssetRevision } from "../game/studio/assetVersions.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";
import { createMonsterProductionConfig, computeMonsterConfigHash } from "../game/studio/monsterLifecycle.mjs";
import { createStudioMonsterProfile } from "../game/studio/monsterProfiles.mjs";

const route = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");

function atlas({ withCombat = true, attack = [1, 2, 1] } = {}) {
  const metadata = {
    file: "hero.webp",
    fps: 12,
    frame_width: 12,
    frame_height: 10,
    atlas_width: 24,
    atlas_height: 12,
    frames: [
      { x: 0, y: 0, w: 6, h: 8, ox: 2, oy: 1 },
      { x: 6, y: 0, w: 8, h: 9, ox: 1, oy: 0 },
      { x: 14, y: 0, w: 8, h: 9, ox: 1, oy: 0 }
    ],
    states: {
      walk: { count: 2, sequence: [0, 1] },
      attack: { count: attack.length, sequence: attack }
    }
  };
  if (withCombat) {
    metadata.combat = {
      facing: "right", walkSpeed: 40, range: 190, damage: 25, hitFrame: 1
    };
  }
  return parseAtlasImport({ imageDimensions: { width: 24, height: 12 }, metadata });
}

function savedMonster(parsed) {
  return {
    id: "atlas-hero",
    type: "monster",
    path: "/assets/monsters/atlas-hero.webp",
    atlasFormat: parsed.format,
    atlasFrames: parsed.frames,
    atlasFrameConfig: parsed.frameConfig,
    atlasAnimations: parsed.animations,
    atlasCombat: parsed.atlasCombat,
    status: "draft",
    revision: 1,
    versions: []
  };
}

test("validated Atlas edits persist through a registry round trip and publish for Runtime", () => {
  const parsed = atlas();
  const editedAnimations = {
    ...parsed.animations,
    attack: {
      ...parsed.animations.attack,
      frames: [{ frame: "1" }, { frame: "1" }, { frame: "2" }, { frame: "1" }],
      frameDurationsMs: [80, 80, 120, 60]
    }
  };
  const edits = validateAtlasStudioData({
    atlasFrames: parsed.frames,
    atlasAnimations: editedAnimations,
    atlasFrameConfig: parsed.frameConfig,
    atlasCombat: { ...parsed.atlasCombat, walkSpeed: 72, hitFrame: 2 }
  });
  const asset = savedMonster(parsed);
  const updated = createStudioAssetRevision(asset, {
    ...asset,
    ...edits,
    atlasUserEdits: {
      atlasCombat: { userEdited: true, updatedAt: "2026-12-08T10:00:00.000Z" }
    },
    updatedAt: "2026-12-08T10:00:00.000Z"
  });
  const reopened = JSON.parse(JSON.stringify(updated));
  const runtimeRecord = createStudioCatalogRecord(reopened);
  assert.equal(reopened.atlasCombat.walkSpeed, 72);
  assert.equal(reopened.atlasCombat.hitFrame, 0);
  assert.equal(runtimeRecord.atlasCombat.walkSpeed, 72);
  assert.deepEqual(reopened.atlasAnimations, edits.atlasAnimations);
  assert.deepEqual(reopened.atlasAnimations.attack.frames.map((reference) => reference.frame), ["1", "1", "2", "1"]);
});

test("partial Atlas combat metadata receives a positive editable walk speed default", () => {
  const parsed = atlas();
  const partialCombat = { ...parsed.atlasCombat };
  delete partialCombat.walkSpeed;
  const normalized = validateAtlasStudioData({
    atlasFrames: parsed.frames,
    atlasAnimations: parsed.animations,
    atlasFrameConfig: parsed.frameConfig,
    atlasCombat: partialCombat
  });
  assert.equal(normalized.atlasCombat.walkSpeed, 72);
});

test("invalid saved Atlas edits reject without mutating the existing record", () => {
  const parsed = atlas();
  const before = JSON.parse(JSON.stringify(savedMonster(parsed)));
  const invalidAnimations = JSON.parse(JSON.stringify(parsed.animations));
  invalidAnimations.attack.frames[1] = { frame: "missing-frame" };
  assert.throws(() => validateAtlasStudioData({
    atlasFrames: parsed.frames,
    atlasAnimations: invalidAnimations,
    atlasFrameConfig: parsed.frameConfig,
    atlasCombat: parsed.atlasCombat
  }), (error) => error.code === "INVALID_ANIMATION_SEQUENCE" && /missing-frame/.test(error.message));
  assert.deepEqual(savedMonster(parsed), before);
});

test("manual Atlas edits create a revision and restore with their ownership marker", () => {
  const parsed = atlas();
  const asset = savedMonster(parsed);
  const edited = createStudioAssetRevision(asset, {
    ...asset,
    atlasCombat: { ...asset.atlasCombat, damage: 44 },
    atlasUserEdits: { atlasCombat: { userEdited: true, updatedAt: "2026-12-08T10:00:00.000Z" } },
    updatedAt: "2026-12-08T10:00:00.000Z"
  });
  assert.equal(edited.revision, 2);
  const restored = restoreStudioAssetRevision(edited, 1, "2026-12-08T11:00:00.000Z");
  assert.deepEqual(restored.atlasCombat, asset.atlasCombat);
  assert.equal(restored.atlasUserEdits, undefined);
});

test("Atlas scale and direction persist across reopen and restore without changing independent animation sequences or automatic impact timing", () => {
  const parsed = atlas();
  const original = {
    ...savedMonster(parsed),
    monsterProfile: createStudioMonsterProfile(),
    flipX: false
  };
  const edited = createStudioAssetRevision(original, {
    ...original,
    monsterProfile: createStudioMonsterProfile({
      ...original.monsterProfile,
      widthScale: 1.5,
      heightScale: 1.5
    }),
    flipX: true
  });
  const reopened = JSON.parse(JSON.stringify(edited));

  assert.equal(reopened.monsterProfile.widthScale, 1.5);
  assert.equal(reopened.monsterProfile.heightScale, 1.5);
  assert.equal(reopened.flipX, true);
  assert.deepEqual(reopened.atlasAnimations, original.atlasAnimations);
  assert.equal(reopened.atlasCombat.hitFrame, original.atlasCombat.hitFrame);

  const restored = restoreStudioAssetRevision(reopened, 1);
  assert.equal(restored.monsterProfile.widthScale, 1);
  assert.equal(restored.flipX, false);
  assert.deepEqual(restored.atlasAnimations, original.atlasAnimations);
  assert.equal(restored.atlasCombat.hitFrame, original.atlasCombat.hitFrame);
});

test("re-import asks before replacing manually edited animation or combat data", () => {
  const original = atlas();
  const replacement = atlas({ attack: [2, 1, 0] });
  const existing = {
    ...savedMonster(original),
    atlasCombat: { ...original.atlasCombat, damage: 44 },
    atlasAnimations: {
      ...original.animations,
      attack: { ...original.animations.attack, frames: [{ frame: "2" }, { frame: "1" }] }
    },
    atlasUserEdits: {
      atlasAnimations: { userEdited: true, updatedAt: "2026-12-08T10:00:00.000Z" },
      atlasCombat: { userEdited: true, updatedAt: "2026-12-08T10:00:00.000Z" }
    }
  };
  assert.deepEqual(getAtlasReimportConflicts(existing, replacement).map((item) => item.field), ["atlasAnimations", "atlasCombat"]);
  assert.throws(
    () => resolveAtlasReimportEdits(existing, replacement),
    (error) => error.code === "ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED"
  );
  const keep = resolveAtlasReimportEdits(existing, replacement, "keep");
  assert.deepEqual(keep.atlasAnimations, existing.atlasAnimations);
  assert.equal(keep.atlasCombat.damage, 44);
  const apply = resolveAtlasReimportEdits(existing, replacement, "apply");
  assert.deepEqual(apply.atlasAnimations, replacement.animations);
  assert.equal(apply.atlasCombat.damage, replacement.atlasCombat.damage);
  assert.equal(apply.atlasUserEdits, undefined);
});

test("re-import without a combat block keeps automatically derived first-frame impact", () => {
  const original = atlas();
  const withoutCombat = atlas({ withCombat: false, attack: [0] });
  const existing = savedMonster(original);
  assert.deepEqual(getAtlasReimportConflicts(existing, withoutCombat), [
    { field: "atlasCombat", reason: "new-json-omits-existing-combat" }
  ]);
  const keep = resolveAtlasReimportEdits(existing, withoutCombat, "keep");
  assert.equal(keep.atlasCombat.hitFrame, 0);
  const apply = resolveAtlasReimportEdits(existing, withoutCombat, "apply");
  assert.equal(apply.atlasCombat, null);
});

test("Atlas impact position is always the first frame of the selected attack sequence", () => {
  const parsed = atlas();
  for (const hitFrame of [0, 1, 3, 4]) {
    const edits = validateAtlasStudioData({
      atlasFrames: parsed.frames,
      atlasAnimations: parsed.animations,
      atlasFrameConfig: parsed.frameConfig,
      atlasCombat: { ...parsed.atlasCombat, hitFrame }
    });
    assert.equal(edits.atlasCombat.hitFrame, 0);
  }
});

test("invalid Atlas FPS is rejected even when no animation currently uses it", () => {
  const parsed = atlas();
  assert.throws(
    () => validateAtlasStudioData({
      atlasFrames: parsed.frames,
      atlasAnimations: {},
      atlasFrameConfig: { fps: 0 }
    }),
    (error) => error.code === "INVALID_ANIMATION_SEQUENCE" && /Atlas FPS/.test(error.message)
  );
});

test("Atlas combat settings participate in monster test/release configuration hashes", () => {
  const parsed = atlas();
  const first = { ...savedMonster(parsed), atlasCombat: { ...parsed.atlasCombat, damage: 25 } };
  const second = { ...first, atlasCombat: { ...parsed.atlasCombat, damage: 31 } };
  assert.notEqual(
    computeMonsterConfigHash(createMonsterProductionConfig(first)),
    computeMonsterConfigHash(createMonsterProductionConfig(second))
  );
  assert.doesNotMatch(JSON.stringify(createMonsterProductionConfig({ type: "monster", path: "/legacy.webp" })), /atlasCombat/);
});

test("asset PATCH validates, versions, and atomically saves Atlas edits; re-import exposes explicit resolution choices", () => {
  assert.match(route, /operation==="set-atlas-data"/);
  assert.match(route, /validateAtlasStudioData\(/);
  assert.match(route, /createStudioAssetRevision\(asset,record\)/);
  assert.match(route, /Number\(body\.expectedRevision\)!==Number\(asset\.revision\|\|1\)/);
  assert.match(route, /studioRegistryWriteSnapshot\(\)/);
  assert.match(route, /snapshot\.save\(registry\)/);
  assert.match(route, /githubPut\(REGISTRY_PATH/);
  assert.match(route, /withStudioRegistryWriteLock\(\(\)=>setAtlasStudioData\(id,body\)\)/);
  assert.match(route, /if\(getStudioStorageDriver\(\)==="local"\)return withLocalRegistryLock\(operation\)/);
  assert.match(route, /ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED/);
  assert.match(route, /ATLAS_REIMPORT_CONFIRMATION_REQUIRED/);
  assert.match(route, /atlasEditResolution/);
  assert.match(route, /resolveAtlasReimportEdits\(existing,parsed,atlasEditResolution\)/);
});

test("Atlas animation editor saves independent card data through the revision-checked PATCH operation", () => {
  const editor = readFileSync(new URL("../app/fx-studio/AtlasAnimationPreview.jsx", import.meta.url), "utf8");
  assert.match(editor, /operation:\s*"set-atlas-data"/);
  assert.match(editor, /expectedRevision:\s*Number\(latestAsset\.revision\)\s*\|\|\s*1/);
  assert.match(editor, /atlasAnimations:\s*animations/);
  assert.match(editor, /atlasCombat:\s*combat/);
  assert.match(editor, /operation:\s*"set-atlas-data"/);
  assert.doesNotMatch(editor, /operation:\s*"set-authoring-profile"/);
  assert.match(editor, /operation:\s*"set-facing-direction"/);
  assert.match(editor, /expectedRevision:\s*Number\(latestAsset\.revision\)\s*\|\|\s*1/);
});

test("gameplay character size survives asset revisions, catalog publication, and monster config hashing", () => {
  const existing = {
    id: "scaled-monster",
    type: "monster",
    path: "/assets/monsters/scaled-monster.webp",
    status: "draft",
    revision: 1,
    versions: [],
    combat: { mode: "melee", sizePercent: 120 },
    monsterProfile: createStudioMonsterProfile({})
  };
  const updated = createStudioAssetRevision(existing, {
    ...existing,
    combat: { ...existing.combat, sizePercent: 165 },
    updatedAt: "2026-12-12T10:00:00.000Z"
  });
  const catalog = createStudioCatalogRecord(updated);
  assert.equal(catalog.combat.sizePercent, 165);
  assert.equal(createMonsterProductionConfig(updated).combat.sizePercent, 165);
  const baselineHash = computeMonsterConfigHash(createMonsterProductionConfig({
    ...updated,
    combat: { ...updated.combat, sizePercent: 100 }
  }));
  assert.notEqual(computeMonsterConfigHash(createMonsterProductionConfig(updated)), baselineHash);
  const restored = restoreStudioAssetRevision(updated, 1, "2026-12-12T11:00:00.000Z");
  assert.equal(restored.combat.sizePercent, 120);
});

test("monster workspace settings are saved atomically with a single revision check", () => {
  assert.match(route, /async function setMonsterWorkspaceSettings\(id, requested, expectedRevision\)/);
  assert.match(route, /operation==="set-monster-workspace-settings"\)return withLocalRegistryLock\(\(\)=>setMonsterWorkspaceSettings/);
  assert.match(route, /createStudioAssetRevision\(asset,\{\.\.\.asset,name,combat:nextCombat/);
  assert.match(route, /Number\(expectedRevision\)!==Number\(asset\.revision\|\|1\)/);
  assert.match(route, /sizePercent:Math\.round\(scale\*100\)/);
});
