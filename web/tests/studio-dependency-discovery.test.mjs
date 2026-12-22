import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { collectProjectDependencies } from "../game/studio/dependencyDiscovery.mjs";
import { planDeletion } from "../game/studio/assetDeletion.mjs";

function fixture(t, { assets = [], stages = {}, plants = [], monsters = [], backgrounds = [], effectSounds = [] } = {}) {
  const root = mkdtempSync(path.join(process.cwd(), ".test-tmp-dependency-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const writeJson = (relative, data) => {
    const target = path.join(root, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(data, null, 2));
  };
  writeJson("game/data/studioAssetRegistry.json", { assets });
  writeJson("game/data/stageEncounterConfig.json", { stages });
  writeJson("game/data/sound-assets.json", { sounds: [] });
  writeJson("game/data/effect-sound-assets.json", { assets: effectSounds });
  writeJson("public/assets/studio-plant-catalog.json", { plants });
  writeJson("public/assets/studio-monster-catalog.json", { monsters });
  writeJson("public/assets/studio-background-catalog.json", { backgrounds });
  writeJson("public/assets/asset-manifest.json", { assets: [] });
  writeJson("public/assets/asset-audit.json", { assets: [] });
  mkdirSync(path.join(root, "game/rules"), { recursive: true });
  mkdirSync(path.join(root, "game/vfx/effects"), { recursive: true });
  writeFileSync(path.join(root, "game/vfx/effects/effectLibrary.mjs"), "export const EFFECT_LIBRARY = [{ id: 'freeze', sound: { key: 'fx-freeze' } }];\n");
  return { root, writeJson };
}

test("automatically discovers plant sheet, projectile, stable-ID code refs and protects shared art", async (t) => {
  const { root, writeJson } = fixture(t, { assets: [
    { id: "plant-alpha", type: "plant", status: "testing", aliases: ["plant-alpha-legacy"], path: "/assets/plants/shared.png", rows: 3, columns: 3, spriteSheet: true, combat: { mode: "projectile", projectile: { id: "shot-alpha", managed: true } } },
    { id: "shot-alpha", type: "plantProjectile", path: "/assets/projectiles/alpha.png" },
    { id: "plant-beta", type: "plant", status: "draft", path: "/assets/plants/shared.png" }
  ] });
  writeJson("public/assets/asset-manifest.json", { assets: [{ url: "/assets/plants/shared.png" }] });
  writeJson("public/assets/asset-audit.json", { largeFiles: [{ url: "/assets/plants/shared.png" }] });
  writeFileSync(path.join(root, "game/rules/plants.mjs"), 'export const supportedPlants = ["plant-alpha", "plant-alpha-legacy"];\n');
  const plan = await planDeletion("plant-alpha", { projectRoot: root, mode: "local-draft" });
  assert.equal(plan.discovery.mode, "local-draft");
  assert.ok(!plan.unresolvedDependencies.some((entry) => entry.source === "game/vfx/effects/effectLibrary.mjs"));
  assert.ok(!plan.entityIdsInDeletionClosure.includes("shot-alpha"));
  assert.ok(!plan.filesToDelete.includes("/assets/projectiles/alpha.png"));
  assert.ok(plan.sharedFilesToKeep.some(({ path: file }) => file === "/assets/projectiles/alpha.png"));
  assert.ok(plan.codeReferences.some((reference) => reference.file === "game/rules/plants.mjs"));
  assert.ok(plan.codeReferences.some((reference) => reference.matchedValue === "plant-alpha-legacy"));
  assert.ok(plan.sharedFilesToKeep.some(({ path: file }) => file === "/assets/plants/shared.png"));
  assert.ok(!plan.filesToDelete.includes("/assets/plants/shared.png"));
  assert.ok(plan.dataReferences.some((reference) => reference.source === "game/data/studioAssetRegistry.json"));
  assert.ok(plan.dataReferences.some((reference) => reference.source === "public/assets/asset-manifest.json"));
  assert.ok(plan.dataReferences.some((reference) => reference.source === "public/assets/asset-audit.json"));
});

test("automatically finds a monster's states, rig chain, effects and sound references", async (t) => {
  const { root } = fixture(t, { assets: [
    { id: "monster-alpha", type: "monster", status: "draft", path: "/assets/monsters/alpha.png", stateAnimations: { frozen: { path: "/assets/monsters/alpha-frozen.png" } }, rigProfile: { bones: [{ id: "head", part: { assetId: "head-part", ownership: "owned" } }] }, effects: ["freeze"], sounds: ["monster-hit"] },
    { id: "head-part", type: "item", path: "/assets/parts/head.png", dependencies: [{ id: "eye-part", ownership: "owned" }] },
    { id: "eye-part", type: "item", path: "/assets/parts/eye.png" },
    { id: "monster-hit", type: "audio", path: "/assets/audio/monster-hit.ogg" }
  ], effectSounds: [{ key: "fx-freeze", path: "/assets/audio/effects/freeze.ogg" }] });
  const plan = await planDeletion("monster-alpha", { projectRoot: root });
  assert.ok(plan.entityIdsInDeletionClosure.includes("head-part"));
  assert.ok(plan.entityIdsInDeletionClosure.includes("eye-part"));
  assert.ok(plan.dependencies.some((dependency) => dependency.targetId === "monster-hit" && dependency.relation === "sound-event"));
  assert.ok(plan.sharedFilesToKeep.some((entry) => entry.path === "/assets/audio/monster-hit.ogg"));
  assert.ok(plan.candidateFiles.includes("/assets/monsters/alpha-frozen.png"));
  assert.ok(plan.dependencies.some((dependency) => dependency.ownerId === "freeze" && dependency.targetId === "fx-freeze"));
  assert.ok(plan.sharedFilesToKeep.some((entry) => entry.path === "/assets/audio/effects/freeze.ogg"));
});

test("automatically reports the same plant in multiple stage rosters", async (t) => {
  const { root } = fixture(t, {
    assets: [{ id: "stage-plant", type: "plant", status: "testing", path: "/assets/plants/stage.png" }],
    stages: { one: { plants: [{ id: "stage-plant" }] }, two: { plants: [{ id: "stage-plant", enabled: false }] } }
  });
  const plan = await planDeletion("stage-plant", { projectRoot: root });
  assert.deepEqual(plan.affectedStages.map((stage) => stage.stageId).sort(), ["one", "two"]);
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("unparseable relevant source is recorded as unresolved rather than ignored", async (t) => {
  const { root } = fixture(t, { assets: [{ id: "bad-source-plant", type: "plant", status: "draft", path: "/assets/plants/bad.png" }] });
  writeFileSync(path.join(root, "game/rules/broken.mjs"), 'const plant = "bad-source-plant";\nfunction broken( {');
  const collected = await collectProjectDependencies("bad-source-plant", { projectRoot: root });
  const plan = await planDeletion("bad-source-plant", { projectRoot: root });
  assert.ok(collected.discoveryUnresolved.some((entry) => entry.source === "game/rules/broken.mjs"));
  assert.equal(plan.canDelete, false);
});

test("deletion discovery includes archived Atlas audio owned by the character", async (t) => {
  const audio = Array.from({ length: 8 }, (_, index) => ({
    id: `m004-audio-${index + 1}`,
    type: "audio",
    name: `m004 atlas audio ${index + 1}`,
    ownerAssetId: "m004",
    ownerAudioState: ["attack", "death", "hurt", "walk"][Math.floor(index / 2)],
    status: index % 2 ? "archived" : "draft",
    path: `/assets/audio/m004-${index + 1}.ogg`
  }));
  const character = {
    id: "m004",
    type: "monster",
    status: "draft",
    name: "m004 (10) atlas",
    path: "/assets/monsters/m004.png",
    atlasAudioAssets: {
      attack: ["m004-audio-1", "m004-audio-2"],
      death: ["m004-audio-3", "m004-audio-4"],
      hurt: ["m004-audio-5", "m004-audio-6"],
      walk: ["m004-audio-7", "m004-audio-8"]
    }
  };
  const { root } = fixture(t, { assets: [character, ...audio] });
  const plan = await planDeletion("m004", { projectRoot: root, mode: "local-draft" });

  for (const child of audio) {
    assert.ok(plan.entityIdsInDeletionClosure.includes(child.id), child.id);
    assert.ok(plan.filesToDelete.includes(child.path), child.path);
  }
  assert.equal(plan.blockingDataReferences.length, 0);
  assert.equal(plan.canDelete, true);
});

test("production discovery excludes local testing assets absent from published catalogs", async (t) => {
  const { root } = fixture(t, { assets: [{ id: "local-only-testing", type: "plant", status: "testing", path: "/assets/plants/local-only.png" }] });
  const local = await collectProjectDependencies("local-only-testing", { projectRoot: root, mode: "local-draft" });
  const noSnapshot = await planDeletion("local-only-testing", { projectRoot: root, mode: "production-release", approvedStageConfig: { stages: {} } });
  const production = await planDeletion("local-only-testing", { approvedSnapshotRoot: root, mode: "production-release", approvedStageConfig: { stages: {} } });
  assert.ok(local.assets.some((asset) => asset.id === "local-only-testing"));
  assert.ok(!production.assets?.some((asset) => asset.id === "local-only-testing"));
  assert.match(production.blockers[0], /local testing asset/);
  assert.deepEqual(production.discovery.excludedTestingAssets, ["local-only-testing"]);
  assert.ok(noSnapshot.unresolvedDependencies.some((entry) => entry.source === "production-snapshot"));
});

test("automatic discovery reports effect and sound assignments without deleting shared files", async (t) => {
  const { root } = fixture(t, { assets: [
    { id: "assigned-entity", type: "monster", status: "draft", path: "/assets/monsters/assigned.png", effects: ["freeze"], sounds: ["monster-hit"] },
    { id: "other-entity", type: "monster", status: "draft", path: "/assets/monsters/other.png", effects: ["freeze"] },
    { id: "monster-hit", type: "audio", path: "/assets/audio/monster-hit.ogg" }
  ] });
  const plan = await planDeletion("assigned-entity", { projectRoot: root });
  assert.ok(plan.dependencies.some((dependency) => dependency.relation === "visual-effect" && dependency.targetId === "freeze"));
  assert.ok(plan.sharedFilesToKeep.some((entry) => entry.path === "/assets/audio/monster-hit.ogg"));
  assert.ok(!plan.filesToDelete.includes("/assets/audio/monster-hit.ogg"));
});

test("short numeric asset IDs ignore unrelated numeric literals but retain explicit identity references", async (t) => {
  const { root } = fixture(t, { assets: [{ id: "01", type: "monster", status: "draft", path: "/assets/monsters/01.png" }] });
  mkdirSync(path.join(root, "public/assets/monsters"), { recursive: true });
  writeFileSync(path.join(root, "public/assets/monsters/01.png"), "test asset");
  writeFileSync(path.join(root, "game/rules/unrelated.mjs"), 'const release = "01"; const month = "01"; const version = `01`;\n');
  const unrelated = await planDeletion("01", { projectRoot: root });
  assert.equal(unrelated.codeReferences.length, 0);
  assert.equal(unrelated.canDelete, true);

  writeFileSync(path.join(root, "game/rules/unrelated.mjs"), 'const monster = { id: "01" };\n');
  const referenced = await planDeletion("01", { projectRoot: root });
  assert.ok(referenced.codeReferences.some((reference) => reference.file === "game/rules/unrelated.mjs"));
  assert.equal(referenced.canDelete, false);
});

test("effect library is loaded through a static module dependency during deletion discovery", async (t) => {
  const { root } = fixture(t, { assets: [{ id: "effect-owner", type: "plant", status: "draft", path: "/assets/plants/effect-owner.png", effects: ["freeze"] }] });
  const collected = await collectProjectDependencies("effect-owner", { projectRoot: root });
  assert.ok(collected.assets.some((asset) => asset.id === "freeze"));
  assert.equal(collected.discoveryUnresolved.some((entry) => entry.source === "game/vfx/effects/effectLibrary.mjs"), false);
});

test("production dependency discovery retains all asset records for shared-use safety", async (t) => {
  const { root } = fixture(t, { assets: [
    { id: "published-root", type: "plant", status: "published", path: "/assets/plants/root.png" },
    { id: "draft-consumer", type: "plant", status: "draft", path: "/assets/plants/root.png" },
    { id: "archived-consumer", type: "plant", status: "archived", path: "/assets/plants/root.png" }
  ], plants: [{ id: "published-root", path: "/assets/plants/root.png" }] });
  const collected = await collectProjectDependencies("published-root", {
    approvedSnapshotRoot: root, mode: "production-release", approvedStageConfig: { stages: {} }
  });
  assert.ok(collected.assets.some((asset) => asset.id === "published-root"));
  assert.ok(collected.referenceAssets.some((asset) => asset.id === "draft-consumer"));
  assert.ok(collected.referenceAssets.some((asset) => asset.id === "archived-consumer"));
  const plan = await planDeletion("published-root", {
    approvedSnapshotRoot: root, mode: "production-release", approvedStageConfig: { stages: {} }
  });
  assert.ok(plan.sharedFilesToKeep.some(({ path }) => path === "/assets/plants/root.png"));
});


test("static code reference detection ignores identity examples in comments but blocks executable references", async (t) => {
  const { root } = fixture(t, {
    assets: [{ id: "m004", type: "monster", status: "draft", path: "/assets/monsters/m004.png" }]
  });
  mkdirSync(path.join(root, "game/studio"), { recursive: true });
  const identitySource = [
    "/**",
    " * Separators and case are ignored so M004, m-004, m 004 and m004.png",
    " * cannot become separate identities.",
    " */",
    "export function normalizeIdentity(value) { return String(value).toLowerCase(); }",
    ""
  ].join("\n");
  writeFileSync(path.join(root, "game/studio/studioAssetIdentity.mjs"), identitySource);

  const commentOnly = await planDeletion("m004", { projectRoot: root, mode: "local-draft" });
  assert.equal(commentOnly.codeReferences.some((reference) => reference.file === "game/studio/studioAssetIdentity.mjs"), false);
  assert.equal(commentOnly.canDelete, true);

  writeFileSync(
    path.join(root, "game/studio/studioAssetIdentity.mjs"),
    'export const character = { id: "m004" };\n'
  );
  const executableReference = await planDeletion("m004", { projectRoot: root, mode: "local-draft" });
  assert.ok(executableReference.codeReferences.some((reference) =>
    reference.file === "game/studio/studioAssetIdentity.mjs" && reference.matchedValue === "m004"
  ));
  assert.equal(executableReference.canDelete, false);

  const snapshotFallback = planDeletion("m004", {
    assets: [{ id: "m004", type: "monster", status: "draft", path: "/assets/monsters/m004.png" }],
    sourceFiles: [{ path: "game/studio/studioAssetIdentity.mjs", content: identitySource }],
    stageConfig: { stages: {} }
  });
  assert.equal(snapshotFallback.codeReferences.length, 0);
  assert.equal(snapshotFallback.canDelete, true);
});
