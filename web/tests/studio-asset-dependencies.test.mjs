import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildAssetDependencyReport, getAssetDependents } from "../game/studio/assetDependencies.mjs";
import { getAssetReleasePaths, planDeletion } from "../game/studio/assetDeletion.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const routeSource = readFileSync(path.join(here, "../app/api/studio/assets/route.js"), "utf8");
const detailsSource = readFileSync(path.join(here, "../app/studio/assets/[id]/page.js"), "utf8");
const studioSource = readFileSync(path.join(here, "../app/studio/page.js"), "utf8");
const battleSceneSource = readFileSync(path.join(here, "../game/scenes/BattleScene.js"), "utf8");
const catalogRecordsSource = readFileSync(path.join(here, "../game/studio/catalogRecords.mjs"), "utf8");
const sourceSyncScript = readFileSync(path.join(here, "../scripts/sync-studio-source-assets.mjs"), "utf8");


test("Atlas plant movement audio is an owned catalog dependency and is wired to live plant actions", () => {
  const plant = {
    id: "sound-plant", type: "plant", name: "Sound Plant", path: "/assets/plants/sound-plant.webp",
    atlasAudioAssets: { attack: ["atlas-audio-attack"], hurt: ["atlas-audio-hurt"], death: ["atlas-audio-death"] }
  };
  const audio = [
    { id: "atlas-audio-attack", type: "audio", ownerAssetId: plant.id, ownerAudioState: "attack", path: "/assets/audio/attack.ogg", status: "draft" },
    { id: "atlas-audio-hurt", type: "audio", ownerAssetId: plant.id, ownerAudioState: "hurt", path: "/assets/audio/hurt.ogg", status: "draft" },
    { id: "atlas-audio-death", type: "audio", ownerAssetId: plant.id, ownerAudioState: "death", path: "/assets/audio/death.ogg", status: "draft" }
  ];
  const related = [plant, ...audio];
  const catalog = createStudioCatalogRecord(plant, related);
  assert.deepEqual(catalog.atlasAudio.map((item) => item.state), ["attack", "hurt", "death"]);
  assert.equal(catalog.atlasAudio[0].key, "studio-plant-sound-atlas-audio-attack");
  const report = buildAssetDependencyReport(related, plant.id);
  assert.equal(report.dependencies.length, 3);
  assert.ok(report.dependencies.every((dependency) => dependency.resolved && dependency.ownership === "owned"));
  assert.match(battleSceneSource, /playAtlasCharacterAudio\(plant\.studioPlant, "attack", plant\)/);
  assert.match(battleSceneSource, /entry\.probability/);
  assert.match(battleSceneSource, /entry\.weight/);
  assert.match(battleSceneSource, /selected\.volume/);
  assert.match(battleSceneSource, /selected\.rate/);
  assert.match(battleSceneSource, /selected\.cooldownMs/);
  assert.match(battleSceneSource, /playStudioStaticPlantAttack\(plant, artwork, onImpact, onComplete = null, playAtlasAudio = true\)/);
  assert.match(battleSceneSource, /if \(!hasAtlasAttackAudio\) this\.playThornSound\(\)/);
  assert.match(battleSceneSource, /this\.load\.audio\(sound\.key, soundPath\)/);
  assert.match(battleSceneSource, /playAtlasCharacterAudio\(impactedTarget\.studioPlant, "hurt", impactedTarget\)/);
  assert.match(battleSceneSource, /if \(plant\.hp > 0\) this\.playAtlasCharacterAudio\(plant\.studioPlant, "hurt", plant\)/);
  assert.match(battleSceneSource, /playAtlasCharacterAudio\(impactedTarget\.studioPlant, "hurt", impactedTarget\)/);
  assert.match(battleSceneSource, /playAtlasCharacterAudio\(plant\.studioPlant, "death", plant\)/);
  assert.match(routeSource, /atlasAudioAssets/);
  assert.match(routeSource, /atlasAudioAssets:asset\?\.atlasAudioAssets/);
  assert.match(sourceSyncScript, /Object\.values\(asset\.atlasAudioAssets \|\| \{\}\)/);
  assert.match(sourceSyncScript, /atlasAudioAssets: asset\?\.atlasAudioAssets/);
  assert.doesNotMatch(routeSource, /type!=="monster"\)return NextResponse\.json\(\{error:"Automatic movement audio binding/);
});

test("explicit inline projectile remains an inline file even when its id matches a library projectile", () => {
  const assets = [
    { id: "thorn", type: "plant", path: "/assets/plants/thorn.png", combat: { projectile: { id: "thorn-shot", path: "/assets/projectiles/inline-shot.png", managed: false } } },
    { id: "thorn-shot", type: "plantProjectile", path: "/assets/projectiles/library-shot.png" }
  ];
  const report = buildAssetDependencyReport(assets, "thorn");
  assert.equal(report.dependencies[0].kind, "embedded-file");
  assert.equal(report.dependencies[0].resolved, true);
  assert.equal(report.sharedFiles.some((entry) => entry.path === "/assets/projectiles/inline-shot.png"), false);
  assert.equal(buildAssetDependencyReport(assets, "thorn-shot").dependents.length, 0);
});

test("reports registered projectile assets as explicit dependencies and reverse references", () => {
  const assets = [
    { id: "fire", type: "plant", name: "Fire", path: "/assets/plants/fire.png", combat: { projectile: { id: "fire-shot", path: "/assets/projectiles/fire-shot.png" } } },
    { id: "fire-shot", type: "plantProjectile", name: "Fire Shot", path: "/assets/projectiles/fire-shot.png", status: "draft" }
  ];
  const report = buildAssetDependencyReport(assets, "fire-shot");
  assert.equal(report.dependencies.length, 0);
  assert.deepEqual(report.dependents.map((item) => item.assetId), ["fire"]);
  assert.equal(report.canArchive, false);
  assert.deepEqual(getAssetDependents(assets, "fire-shot").map((item) => item.assetId), ["fire"]);
});


test("does not resolve a managed projectile ID to an asset of the wrong type", () => {
  const assets = [
    { id: "thorn", type: "plant", path: "/assets/plants/thorn.png", combat: { projectile: { id: "wrong-type", path: "/assets/effects/wrong.png", managed: true, ownership: "shared" } } },
    { id: "wrong-type", type: "monster", path: "/assets/monsters/wrong.png" }
  ];
  const report = buildAssetDependencyReport(assets, "thorn");
  assert.equal(report.dependencies[0].kind, "asset");
  assert.equal(report.dependencies[0].resolved, false);
  assert.equal(report.unresolved.length, 1);
});


test("legacy projectile IDs that collide with non-projectile assets remain embedded", () => {
  const assets = [
    { id: "thorn", type: "plant", path: "/assets/plants/thorn.png", combat: { projectile: { id: "collision", path: "/assets/projectiles/inline.png" } } },
    { id: "collision", type: "monster", path: "/assets/monsters/collision.png" }
  ];
  const report = buildAssetDependencyReport(assets, "thorn");
  assert.equal(report.dependencies[0].kind, "embedded-file");
  assert.equal(report.dependencies[0].resolved, true);
  assert.equal(report.dependents.length, 0);
});

test("reports a missing managed projectile asset as an unresolved dependency", () => {
  const assets = [{ id: "thorn", type: "plant", path: "/assets/plants/thorn.png", combat: { projectile: { id: "missing-shot", path: "/assets/projectiles/missing-shot.png", managed: true } } }];
  const report = buildAssetDependencyReport(assets, "thorn");
  assert.equal(report.dependencies[0].kind, "asset");
  assert.equal(report.dependencies[0].resolved, false);
  assert.equal(report.unresolved.length, 1);
});
test("resolves an explicitly managed projectile reference to its library asset", () => {
  const assets = [
    { id: "thorn", type: "plant", path: "/assets/plants/thorn.png", combat: { projectile: { id: "thorn-shot", path: "/assets/projectiles/thorn-shot.png", managed: true } } },
    { id: "thorn-shot", type: "plantProjectile", name: "Thorn Shot", path: "/assets/projectiles/thorn-shot.png" }
  ];
  const report = buildAssetDependencyReport(assets, "thorn-shot");
  assert.deepEqual(report.dependents.map((item) => item.assetId), ["thorn"]);
  assert.equal(report.canArchive, false);
});
test("reports inline projectile files without falsely treating them as missing", () => {
  const assets = [{ id: "bamboo", type: "plant", path: "/assets/plants/bamboo.png", combat: { projectile: { id: "bamboo-projectile", path: "/assets/projectiles/bamboo-shot.png" } } }];
  const report = buildAssetDependencyReport(assets, "bamboo");
  assert.equal(report.dependencies[0].kind, "embedded-file");
  assert.equal(report.dependencies[0].resolved, true);
  assert.equal(report.unresolved.length, 0);
});

test("detects shared immutable files between cloned assets without blocking safe replacement", () => {
  const assets = [
    { id: "pepper", type: "plant", path: "/assets/plants/pepper-v1.png", status: "draft" },
    { id: "pepper-copy", type: "plant", path: "/assets/plants/pepper-v1.png", status: "draft", clonedFrom: "pepper" }
  ];
  const report = buildAssetDependencyReport(assets, "pepper");
  assert.equal(report.sharedFiles.length, 1);
  assert.equal(report.sharedFiles[0].usedBy[0].assetId, "pepper-copy");
  assert.equal(report.canReplace, true);
  assert.match(report.warnings[0], /ينشئ مساراً جديداً/);
});

test("deduplicates reverse dependency rows repeated across current and historical revisions", () => {
  assert.match(detailsSource, /key=\{dependent\.assetId \+ \":\" \+ dependent\.relation\}/);
  const assets = [
    {
      id: "pepper-flamethrower-level-1",
      type: "plant",
      name: "Pepper Flamethrower",
      dependencies: [{ id: "shared-effect", relation: "visual-effect" }],
      versions: [
        { versionNumber: 1, dependencies: [{ id: "shared-effect", relation: "visual-effect" }] },
        { versionNumber: 2, dependencies: [{ id: "shared-effect", relation: "visual-effect" }] },
        { versionNumber: 3, dependencies: [{ id: "shared-effect", relation: "audio-effect" }] }
      ]
    },
    { id: "shared-effect", type: "effect", path: "/assets/effects/shared.png" }
  ];
  const report = buildAssetDependencyReport(assets, "shared-effect");
  assert.deepEqual(
    report.dependents.map(({ assetId, relation }) => [assetId, relation]),
    [
      ["pepper-flamethrower-level-1", "visual-effect"],
      ["pepper-flamethrower-level-1", "audio-effect"]
    ]
  );
  assert.equal(new Set(report.dependents.map((item) => item.assetId + ":" + item.relation)).size, report.dependents.length);
  assert.equal(report.canArchive, false);
});

test("does not advertise archive for assets with an open release request", () => {
  const assets = [{ id: "released", type: "plant", path: "/assets/plants/released.png", status: "testing", releaseRequest: { number: 42 } }];
  const report = buildAssetDependencyReport(assets, "released");
  assert.equal(report.canArchive, false);
});
test("reports unresolved explicit dependencies and missing assets", () => {
  const assets = [{ id: "tower", type: "plant", path: "/assets/plants/tower.png", dependencies: [{ id: "unknown-effect", relation: "impact-effect" }] }];
  const report = buildAssetDependencyReport(assets, "tower");
  assert.equal(report.dependencies[0].resolved, false);
  assert.equal(report.unresolved.length, 1);
});

test("Studio API guards replacement, archive and version restore when direct dependents exist", () => {
  assert.match(routeSource, /getAssetDependents\(old\.assets,id\)/);
  assert.match(routeSource, /getAssetDependencyConflict\(registry\.assets,id\)/);
  assert.match(routeSource, /if\(operation==="archive"\|\|operation==="restore-version"\)\{const dependencyConflict=/);
  assert.match(routeSource, /if\(dependencyConflict\)return NextResponse\.json\(\{error:dependencyConflict\.message\},\{status:dependencyConflict\.status\}\)/);
  const localStart = routeSource.indexOf('if(driver!=="github"){', routeSource.indexOf("export async function PATCH"));
  const productionStart = routeSource.indexOf('const token=process.env.STUDIO_GITHUB_TOKEN,targetBranch=', localStart);
  assert.ok(localStart >= 0 && productionStart > localStart);
  assert.doesNotMatch(routeSource.slice(productionStart), /operation==="restore-version"/, "production must not mutate GitHub for local version restore");
});

test("asset detail route imports the shared Studio stylesheet from the correct directory", () => {
  assert.match(detailsSource, /import "\.\.\/\.\.\/studio\.css"/);
  assert.match(detailsSource, /combat\.projectile\.managed/);
});

test("plant projectile references resolve to a managed projectile asset and block destructive lifecycle operations", () => {
  assert.match(studioSource, /studio-projectile-library/);
  assert.match(studioSource, /projectileAssetId/);
  assert.match(routeSource, /selectedProjectileAsset=projectileAssetId/);
  assert.match(routeSource, /id:selectedProjectileAsset\.id/);
  assert.match(routeSource, /getAssetDependents/);
  assert.match(routeSource, /managed:true/);
  assert.match(routeSource, /managed:false/);
  assert.match(catalogRecordsSource, /monsterProfile: asset\.monsterProfile, combat: asset\.combat/);
  assert.match(routeSource, /existingProjectileAsset=existingProjectileIds\.map/);
  assert.match(routeSource, /managed:true/);
  assert.match(routeSource, /managed:false/);
});

test("allows archive analysis after a merged release request has been cleared from the workflow", () => {
  const assets = [{ id: "draft-after-release", type: "plant", path: "/assets/plants/draft.png", status: "draft", releaseRequest: { number: 123, state: "merged" } }];
  assert.equal(buildAssetDependencyReport(assets, "draft-after-release").canArchive, true);
});

test("rig part references are reported as dependencies and block source-part archival", () => {
  const assets = [
    { id: "plant", type: "plant", path: "/assets/plants/plant.png", rigProfile: { bones: [{ id: "head", part: { assetId: "head-part", frame: 0 } }] } },
    { id: "head-part", type: "item", name: "Head Part", path: "/assets/parts/head.png" }
  ];
  const report = buildAssetDependencyReport(assets, "plant");
  assert.equal(report.dependencies.length, 1);
  assert.equal(report.dependencies[0].relation, "rig-part");
  assert.equal(report.dependencies[0].targetId, "head-part");
  assert.equal(buildAssetDependencyReport(assets, "head-part").canArchive, false);
});

test("Studio saves rig profiles and source sync exports referenced parts into game catalogs", () => {
  assert.match(routeSource, /createSkeletalRigProfile/);
  assert.match(routeSource, /form\.get\("rigProfile"\)/);
  assert.match(routeSource, /\{animationProfile,rigProfile\}/);
  assert.match(catalogRecordsSource, /rigProfile: asset\.rigProfile \|\| null/);
  assert.match(catalogRecordsSource, /rigParts: rigPartsFor\(asset, relatedAssets\)/);
  assert.match(sourceSyncScript, /createStudioCatalogRecord/);
});

test("release staging includes every referenced skeletal bitmap part", () => {
  const assets = [
    { id: "hero", path: "/assets/hero.png", rigProfile: { bones: [{ part: { assetId: "head" } }] } },
    { id: "head", path: "/assets/parts/head.png", atlasMetadataPath: "/assets/parts/head.json" }
  ];
  const releasePaths = getAssetReleasePaths(assets, assets[0]);
  assert.ok(releasePaths.includes("/assets/hero.png"));
  assert.ok(releasePaths.includes("/assets/parts/head.png"));
  assert.ok(releasePaths.includes("/assets/parts/head.json"));
});

test("rejects archived rig part assets during Studio save and source sync", () => {
  assert.match(routeSource, /partAsset\.status==="archived"/);
  assert.match(sourceSyncScript, /asset\.status === "archived"/);
});

test("Studio API validates skeletal part frame indices before saving", () => {
  assert.match(routeSource, /partFrameCount/);
  assert.match(routeSource, /bone\.part\.frame>=partFrameCount/);
});

test("BattleScene loads rig bitmap parts and uses skeletal plant and monster renderers", () => {
  assert.match(battleSceneSource, /createPhaserSkeletalRig/);
  assert.match(battleSceneSource, /studio-rig-part-/);
  assert.match(battleSceneSource, /studioPlant\.rigProfile/);
  assert.match(battleSceneSource, /studioMonster\?\.rigProfile/);
  assert.match(battleSceneSource, /preserving Sprite Sheet fallback/);
});

test("BattleScene uses rig muzzle attachments and skeletal attack/hurt hitboxes in combat", () => {
  assert.match(battleSceneSource, /rig\.getAttachment\(attachmentId\)/);
  assert.match(battleSceneSource, /launchOffsetX, launchOffsetY/);
  assert.match(battleSceneSource, /studioRigHitboxesOverlap/);
  assert.match(battleSceneSource, /studioProjectileHitsMonster/);
  assert.match(battleSceneSource, /getStudioRigHitboxWorld/);
});
test("Studio no longer exposes the Cutout Rig editor or submits rig profiles", () => {
  assert.doesNotMatch(studioSource, /RigEditor|rigProfile:JSON\.stringify/);
});
test("testing catalogs include the referenced rig bitmap assets", () => {
  assert.match(routeSource, /serializeRigParts/);
  assert.match(routeSource, /rigParts:serializeRigParts/);
});

test("rigged projectile assets require the standard muzzle attachment", () => {
  assert.match(routeSource, /rigProfile\.attachments\.some\(item=>item\.id==="muzzle"\)/);
  assert.match(routeSource, /نقطة تثبيت باسم muzzle/);
  assert.match(routeSource, /الشخصية ذات الهيكل تحتاج نقطة تثبيت باسم muzzle/);
});


test("Studio API rejects empty skeletal rigs before saving", () => {
  assert.match(routeSource, /يجب ربط صورة واحدة على الأقل بأحد عظام الهيكل قبل الحفظ/);
});

test("rig part serialization treats static assets as a single frame", () => {
  assert.match(routeSource, /function getRigPartFrameCount\(part\)\{if\(!part\?\.spriteSheet\)return 1/);
  assert.match(routeSource, /frameCount:getRigPartFrameCount\(part\)/);
});

test("BattleScene advances rigged monsters through move, hit, freeze, and thaw states", () => {
  assert.match(battleSceneSource, /this\.playStudioAnimationState\(monster\.view, monster\.studioMonster, "monster", "walk"\)/);
  assert.match(battleSceneSource, /this\.playUnifiedMonsterAtlasAnimation\(monster, "HURT"\)/);
  assert.match(battleSceneSource, /this\.playUnifiedMonsterAtlasAnimation\(monster, "DEATH"\)/);
  assert.match(battleSceneSource, /monster\.studioRig\?\.root\?\.active/);
  assert.match(battleSceneSource, /stopStudioSkeletalRig\(rig, true\)/);
  assert.match(battleSceneSource, /restoreClip = rig\.profile\.clips\.find/);
});
test("rigged projectile launch never silently falls back when muzzle is missing", () => {
  assert.match(battleSceneSource, /if \(skeletalRig && !muzzle\)/);
  assert.match(battleSceneSource, /Rigged projectile plant has no valid muzzle attachment/);
});

test("Studio monster skeletal state priorities protect frozen and death states", () => {
  assert.match(battleSceneSource, /activeId === "death" && action !== "death"/);
  assert.match(battleSceneSource, /activeId === "frozen" && !\["frozen", "death"\]\.includes\(action\)/);
  assert.match(battleSceneSource, /wasAlreadyFrozen/);
  assert.match(battleSceneSource, /returnsToIdle = \["attack", "hit"\]\.includes\(action\)/);
});

test("Studio skeletal collision evaluates every authored hitbox using oriented rectangle SAT", () => {
  assert.match(battleSceneSource, /getStudioRigHitboxesWorld/);
  assert.match(battleSceneSource, /attacks\.some\(\(attack\) => hurts\.some/);
  assert.match(battleSceneSource, /studioOrientedHitboxesOverlap/);
  assert.match(battleSceneSource, /hurtboxes\.some/);
});




test("BattleScene delegates skeletal hitbox collision to shared tested geometry", () => {
  assert.match(battleSceneSource, /from "\.\.\/studio\/skeletalCollision\.mjs"/);
  assert.match(battleSceneSource, /return convexPolygonsOverlap\(a, b\)/);
  assert.match(battleSceneSource, /circleIntersectsConvexPolygon/);
});

test("Rigged projectiles resolve muzzle attachment through the plant view transform", () => {
  assert.match(battleSceneSource, /getStudioRigAttachmentWorld\(rig, parentView, attachmentId\)/);
  assert.match(battleSceneSource, /this\.getStudioRigAttachmentWorld\(skeletalRig, plant\.view, "muzzle"\)/);
  assert.match(battleSceneSource, /const launchOffsetX = launchPoint\.x - laneOrigin\.x/);
  assert.match(battleSceneSource, /const launchOffsetY = launchPoint\.y - laneOrigin\.y/);
});

test("BattleScene uses the tested world-space transform for muzzle and hitbox positions", () => {
  assert.match(battleSceneSource, /from "\.\.\/studio\/skeletalWorldTransform\.mjs"/);
  assert.match(battleSceneSource, /transformRigPointToWorld\(point, parentView\)/);
  assert.match(battleSceneSource, /transformRigHitboxToWorld\(rig\.getHitbox\(profile\.id\), parentView\)/);
});


test("does not resolve unsupported rig-part asset types", () => {
  const assets = [
    { id: "rigged-plant", type: "plant", path: "/assets/plants/rigged.png", rigProfile: { bones: [{ id: "root", part: { assetId: "projectile-part", frame: 0 } }] } },
    { id: "projectile-part", type: "plantProjectile", path: "/assets/projectiles/part.png", status: "published" }
  ];
  const report = buildAssetDependencyReport(assets, "rigged-plant");
  assert.equal(report.dependencies[0].relation, "rig-part");
  assert.equal(report.dependencies[0].resolved, false);
  assert.equal(report.unresolved.length, 1);
});


test("historical revisions keep their files and managed dependencies alive", () => {
  const assets = [
    {
      id: "owner",
      type: "plant",
      path: "/assets/plants/owner-current.png",
      versions: [{
        versionNumber: 1,
        path: "/assets/plants/owner-old.png",
        combat: { projectile: { id: "old-shot", path: "/assets/projectiles/old-shot.png", managed: true } }
      }]
    },
    { id: "old-shot", type: "plantProjectile", path: "/assets/projectiles/old-shot.png" }
  ];
  const report = buildAssetDependencyReport(assets, "old-shot");
  assert.deepEqual(report.dependents.map((item) => item.assetId), ["owner"]);
});


test("monster combat can reuse both monster and plant legacy projectile assets", () => {
  const assets = [
    { id: "cave-scout", type: "monster", path: "/assets/monsters/cave-scout.png", combat: { projectile: { id: "cave-shot", path: "/assets/projectiles/monsters/cave-shot.png", managed: true } } },
    { id: "cave-shot", type: "monsterProjectile", name: "Cave Shot", path: "/assets/projectiles/monsters/cave-shot.png", status: "draft" },
    { id: "plant-shot-owner", type: "monster", path: "/assets/monsters/other.png", combat: { projectile: { id: "plant-shot", path: "/assets/projectiles/plants/plant-shot.png", managed: true } } },
    { id: "plant-shot", type: "plantProjectile", path: "/assets/projectiles/plants/plant-shot.png" }
  ];
  const report = buildAssetDependencyReport(assets, "cave-shot");
  assert.deepEqual(report.dependents.map((item) => item.assetId), ["cave-scout"]);
  assert.equal(report.canArchive, false);
  assert.deepEqual(buildAssetDependencyReport(assets, "plant-shot").dependents.map((item) => item.assetId), ["plant-shot-owner"]);
});



test("Atlas-linked monster projectile stays shared while character audio remains owned", () => {
  const monster = {
    id: "atlas-monster", type: "monster", name: "Atlas Monster", path: "/assets/monsters/atlas-monster.png",
    atlasMetadataPath: "/assets/monsters/atlas-monster.json",
    atlasAudioAssets: { attack: ["atlas-monster-attack"] },
    fxProfile: { profile: { projectileAttachment: { assetId: "shared-monster-shot", anchor: { x: .7, y: .4 }, effects: ["explosion"] } } },
    combat: { mode: "projectile", projectile: { id: "shared-monster-shot", path: "/assets/projectiles/shared-monster-shot.png", managed: true, ownership: "shared" } }
  };
  const audio = { id: "atlas-monster-attack", type: "audio", ownerAssetId: monster.id, ownerAudioState: "attack", path: "/assets/audio/atlas-monster-attack.ogg" };
  const projectile = { id: "shared-monster-shot", type: "projectile", path: "/assets/projectiles/shared-monster-shot.png", effects: ["explosion"], projectileProfile: { version: 1, presetId: "explosive-shell", effects: ["explosion"], projectile: { source: "sheet", trail: { enabled: true }, impact: { enabled: true } } } };
  const plant = { id: "atlas-plant", type: "plant", name: "Atlas Plant", path: "/assets/plants/atlas-plant.png", fxProfile: { profile: { projectileAttachment: { assetId: projectile.id, anchor: { x: .7, y: .4 }, effects: ["explosion"] } } }, combat: { mode: "projectile", projectile: { id: projectile.id, path: projectile.path, managed: true, ownership: "shared" } } };
  const assets = [monster, plant, audio, projectile];
  const report = buildAssetDependencyReport(assets, monster.id);
  assert.ok(report.dependencies.some((item) => item.targetId === projectile.id && item.ownership === "shared"));
  const plantReport = buildAssetDependencyReport(assets, plant.id);
  assert.ok(plantReport.dependencies.some((item) => item.targetId === projectile.id && item.ownership === "shared"));
  assert.ok(report.dependencies.some((item) => item.targetId === audio.id && item.ownership === "owned"));
  const plan = planDeletion(monster.id, { assets, stageConfig: { stages: {} }, sourceFiles: [], dataSources: [] });
  assert.ok(plan.entityIdsInDeletionClosure.includes(audio.id));
  assert.ok(!plan.entityIdsInDeletionClosure.includes(projectile.id));
  assert.ok(plan.filesToDelete.includes(monster.path));
  assert.ok(plan.filesToDelete.includes(monster.atlasMetadataPath));
  assert.ok(plan.filesToDelete.includes(audio.path));
  assert.ok(!plan.filesToDelete.includes(projectile.path));
  assert.ok(plan.sharedFilesToKeep.some((item) => item.path === projectile.path));
  assert.deepEqual(assets.find((item) => item.id === projectile.id).projectileProfile.effects, ["explosion"]);
  assert.deepEqual(assets.find((item) => item.id === projectile.id).effects, ["explosion"]);
});

test("published monster catalog retains its complete combat profile for release review", () => {
  const record = createStudioCatalogRecord({
    id: "cave-scout", type: "monster", name: "Cave Scout", path: "/assets/monsters/cave-scout.png",
    monsterProfile: { baseArchetype: "standard" },
    monsterProductionProfile: { version: 3, behavior: { version: 2, attacks: [], events: {
      walk: { enabled: true, steps: [{ id: "walk-sound", kind: "sound", loop: true, sounds: [
        { key: "studio-monster-sound-cave-walk", assetId: "cave-walk", path: "/assets/audio/cave-walk.ogg" }
      ] }] }
    } } },
    combat: { mode: "projectile", hp: 220, damage: 35, projectile: { id: "cave-shot", path: "/assets/projectiles/monsters/cave-shot.png" } }
  });
  assert.equal(record.combat.mode, "projectile");
  assert.deepEqual(record.monsterProductionProfile.behavior.events.walk.steps[0].sounds[0], {
    key: "studio-monster-sound-cave-walk", assetId: "cave-walk", path: "/assets/audio/cave-walk.ogg"
  });
  assert.equal(record.combat.hp, 220);
  assert.equal(record.combat.projectile.id, "cave-shot");
});


test("monster event audio is a protected dependency and its immutable file is included in release paths", () => {
  const audio = {
    id: "cave-walk-audio", type: "audio", name: "Cave Scout Walk",
    path: "/assets/audio/cave-walk.ogg", status: "draft"
  };
  const monster = {
    id: "cave-scout", type: "monster", name: "Cave Scout", path: "/assets/monsters/cave-scout.png",
    monsterProductionProfile: { behavior: { events: {
      walk: { enabled: true, steps: [{ kind: "sound", sounds: [
        { key: "studio-monster-sound-cave-walk-audio", assetId: audio.id, path: audio.path }
      ] }] }
    } } }
  };
  const assets = [monster, audio];
  assert.ok(getAssetDependents(assets, audio.id).some((item) => item.id === monster.id || item.assetId === monster.id));
  assert.ok(getAssetReleasePaths(assets, monster).includes(audio.path));
  assert.ok(sourceSyncScript.includes("sound?.assetId"));
  assert.ok(sourceSyncScript.includes("sound?.path"));
});


test("main Studio library hides owned audio records while monster deletion owns its attached event sounds", () => {
  assert.match(studioSource, /assets\.filter\(asset=>asset\.type!=="audio"\)/);
  assert.doesNotMatch(studioSource.match(/const TYPES=([^;]+);/)?.[1] || "", /\["audio"/);
  const monster = {
    id: "sound-monster", type: "monster", name: "Sound Monster", path: "/assets/monsters/sound-monster.png",
    monsterProductionProfile: { behavior: { events: { attack: { steps: [{ kind: "sound", sounds: [{ assetId: "monster-attack-sound", path: "/assets/audio/monster-attack.ogg" }] }] } } } }
  };
  const ownedSound = { id: "monster-attack-sound", type: "audio", ownerAssetId: monster.id, ownerAudioState: "attack", path: "/assets/audio/monster-attack.ogg" };
  const report = buildAssetDependencyReport([monster, ownedSound], monster.id);
  assert.equal(report.dependencies.length, 1);
  assert.equal(report.dependencies[0].ownership, "owned");
  assert.equal(report.dependencies[0].resolved, true);
  const plan = planDeletion("sound-monster", { assets: [monster, ownedSound], stageConfig: { stages: {} }, sourceFiles: [], dataSources: [] });
  assert.ok(plan.entityIdsInDeletionClosure.includes("monster-attack-sound"));
  assert.ok(plan.filesToDelete.includes("/assets/audio/monster-attack.ogg"));
});


test("owned character sound references are included in permanent deletion plans", () => {
  const plant = {
    id: "sound-owner", type: "plant", path: "/assets/plants/sound-owner.png",
    sounds: [{ id: "owned-sound", path: "/assets/audio/owned-sound.ogg" }],
    audio: { assetId: "owned-hit-sound", path: "/assets/audio/owned-hit.ogg" }
  };
  const sounds = [
    { id: "owned-sound", type: "audio", ownerAssetId: plant.id, path: "/assets/audio/owned-sound.ogg" },
    { id: "owned-hit-sound", type: "audio", ownerAssetId: plant.id, path: "/assets/audio/owned-hit.ogg" }
  ];
  const report = buildAssetDependencyReport([plant, ...sounds], plant.id);
  assert.ok(report.dependencies.every((dependency) => dependency.ownership === "owned" && dependency.resolved));
  const plan = planDeletion(plant.id, { assets: [plant, ...sounds], stageConfig: { stages: {} }, sourceFiles: [], dataSources: [] });
  assert.ok(sounds.every((sound) => plan.entityIdsInDeletionClosure.includes(sound.id)));
  assert.ok(sounds.every((sound) => plan.filesToDelete.includes(sound.path)));
});


test("version restore rejects snapshots with missing files or unresolved dependencies", () => {
  assert.match(routeSource, /validateStudioAssetRevisionAvailability\(\{asset,assets:registry\.assets,versionNumber:body\.versionNumber\}\)/);
  assert.match(routeSource, /STUDIO_VERSION_RESTORE_UNAVAILABLE/);
});
