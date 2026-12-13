import test from "node:test";
import assert from "node:assert/strict";
import { auditStudioAssetRegistry, applyStudioAssetFileAudit } from "../game/studio/assetReadiness.mjs";
import { createStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";
import { createStudioAnimationProfile } from "../game/studio/animationProfiles.mjs";
import { createStudioMonsterProfile } from "../game/studio/monsterProfiles.mjs";
import { createSingleImageMonsterProfile } from "../game/studio/singleImageMonsterProfile.mjs";
import { createMonsterProductionConfig, computeMonsterConfigHash, createTestRecord, getRequiredMonsterTestScenarios } from "../game/studio/monsterLifecycle.mjs";
import { normalizeMonsterBehavior } from "../game/studio/monsterEventRuntime.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiSource = readFileSync(path.join(root, "app/api/studio/testing/route.js"), "utf8");
const pageSource = readFileSync(path.join(root, "app/studio/testing/page.js"), "utf8");
function validPlant(overrides = {}) {
  return {
    id: "thorn-plant", name: "Thorn Plant", type: "plant", status: "published",
    path: "/assets/plants/thorn-plant.png", rows: 3, columns: 3, spriteSheet: true,
    combat: createStudioPlantCombatProfile({
      behavior: "projectile",
      projectile: { id: "thorn-shot", filename: "thorn-shot.png", path: "/assets/projectiles/thorn-shot.png", managed: true }
    }),
    animationProfile: createStudioAnimationProfile(null, 9),
    ...overrides
  };
}
function validProjectile(overrides = {}) {
  return { id: "thorn-shot", name: "Thorn Shot", type: "plantProjectile", status: "published", path: "/assets/projectiles/thorn-shot.png", rows: 1, columns: 1, frameCount: 1, spriteSheet: true, ...overrides };
}
function validMonster(overrides = {}) {
  return {
    id: "cave-scout", name: "Cave Scout", type: "monster", status: "published",
    path: "/assets/monsters/cave-scout.png", rows: 3, columns: 3, spriteSheet: true,
    monsterProfile: createStudioMonsterProfile(),
    animationProfile: createStudioAnimationProfile(null, 9),
    ...overrides
  };
}

test("reports a clean plant, managed projectile, and monster as runtime ready", () => {
  const report = auditStudioAssetRegistry([validPlant(), validProjectile(), validMonster()]);
  assert.equal(report.total, 3);
  assert.equal(report.ready, 3);
  assert.equal(report.blocked, 0);
  assert.equal(report.assets.find((asset) => asset.id === "thorn-plant").dependentCount, 0);
});
test("accepts a shared generic projectile for a plant combat profile", () => {
  const sharedProjectile = validProjectile({ type: "projectile", id: "thorn-shot", path: "/assets/projectiles/shared/thorn-shot.png" });
  const plant = validPlant({ combat: createStudioPlantCombatProfile({ behavior: "projectile", projectile: { id: "thorn-shot", filename: "thorn-shot.png", path: sharedProjectile.path, managed: true } }) });
  const report = auditStudioAssetRegistry([plant, sharedProjectile]);
  assert.equal(report.blocked, 0);
  assert.equal(report.assets.find((asset) => asset.id === "thorn-plant").readiness, "ready");
});

test("blocks a plant whose managed projectile is missing from the asset registry", () => {
  const report = auditStudioAssetRegistry([validPlant()]);
  const plant = report.assets[0];
  assert.equal(plant.readiness, "blocked");
  assert.ok(plant.errors.some((message) => message.includes("غير محلولة")));
});
test("blocks stale managed projectile paths and orphan projectile links", () => {
  const stalePlant = validPlant({
    combat: createStudioPlantCombatProfile({
      behavior: "projectile",
      projectile: { id: "thorn-shot", path: "/assets/projectiles/old-thorn-shot.png", managed: true }
    })
  });
  const orphanPlant = validPlant({
    id: "melee-orphan", name: "Melee Orphan",
    combat: createStudioPlantCombatProfile({ behavior: "melee" })
  });
  orphanPlant.combat = { ...orphanPlant.combat, projectile: { id: "unused-shot", path: "/assets/projectiles/unused.png", managed: false } };
  const report = auditStudioAssetRegistry([stalePlant, validProjectile(), orphanPlant]);
  assert.equal(report.assets.find((asset) => asset.id === "thorn-plant").readiness, "blocked");
  assert.equal(report.assets.find((asset) => asset.id === "thorn-plant").errors.some((message) => message.includes("لا يطابق")), true);
  assert.equal(report.assets.find((asset) => asset.id === "melee-orphan").readiness, "blocked");
  assert.ok(report.assets.find((asset) => asset.id === "melee-orphan").errors.some((message) => message.includes("لا يطلق مقذوفات")));
});
test("blocks invalid animation ranges and invalid monster profiles", () => {
  const plant = validPlant({ animationProfile: { idle: { startFrame: 0, endFrame: 12, fps: 6, loop: true } } });
  const monster = validMonster({ monsterProfile: { baseArchetype: "not-a-monster" } });
  const report = auditStudioAssetRegistry([plant, monster]);
  assert.equal(report.blocked, 2);
});
test("marks draft and testing assets as warnings and archived assets as excluded", () => {
  const draft = validProjectile();
  draft.id = "draft-shot"; draft.status = "draft";
  const testing = validProjectile();
  testing.id = "testing-shot"; testing.status = "testing";
  const archived = validProjectile();
  archived.id = "archived-shot"; archived.status = "archived";
  const report = auditStudioAssetRegistry([draft, testing, archived]);
  assert.equal(report.warning, 2);
  assert.equal(report.excluded, 1);
});
test("blocks duplicate identifiers and unsafe file paths", () => {
  const first = validProjectile();
  const second = { ...validProjectile(), path: "/assets/../private/file.png" };
  const report = auditStudioAssetRegistry([first, second]);
  assert.equal(report.blocked, 2);
  assert.ok(report.assets.every((asset) => asset.errors.some((message) => message.includes("المعرّف"))));
});
test("rejects encoded traversal, malformed encoding, separators, and URL suffixes in asset paths", () => {
  const unsafePaths = [
    "/assets/%2e%2e/private.png",
    "/assets/plants/%2E%2E/private.png",
    "/assets\\\\private.png",
    "/assets/plants\\\\..\\\\private.png",
    "/assets/plants/file.png?download=1",
    "/assets//file.png",
    "/assets/plants/./file.png",
    "/assets/%E0%A4%A.png",
    "/assets/plants%2Ffile.png"
  ];
  for (const unsafePath of unsafePaths) {
    const report = auditStudioAssetRegistry([validProjectile({ path: unsafePath })]);
    assert.equal(report.blocked, 1, `Expected unsafe path to be blocked: ${unsafePath}`);
    assert.ok(report.assets[0].errors.some((message) => message.includes("مسار ملف الأصل")));
  }
});
test("Testing Lab API is session-protected and labels its limited audit scope", () => {
  assert.match(apiSource, /verifyStudioSession/);
  assert.match(apiSource, /if \(!authorized\(req\)\)/);
  assert.match(apiSource, /auditStudioAssetRegistry/);
  assert.match(apiSource, /registry-runtime-contracts-and-file-integrity/);
  assert.match(apiSource, /لا يشغّل معركة Phaser/);
  assert.match(apiSource, /وجود الملفات في مخزن الأصول/);
  assert.match(apiSource, /Cache-Control.*private, no-store/);
});

test("Testing Lab page runs the audit and renders readiness outcomes", () => {
  assert.match(pageSource, /fetch\("\/api\/studio\/testing"/);
  assert.match(pageSource, /report\.ready/);
  assert.match(pageSource, /report\.blocked/);
  assert.match(pageSource, /report\.assets\.map/);
  assert.match(pageSource, /report\.note/);
  assert.match(pageSource, /import "\.\.\/studio\.css"/);
  assert.match(pageSource, /stage\/1\/select/);
});

test("readiness validates rig profiles and blocks missing or archived bitmap parts", () => {
  const rigProfile = {
    version: 1,
    canvas: { width: 200, height: 200 },
    bones: [
      { id: "root", parentId: null },
      { id: "head", parentId: "root", part: { assetId: "head-part", frame: 0 } }
    ],
    attachments: [{ id: "muzzle", boneId: "root", x: 10, y: 0 }],
    hitboxes: [],
    clips: [{ id: "idle", durationMs: 1000, loop: true, tracks: [] }]
  };
  const part = { id: "head-part", type: "item", status: "published", path: "/assets/parts/head.png" };
  const valid = auditStudioAssetRegistry([validPlant({ rigProfile }), validProjectile(), part]);
  assert.equal(valid.blocked, 0);
  const missing = auditStudioAssetRegistry([validPlant({ rigProfile }), validProjectile()]);
  assert.equal(missing.blocked, 1);
  assert.ok(missing.assets[0].errors.some((message) => message.includes("جزء الهيكل")));
  const archived = auditStudioAssetRegistry([validPlant({ rigProfile }), validProjectile(), { ...part, status: "archived" }]);
  assert.equal(archived.blocked, 1);
});

test("readiness blocks skeletal part frame indices outside the referenced asset", () => {
  const rigProfile = {
    version: 1, canvas: { width: 200, height: 200 },
    bones: [{ id: "root", parentId: null }, { id: "head", parentId: "root", part: { assetId: "head-part", frame: 2 } }],
    attachments: [{ id: "muzzle", boneId: "root", x: 10, y: 0 }], hitboxes: [], clips: [{ id: "idle", durationMs: 1000, loop: true, tracks: [] }]
  };
  const part = { id: "head-part", type: "item", status: "published", path: "/assets/parts/head.png", frameCount: 9, rows: 1, columns: 1, spriteSheet: false };
  const report = auditStudioAssetRegistry([validPlant({ rigProfile }), validProjectile(), part]);
  assert.equal(report.blocked, 1);
  assert.ok(report.assets[0].errors.some((message) => message.includes("خارج عدد إطارات الأصل")));
});

test("readiness blocks rigged projectile plants without a muzzle attachment", () => {
  const rigProfile = {
    version: 1, canvas: { width: 200, height: 200 },
    bones: [{ id: "root", parentId: null }],
    attachments: [], hitboxes: [], clips: [{ id: "idle", durationMs: 1000, loop: true, tracks: [] }]
  };
  const report = auditStudioAssetRegistry([validPlant({ rigProfile }), validProjectile()]);
  assert.equal(report.blocked, 1);
  assert.ok(report.assets[0].errors.some((message) => message.includes("muzzle")));
});

test("readiness blocks a skeletal profile with no bitmap parts", () => {
  const rigProfile = {
    version: 1, canvas: { width: 200, height: 200 },
    bones: [{ id: "root", parentId: null }],
    attachments: [], hitboxes: [], clips: [{ id: "idle", durationMs: 1000, loop: true, tracks: [] }]
  };
  const report = auditStudioAssetRegistry([validPlant({ rigProfile }), validProjectile()]);
  assert.equal(report.blocked, 1);
  assert.ok(report.assets[0].errors.some((message) => message.includes("صورة جزء واحدة على الأقل")));
});

test("readiness reports malformed rig arrays without crashing the whole audit", () => {
  const report = auditStudioAssetRegistry([
    validPlant({ rigProfile: { version: 1, bones: {}, attachments: {}, clips: [] } }),
    validProjectile()
  ]);
  assert.equal(report.blocked, 1);
  assert.ok(report.assets[0].errors.some((message) => message.includes("ملف الهيكل")));
});

test("physical file audit blocks missing files and warns when storage cannot be checked", () => {
  const assets = [validPlant(), validMonster()];
  const registryReport = auditStudioAssetRegistry(assets);
  const report = applyStudioAssetFileAudit(registryReport, assets, {
    "/assets/plants/thorn-plant.png": "missing",
    "/assets/projectiles/thorn-shot.png": "present",
    "/assets/monsters/cave-scout.png": "unknown"
  });
  assert.equal(report.fileAudit.checked, 3);
  assert.equal(report.fileAudit.present, 1);
  assert.equal(report.fileAudit.missing, 1);
  assert.equal(report.fileAudit.unknown, 1);
  assert.equal(report.total, 2);
  assert.equal(report.blocked, 1);
  assert.equal(report.warning, 1);
  assert.equal(report.ready, 0);
  assert.equal(report.assets.find((asset) => asset.id === "thorn-plant").readiness, "blocked");
  assert.ok(report.assets.find((asset) => asset.id === "thorn-plant").errors.some((message) => message.includes("غير موجود فعلياً")));
  assert.equal(report.assets.find((asset) => asset.id === "cave-scout").readiness, "warning");
  assert.ok(report.assets.find((asset) => asset.id === "cave-scout").warnings.some((message) => message.includes("تعذر التحقق")));
});

test("Testing Lab audit uses the complete stored-file path inventory", () => {
  const asset = validPlant({
    atlas: {
      jsonPath: "/assets/plants/thorn-atlas.json",
      imagePath: "/assets/plants/thorn-atlas.png"
    },
    atlasMetadataPath: "/assets/plants/thorn-atlas.meta",
    audio: { path: "/assets/audio/thorn-audio.ogg" },
    sound: { path: "/assets/audio/thorn-sound.ogg" },
    stateAnimations: { idle: { path: "/assets/plants/thorn-idle.png" } },
    animationStates: [{ path: "/assets/plants/thorn-run.png" }],
    monsterProductionProfile: {
      behavior: {
        events: {
          hit: { steps: [{ kind: "sound", sounds: [{ path: "/assets/audio/hit.ogg" }] }] }
        },
        attacks: [{ projectile: { path: "/assets/projectiles/attack.png" } }]
      }
    },
    dependencies: [{ path: "/assets/dependencies/plant-dependency.dat" }],
    dependencyRefs: {
      effects: [{ path: "/assets/dependencies/plant-effect.dat" }]
    }
  });
  const expectedPaths = [
    asset.path,
    "/assets/plants/thorn-atlas.json",
    "/assets/plants/thorn-atlas.png",
    "/assets/plants/thorn-atlas.meta",
    "/assets/audio/thorn-audio.ogg",
    "/assets/audio/thorn-sound.ogg",
    asset.combat.projectile.path,
    "/assets/plants/thorn-idle.png",
    "/assets/plants/thorn-run.png",
    "/assets/audio/hit.ogg",
    "/assets/projectiles/attack.png",
    "/assets/dependencies/plant-dependency.dat",
    "/assets/dependencies/plant-effect.dat"
  ];
  const statuses = Object.fromEntries(expectedPaths.map((assetPath) => [assetPath, "present"]));
  const report = applyStudioAssetFileAudit(auditStudioAssetRegistry([asset]), [asset], statuses);
  assert.deepEqual(report.assets[0].fileChecks.map((check) => check.path), expectedPaths);
  assert.ok(report.assets[0].fileChecks.every((check) => check.status === "present"));
});

test("Testing Lab API uses the shared stored-file audit without claiming Phaser execution", () => {
  const helperSource = readFileSync(path.join(root, "game/studio/storedFileAudit.mjs"), "utf8");
  assert.match(apiSource, /auditStudioStoredFiles/);
  assert.match(helperSource, /await access\(/);
  assert.match(helperSource, /git\/trees\//);
  assert.match(apiSource, /applyStudioAssetFileAudit/);
  assert.match(apiSource, /لا يشغّل معركة Phaser/);
});

test("shared physical asset paths are counted only once in the integrity summary", () => {
  const assets = [
    validProjectile({ id: "shared-shot-a" }),
    validProjectile({ id: "shared-shot-b" })
  ];
  const report = applyStudioAssetFileAudit(auditStudioAssetRegistry(assets), assets, {
    "/assets/projectiles/thorn-shot.png": "present"
  });
  assert.equal(report.fileAudit.checked, 1);
  assert.equal(report.fileAudit.present, 1);
  assert.equal(report.warning, 2);
});

test("Testing Lab resolves URL-encoded asset filenames before checking storage", () => {
  const helperSource = readFileSync(path.join(root, "game/studio/storedFileAudit.mjs"), "utf8");
  assert.match(helperSource, /decodeURIComponent\(assetPath\)/);
});

test("physical file checks stay aligned to each registry row when IDs are duplicated", () => {
  const assets = [
    validProjectile({ path: "/assets/projectiles/first.png" }),
    validProjectile({ path: "/assets/projectiles/second.png" })
  ];
  const report = applyStudioAssetFileAudit(auditStudioAssetRegistry(assets), assets, {
    "/assets/projectiles/first.png": "present",
    "/assets/projectiles/second.png": "missing"
  });
  assert.equal(report.fileAudit.checked, 2);
  assert.equal(report.assets[0].fileChecks[0].path, "/assets/projectiles/first.png");
  assert.equal(report.assets[0].fileChecks[0].status, "present");
  assert.equal(report.assets[1].fileChecks[0].path, "/assets/projectiles/second.png");
  assert.equal(report.assets[1].fileChecks[0].status, "missing");
});


test("readiness blocks rig parts whose asset type cannot be rendered by the rig engine", () => {
  const rigProfile = {
    version: 1, canvas: { width: 200, height: 200 },
    bones: [{ id: "root", parentId: null }, { id: "head", parentId: "root", part: { assetId: "projectile-part", frame: 0 } }],
    attachments: [], hitboxes: [], clips: [{ id: "idle", durationMs: 1000, loop: true, tracks: [] }]
  };
  const invalidPart = { id: "projectile-part", type: "plantProjectile", status: "published", path: "/assets/projectiles/part.png", rows: 1, columns: 1, frameCount: 1, spriteSheet: true };
  const report = auditStudioAssetRegistry([validPlant({ rigProfile }), validProjectile(), invalidPart]);
  assert.equal(report.blocked, 1);
  assert.ok(report.assets[0].errors.some((message) => message.includes("نوع أصل جزء الهيكل غير مدعوم")));
});


test("readiness blocks Studio placeholders until artwork has been uploaded", () => {
  const placeholder = validMonster({
    id: "unapproved-monster-placeholder",
    name: "وحش غير معتمد",
    status: "draft",
    path: "/assets/monsters/unapproved-placeholder.png",
    rows: 1,
    columns: 1,
    frameCount: 1,
    spriteSheet: true,
    assetAvailability: "awaiting-upload"
  });
  const report = auditStudioAssetRegistry([placeholder]);
  assert.equal(report.blocked, 1);
  assert.equal(report.ready, 0);
  assert.ok(report.assets[0].errors.some((message) => message.includes("لم يُرفع بعد")));
});


test("readiness rejects invalid projectile impact anchor coordinates", () => {
  const invalid = validMonster({ projectileImpactAnchor: { x: 1.2, y: -0.1 } });
  const report = auditStudioAssetRegistry([invalid]);
  assert.equal(report.blocked, 1);
  assert.ok(report.assets[0].errors.some((message) => message.includes("نقطة وصول المقذوف")));
});


test("readiness validates a monster combat profile against its dedicated monster projectile asset", () => {
  const monster = validMonster({
    combat: createStudioPlantCombatProfile({
      behavior: "projectile",
      projectile: { id: "cave-shot", filename: "cave-shot.png", path: "/assets/projectiles/monsters/cave-shot.png", managed: true }
    })
  });
  const projectile = validProjectile({
    id: "cave-shot", name: "Cave Shot", type: "monsterProjectile",
    path: "/assets/projectiles/monsters/cave-shot.png"
  });
  const report = auditStudioAssetRegistry([monster, projectile]);
  assert.equal(report.blocked, 0);
  assert.equal(report.ready, 2);
});


test("readiness accepts a projectile asset assigned directly to a monster attack", () => {
  const projectile = {
    id: "spit-orb", name: "Spit Orb", type: "monsterProjectile", status: "published",
    path: "/assets/projectiles/monsters/spit-orb.png", rows: 1, columns: 1, frameCount: 1, spriteSheet: false
  };
  const behavior = normalizeMonsterBehavior({
    attacks: [{
      id: "spit", label: "Spit", kind: "projectile", enabled: true,
      projectile: { assetId: projectile.id, path: projectile.path, key: "studio-monster-projectile-" + projectile.id }
    }]
  }).behavior;
  const monster = validMonster({
    singleImageProfile: createSingleImageMonsterProfile(),
    monsterBehavior: behavior
  });
  const report = auditStudioAssetRegistry([monster, projectile]);
  const audited = report.assets.find((asset) => asset.id === monster.id);
  assert.equal(audited.errors.some((message) => message.includes("لم تُربط قذيفة")), false);
});

test("readiness accepts a passing monster test hash that includes FX anchors and facing settings", () => {
  const behavior = normalizeMonsterBehavior({ attacks: [{ id: "primary", kind: "melee", enabled: true }] }).behavior;
  const monster = validMonster({
    status: "testing",
    singleImageProfile: createSingleImageMonsterProfile(),
    monsterBehavior: behavior,
    effects: [],
    effectAnchors: null,
    projectileImpactAnchor: { x: 0.5, y: 0.5 },
    flipX: true,
    fxProfile: { version: 1, profile: { move: { enabled: true } } }
  });
  const config = createMonsterProductionConfig(monster);
  const required = getRequiredMonsterTestScenarios(config);
  const testRecord = createTestRecord({ config, results: Object.fromEntries(required.map((id) => [id, true])) });
  monster.monsterProductionProfile = {
    version: 3,
    behavior,
    configHash: computeMonsterConfigHash(config),
    lifecycle: { version: 1, stage: "passed-test", testRecord }
  };
  const report = auditStudioAssetRegistry([monster]);
  const audited = report.assets.find((entry) => entry.id === monster.id);
  assert.equal(audited.errors.some((message) => message.includes("بصمة إعدادات الإنتاج قديمة")), false);
  assert.equal(audited.errors.some((message) => message.includes("سجل الاختبار لا يطابق إعدادات الوحش الحالية")), false);
});
