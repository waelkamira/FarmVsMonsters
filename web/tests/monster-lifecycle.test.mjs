import test from "node:test";
import assert from "node:assert/strict";
import {
  MONSTER_STAGES, REQUIRED_TEST_SCENARIOS, MonsterLifecycleError, legacyStatusForStage,
  migrateLegacyStatusToStage, canTransition, computeMonsterConfigHash, createMonsterLifecycle,
  createTestRecord, isTestRecordValidFor, transitionMonsterStage, applyConfigChange, attachTestRecord, getRequiredMonsterTestScenarios, createMonsterProductionConfig
} from "../game/studio/monsterLifecycle.mjs";
import { resolveStudioReleaseAsset } from "../game/studio/releaseLifecycle.mjs";

const config = { motion: { idle: { speed: 1 } }, sounds: [] };
const allPass = Object.fromEntries(REQUIRED_TEST_SCENARIOS.map((id) => [id, true]));
const advanceToReadyToTest = () => {
  let lc = createMonsterLifecycle({ stage: "draft" });
  lc = transitionMonsterStage(lc, "preparing", { config });
  return transitionMonsterStage(lc, "ready-to-test", { config });
};
const advanceToReadyForConfig = (config) => {
  let lc = createMonsterLifecycle({ stage: "draft" });
  lc = transitionMonsterStage(lc, "preparing", { config });
  return transitionMonsterStage(lc, "ready-to-test", { config });
};

test("FX projectile attachments require a real projectile scenario", () => {
  const required = getRequiredMonsterTestScenarios({
    singleImageProfile: { enabled: false },
    monsterBehavior: { attacks: [{ id: "primary", kind: "melee", enabled: true }] },
    fxProfile: { profile: { projectileAttachment: { assetId: "fx-monster-projectile" } } }
  });
  assert.ok(required.includes("attack"));
  assert.ok(required.includes("projectile"));
  const legacyCombatProjectile = getRequiredMonsterTestScenarios({
    singleImageProfile: { enabled: false },
    monsterBehavior: { attacks: [{ id: "primary", kind: "melee", enabled: true }] },
    combat: { mode: "projectile", projectile: { path: "/assets/projectiles/monsters/legacy.png" } }
  });
  assert.ok(legacyCombatProjectile.includes("projectile"));
  const withoutProjectile = getRequiredMonsterTestScenarios({
    singleImageProfile: { enabled: false },
    monsterBehavior: { attacks: [{ id: "primary", kind: "melee", enabled: true }] },
    fxProfile: { profile: { projectileAttachment: null } }
  });
  assert.equal(withoutProjectile.includes("projectile"), false);
});

test("configured jump events require and enable a real jump scenario", () => {
  const required = getRequiredMonsterTestScenarios({
    singleImageProfile: { enabled: true, jump: false },
    monsterBehavior: { events: {
      jump: { enabled: true, steps: [{ id: "jump-motion", kind: "motion", state: "jump", atMs: 0 }] },
      land: { enabled: true, steps: [{ id: "land-motion", kind: "motion", state: "land", atMs: 0 }] }
    } }
  });
  assert.ok(required.includes("jump"));
  assert.ok(required.includes("land"));
  const disabled = getRequiredMonsterTestScenarios({
    singleImageProfile: { enabled: true, jump: false },
    monsterBehavior: { events: { jump: { enabled: false, steps: [{ kind: "motion", state: "jump" }] } } }
  });
  assert.equal(disabled.includes("jump"), false);
});

test("six stages exist in order and every stage maps to a legacy status", () => {
  assert.deepEqual([...MONSTER_STAGES], ["draft", "preparing", "ready-to-test", "passed-test", "ready-to-publish", "published"]);
  for (const stage of MONSTER_STAGES) assert.ok(["draft", "testing", "approved", "published"].includes(legacyStatusForStage(stage)));
  assert.throws(() => legacyStatusForStage("nope"), MonsterLifecycleError);
});

test("legacy migration never grants passed-test", () => {
  assert.equal(migrateLegacyStatusToStage("draft"), "draft");
  assert.equal(migrateLegacyStatusToStage("testing"), "ready-to-test");
  assert.equal(migrateLegacyStatusToStage("approved"), "ready-to-test");
  assert.equal(migrateLegacyStatusToStage("published"), "published");
  assert.equal(migrateLegacyStatusToStage("archived"), "draft");
  assert.equal(migrateLegacyStatusToStage(undefined), "draft");
  const migrated = createMonsterLifecycle({}, { legacyStatus: "testing" });
  assert.equal(migrated.stage, "ready-to-test");
  assert.equal(migrated.migratedFromLegacy, true);
  assert.equal(migrated.testRecord, null);
  const oldApproved = createMonsterLifecycle({}, { legacyStatus: "approved" });
  assert.equal(oldApproved.stage, "ready-to-test");
  assert.equal(oldApproved.testRecord, null);
});


test("legacy monster registry records are migrated to v3 without inherited publication approval", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const registryPath = fileURLToPath(new URL("../game/data/studioAssetRegistry.json", import.meta.url));
  const registry = JSON.parse(await readFile(registryPath, "utf8"));
  const legacy = registry.assets.find((asset) => asset.id === "monster-1");
  assert.equal(legacy.type, "monster");
  assert.equal(legacy.monsterProductionProfile.version, 3);
  assert.equal(legacy.monsterProductionProfile.lifecycle.stage, "ready-to-test");
  assert.equal(legacy.monsterProductionProfile.lifecycle.testRecord, null);
  assert.equal(legacy.monsterProductionProfile.lifecycle.migratedFromLegacy, true);
  assert.equal(legacy.releaseRequest, null);
  assert.equal(legacy.status, "testing");
  assert.ok(Number.isFinite(Date.parse(legacy.testingAt)), "testing records must retain their valid testing timestamp");
});

test("prepare-test migration hashes normalized behavior and clears pre-migration release metadata", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const routePath = fileURLToPath(new URL("../app/api/studio/assets/route.js", import.meta.url));
  const route = await readFile(routePath, "utf8");
  assert.match(route, /const migratedBase=\{\.\.\.asset,releaseRequest:null,testingAt:null,monsterBehavior:normalized\.behavior/);
  assert.match(route, /const migratedConfig=monsterProductionConfig\(migratedBase\)/);
  assert.match(route, /configHash:computeMonsterConfigHash\(migratedConfig\)/);
});

test("cloning or restoring a monster never carries a previous test pass or live session", async () => {
  const { cloneStudioAsset, restoreStudioAssetRevision } = await import("../game/studio/assetVersions.mjs");
  const behavior = { version: 2, attacks: [{ id: "primary", kind: "melee", enabled: true }], events: {} };
  const source = {
    id: "monster-source", type: "monster", name: "Source", path: "/assets/monsters/source.png",
    revision: 2, versions: [{ versionNumber: 1, name: "Source old", filename: "source.png", path: "/assets/monsters/source-old.png", rows: 1, columns: 1, spriteSheet: false }],
    monsterProductionProfile: {
      version: 3, behavior, configHash: "old-hash",
      activeTestSession: { id: "old-session", configHash: "old-hash" },
      lifecycle: { version: 1, stage: "ready-to-publish", testRecord: { passed: true, configHash: "old-hash" } }
    }
  };
  for (const asset of [cloneStudioAsset(source, "monster-copy"), restoreStudioAssetRevision(source, 1)]) {
    assert.equal(asset.status, "draft");
    assert.equal(asset.monsterProductionProfile.lifecycle.stage, "draft");
    assert.equal(asset.monsterProductionProfile.lifecycle.testRecord, null);
    assert.equal(asset.monsterProductionProfile.activeTestSession, null);
    assert.equal(asset.monsterProductionProfile.configHash, null);
    assert.deepEqual(asset.monsterProductionProfile.behavior, behavior);
  }
});

test("saving or skipping stages is not allowed", () => {
  assert.equal(canTransition("draft", "published"), false);
  assert.equal(canTransition("draft", "ready-to-test"), false);
  assert.throws(() => transitionMonsterStage({ stage: "draft" }, "published", { config }), { code: "TRANSITION_NOT_ALLOWED" });
  assert.throws(() => transitionMonsterStage({ stage: "published" }, "draft", { config }), { code: "TRANSITION_NOT_ALLOWED" });
});

test("config hash is stable, key-order independent and ignores volatile fields", () => {
  const a = computeMonsterConfigHash({ x: 1, y: { b: 2, a: 1 }, updatedAt: "1" });
  const b = computeMonsterConfigHash({ y: { a: 1, b: 2 }, x: 1, updatedAt: "2", lifecycle: { stage: "draft" } });
  assert.equal(a, b);
  assert.notEqual(a, computeMonsterConfigHash({ x: 2, y: { a: 1, b: 2 } }));
});

test("passed-test requires a passing record matching the current config", () => {
  const attackerConfig = { ...config, combat: { mode: "melee" } };
  const attackerResults = Object.fromEntries(getRequiredMonsterTestScenarios(attackerConfig).map((id) => [id, true]));
  const lc = advanceToReadyForConfig(attackerConfig);
  assert.throws(() => transitionMonsterStage(lc, "passed-test", { config: attackerConfig }), { code: "TEST_RECORD_REQUIRED" });
  const failing = createTestRecord({ config: attackerConfig, results: { ...attackerResults, attack: false } });
  assert.equal(failing.passed, false);
  assert.throws(() => transitionMonsterStage(attachTestRecord(lc, failing), "passed-test", { config: attackerConfig }), { code: "TEST_RECORD_REQUIRED" });
  const missing = createTestRecord({ config: attackerConfig, results: { idle: true } });
  assert.equal(missing.passed, false);
  const good = createTestRecord({ config: attackerConfig, results: attackerResults });
  assert.equal(isTestRecordValidFor(good, attackerConfig), true);
  const passed = transitionMonsterStage(attachTestRecord(lc, good), "passed-test", { config: attackerConfig });
  assert.equal(passed.stage, "passed-test");
});

test("a test record for different settings cannot be used", () => {
  const lc = advanceToReadyToTest();
  const record = createTestRecord({ config, results: allPass });
  const changed = { ...config, motion: { idle: { speed: 2 } } };
  assert.throws(() => transitionMonsterStage(attachTestRecord(lc, record), "passed-test", { config: changed }), { code: "TEST_RECORD_REQUIRED" });
});

test("editing after passing invalidates the test and returns to ready-to-test", () => {
  let lc = attachTestRecord(advanceToReadyToTest(), createTestRecord({ config, results: allPass }));
  lc = transitionMonsterStage(lc, "passed-test", { config });
  lc = transitionMonsterStage(lc, "ready-to-publish", { config });
  assert.equal(applyConfigChange(lc, config).stage, "ready-to-publish");
  const edited = applyConfigChange(lc, { ...config, sounds: [{ id: "x" }] });
  assert.equal(edited.stage, "ready-to-test");
  assert.equal(edited.testRecord, null);
  assert.throws(() => transitionMonsterStage(edited, "ready-to-publish", { config }), { code: "TRANSITION_NOT_ALLOWED" });
});

test("full path reaches published only through every stage; published is terminal", () => {
  let lc = attachTestRecord(advanceToReadyToTest(), createTestRecord({ config, results: allPass }));
  for (const stage of ["passed-test", "ready-to-publish", "published"]) lc = transitionMonsterStage(lc, stage, { config });
  assert.equal(lc.stage, "published");
  assert.equal(legacyStatusForStage(lc.stage), "published");
  assert.equal(applyConfigChange(lc, { changed: true }).stage, "published");
  assert.throws(() => transitionMonsterStage(lc, "draft", { config }), { code: "TRANSITION_NOT_ALLOWED" });
});

test("ready-to-publish cannot be reached with a forged record for other settings", () => {
  const lc = advanceToReadyToTest();
  const forged = { passed: true, configHash: "0".repeat(14), scenarios: REQUIRED_TEST_SCENARIOS.map((id) => ({ id, ok: true })) };
  assert.throws(() => transitionMonsterStage(attachTestRecord(lc, forged), "passed-test", { config }), { code: "TEST_RECORD_REQUIRED" });
});


test("configured monster events expand the required live-arena scenarios in executable order", () => {
  const config = {
    singleImageProfile: { jump: true },
    monsterBehavior: {
      attacks: [{ id: "primary", kind: "projectile", enabled: true }],
      events: {
        spawn: { enabled: true, steps: [{ kind: "motion" }] },
        run: { enabled: true, steps: [{ kind: "motion" }] },
        land: { enabled: true, steps: [{ kind: "motion" }] },
        "projectile-impact": { enabled: true, steps: [{ kind: "fx" }] },
        "hurt-heavy": { enabled: true, steps: [{ kind: "fx" }] },
        explosion: { enabled: true, steps: [{ kind: "fx" }] },
        "status-burn": { enabled: true, steps: [{ kind: "fx" }] }
      }
    }
  };
  const required = getRequiredMonsterTestScenarios(config);
  assert.deepEqual(required, ["idle", "walk", "spawn", "run", "jump", "land", "attack", "projectile", "projectile-impact", "hurt", "hurt-heavy", "explosion", "status-burn", "death"]);
  const results = Object.fromEntries(required.map((id) => [id, true]));
  const record = createTestRecord({ config, results });
  assert.equal(record.passed, true);
  assert.deepEqual(record.requiredScenarios, required);
  assert.equal(createTestRecord({ config, results: { ...results, "projectile-impact": false } }).passed, false);
});

test("jump and landing are not mandatory when the single-image jump option is disabled", () => {
  const required = getRequiredMonsterTestScenarios({
    singleImageProfile: { jump: false },
    monsterBehavior: { events: { land: { enabled: true, steps: [{ kind: "motion" }] } } }
  });
  assert.equal(required.includes("jump"), false);
  assert.equal(required.includes("land"), false);
});


test("non-attacking monsters are not blocked by an attack scenario", () => {
  const required = getRequiredMonsterTestScenarios({
    singleImageProfile: { jump: false },
    monsterBehavior: { attacks: [{ id: "primary", kind: "melee", enabled: false }], events: {} },
    combat: { mode: "melee" }
  });
  assert.equal(required.includes("attack"), false);
  assert.deepEqual(required, ["idle", "walk", "hurt", "death"]);
});


test("FX profile edits invalidate monster lifecycle readiness against the updated production config", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const routePath = fileURLToPath(new URL("../app/api/studio/assets/route.js", import.meta.url));
  const route = await readFile(routePath, "utf8");
  assert.match(route, /function invalidateMonsterLifecycleAfterFxChange\(asset,updated\)/);
  assert.match(route, /updated=invalidateMonsterLifecycleAfterFxChange\(asset,updated\)/);
  assert.match(route, /const lifecycle=prior\.stage==="published"\s*\?createMonsterLifecycle\(\{stage:"draft"\}\)\s*:applyConfigChange\(prior,config\)/);
  assert.match(route, /configHash:computeMonsterConfigHash\(config\)/);
  assert.match(route, /releaseRequest:null,[\s\S]*?publishedAt:null,[\s\S]*?testingAt:null/);
  assert.match(route, /isTestRecordValidFor\(asset\.monsterProductionProfile\?\.lifecycle\?\.testRecord,monsterProductionConfig\(asset\)\)/);
  assert.match(route, /operation==="begin-test-session"/);
  assert.match(route, /sessionId=randomUUID\(\)/);
  assert.match(route, /activeSession\.configHash!==configHash/);
  assert.match(route, /body\.sessionId!==activeSession\.id\|\|activeSession\.configHash!==configHash/);
  assert.match(route, /activeTestSession:null/);
  assert.match(route, /asset\.type==="monster"&&\(operation==="restore"\|\|operation==="archive"\)[\s\S]*?lifecycle:createMonsterLifecycle\(\{stage:"draft"\}\),activeTestSession:null,configHash:null/);
  assert.match(route, /asset\.status!=="testing"\|\|lifecycle\.stage!=="ready-to-test"/);
  assert.match(route, /asset\.status==="approved"&&asset\.monsterProductionProfile\?\.lifecycle\?\.stage==="ready-to-publish"/);
  assert.ok(route.includes('asset.type==="plant"&&plantReady'));
  assert.ok(route.includes('asset.type==="plant"&&!plantReady'));
  assert.ok(route.includes("PLANT_TEST_REQUIRED"));
  assert.equal((route.match(/invalidateMonsterLifecycleAfterFxChange\(asset,updated\)/g) || []).length >= 5, true);
  assert.match(route, /const config=monsterProductionConfig\(updated\)/);
  assert.match(route, /function monsterProductionConfig\(asset\)\{return createMonsterProductionConfig\(asset\);\}/);
  const lifecyclePath = fileURLToPath(new URL("../game/studio/monsterLifecycle.mjs", import.meta.url));
  const lifecycleSource = await readFile(lifecyclePath, "utf8");
  assert.match(lifecycleSource, /export function createMonsterProductionConfig\(asset = \{\}\)/);
  for (const field of ["effects", "effectAnchors", "projectileImpactAnchor", "flipX", "atlasAudioAssets", "atlasAudioCues"]) assert.ok(lifecycleSource.includes(field + ":"));
  const readinessPath = fileURLToPath(new URL("../game/studio/assetReadiness.mjs", import.meta.url));
  const readinessSource = await readFile(readinessPath, "utf8");
  assert.match(readinessSource, /createMonsterProductionConfig\(\{ \.\.\.asset, monsterBehavior: behavior \}\)/);
  const releasePath = fileURLToPath(new URL("../game/studio/releaseLifecycle.mjs", import.meta.url));
  const releaseSource = await readFile(releasePath, "utf8");
  assert.match(releaseSource, /const config = createMonsterProductionConfig\(asset\)/);
  const arenaPath = fileURLToPath(new URL("../app/studio/single-image/MonsterTestArena.jsx", import.meta.url));
  const arena = await readFile(arenaPath, "utf8");
  assert.match(arena, /event\.source!==frame\.contentWindow/);
  assert.match(arena, /if\(data\.assetId!==asset\.id\|\|data\.sessionId!==sessionId\)return/);
  assert.match(arena, /fxProfile:asset\?\.fxProfile\|\|null/);
  assert.match(arena, /testSession=\"\+encodeURIComponent\(sessionId\)/);
  assert.match(arena, /postMessage\(\{type:"farm-monster-test-command",assetId:asset\.id,sessionId,command:actualCommand\}/);
  assert.match(arena, /operation==="record-test"\?\{sessionId\}:\{\}/);
  assert.match(arena, /configHash\+\":\"\+sessionId/);
  const battlePath = fileURLToPath(new URL("../game/scenes/BattleScene.js", import.meta.url));
  const battle = await readFile(battlePath, "utf8");
  assert.match(battle, /event\.data\?\.sessionId\s*!==\s*this\.studioMonsterTestSessionId/);
  assert.match(battle, /sessionId: this\.studioMonsterTestSessionId/);
  assert.match(battle, /!monster\.alive\s*&&\s*action\.state\s*!==\s*"death"/);
  const spawnEventAt = battle.indexOf('this.emitMonsterEvent(monsterRecord, "spawn")');
  assert.ok(spawnEventAt >= 0);
  assert.equal(battle.slice(spawnEventAt, spawnEventAt + 500).includes('recordStudioMonsterTestScenario(monsterRecord, "idle")'), false);
  assert.match(battle, /if \(command === "idle"\) \{ resetMovementTestPosition\(\); monster\.speed = 0; this\.emitMonsterEvent\(monster, "idle"\); \}/);
  assert.match(battle, /monster\.singleImageStatus = \"\"; monster\.singleImageStatusUntil = 0; monster\.eventMotion = null/);
  assert.match(battle, /monster\.testArenaRunRequested = false; monster\.testArenaSuppressAttacks = true/);
  assert.match(battle, /monster\.testArenaSuppressAttacks \? null : selectLaneBlocker/);
  assert.match(battle, /resetMovementTestPosition\(\); monster\.testArenaSuppressAttacks = false/);
  assert.match(battle, /command === "hurt"\) \{ resetMovementTestPosition\(\); this\.applyMonsterDamage/);
  assert.match(battle, /command === "walk"\) \{ resetMovementTestPosition\(\); monster\.speed = walkSpeed/);
  assert.match(battle, /command === "run"\) \{ resetMovementTestPosition\(\); monster\.speed = runSpeed/);
  assert.match(battle, /const runThreshold = Math\.max\(12, \(Number\(monster\.combatProfile\?\.maxSpeed\) \|\| 30\) \* 0\.6\)/);
  assert.match(battle, /if \(command !== "run"\) monster\.testArenaRunRequested = false/);
  assert.match(battle, /const walkSpeed = Math\.max\(1, Math\.min\(baseSpeed, runThreshold \* 0\.5\)\)/);
  assert.match(battle, /const runSpeed = Math\.max\(baseSpeed \* 1\.5, runThreshold \* 1\.25\)/);
  assert.match(battle, /const isRunMovement = movementSpeed >= Math\.max\(12, \(Number\(monster\.combatProfile\?\.maxSpeed\) \|\| 30\) \* 0\.6\)/);
  assert.match(battle, /else \{\s*this\.recordStudioMonsterTestScenario\(monster, "walk"\);\s*\}/);
  assert.match(battle, /resolveSingleImageMonsterAuthoredMotion\(\{eventMotion:monster\.eventMotion,resolvedVisualState,statusHasPriority,alive:monster\.alive,now,jumpEnabled:isSingleImageMonsterJumpEnabled\(profile\)\}\)/);
  assert.match(battle, /fxProfile: monster\?\.studioMonster\?\.fxProfile \|\| null/);
  assert.match(battle, /isSingleImageMonsterJumpEnabled\(singleImageProfile\)/);
  assert.doesNotMatch(battle, /singleImageProfile\.jump === true \|\| jumpEventEnabled/);
    assert.match(battle, /const genericCommand = event\.data\?\.type === "farm-studio-test-command" && event\.data\?\.entityType === "monster"/);
    assert.match(battle, /const legacyCommand = event\.data\?\.type === "farm-monster-test-command"/);
    assert.match(battle, /event\.source !== window\.parent \|\| event\.origin !== window\.location\.origin/);
    assert.match(battle, /event\.data\?\.assetId !== this\.studioMonsterTestId \|\| event\.data\?\.sessionId !== this\.studioMonsterTestSessionId/);
});

test("arena readiness is built from server-recorded scenario observations, never client result booleans", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const routePath = fileURLToPath(new URL("../app/api/studio/assets/route.js", import.meta.url));
  const arenaPath = fileURLToPath(new URL("../app/studio/single-image/MonsterTestArena.jsx", import.meta.url));
  const route = await readFile(routePath, "utf8");
  const arena = await readFile(arenaPath, "utf8");
  assert.match(route, /operation==="record-test-scenario"/);
  assert.match(route, /observedScenarios:\[\]/);
  assert.match(route, /activeSession\.observedScenarios/);
  assert.match(route, /const results=Object\.fromEntries\(requiredScenarios\.map\(scenario=>\[scenario,observedScenarios\.has\(scenario\)\]\)\)/);
  assert.equal(route.includes("createTestRecord({config,results:body.results})"), false);
  assert.match(arena, /operation:"record-test-scenario",sessionId,scenario/);
  assert.match(arena, /onClick=\{\(\)=>action\("record-test"\)\}/);
  assert.equal(arena.includes("results:Object.fromEntries(required.map"), false);
});

test("a monster passing test with the canonical production config remains publishable after merge", () => {
  const behavior = {
    attacks: [{ id: "primary", kind: "melee", enabled: true }],
    events: { idle: { enabled: true, steps: [{ id: "idle-motion", kind: "motion", state: "idle", atMs: 0 }] } }
  };
  const asset = {
    id: "cave-scout", type: "monster", status: "approved",
    path: "/assets/monsters/cave-scout.png",
    singleImageProfile: { enabled: true, jump: false },
    monsterProfile: { baseArchetype: "standard" },
    combat: { mode: "melee", hp: 120, damage: 20 },
    monsterBehavior: behavior,
    stateAnimations: { idle: { path: "/assets/monsters/cave-scout-idle.png" } },
    fxProfile: { version: 1, profile: { move: { enabled: true } } },
    effects: ["leaf-burst"],
    effectAnchors: { hit: { x: 0.5, y: 0.5 } },
    projectileImpactAnchor: { x: 0.5, y: 0.5 },
    flipX: true,
    releaseRequest: { number: 777, operation: "publish" }
  };
  const config = createMonsterProductionConfig(asset);
  const required = getRequiredMonsterTestScenarios(config);
  const record = createTestRecord({ config, results: Object.fromEntries(required.map((id) => [id, true])) });
  asset.monsterProductionProfile = {
    version: 3, behavior,
    configHash: computeMonsterConfigHash(config),
    lifecycle: { version: 1, stage: "ready-to-publish", testRecord: record }
  };
  const released = resolveStudioReleaseAsset(asset, { merged: true, mergedAt: "2026-12-02T03:20:00.000Z" });
  assert.equal(released.status, "published");
  assert.equal(released.productionReleaseBlocked, false);
  assert.equal(released.monsterProductionProfile.lifecycle.stage, "published");
});


test("custom enabled status motions and landing motions require their real arena scenarios", () => {
  const required = getRequiredMonsterTestScenarios({
    singleImageProfile: {
      jump: true,
      states: { burn: true, freeze: false, poison: true, "electric-shock": true, "stun-stars": true, explosion: true, land: true },
      stateMotionOverrides: {
        burn: { sway: 12 },
        freeze: { sway: 0.5 },
        poison: { speed: 5 },
        "electric-shock": { speed: 20 },
        "stun-stars": { sway: 18 },
        explosion: { pop: 0.8 },
        land: { squashX: 0.2 }
      }
    },
    monsterBehavior: { attacks: [], events: {} }
  });
  assert.ok(required.includes("status-burn"));
  assert.equal(required.includes("status-freeze"), false);
  assert.ok(required.includes("status-poison"));
  assert.ok(required.includes("status-electric-shock"));
  assert.ok(required.includes("status-stun-stars"));
  assert.ok(required.includes("explosion"));
  assert.ok(required.includes("land"));
});


test("all enabled canonical status effects require arena scenarios including permanent effects", () => {
  const required = getRequiredMonsterTestScenarios({
    monsterStatusEffects: { effects: {
      hypno: { enabled: true, durationMs: 0, stateId: "hypno" },
      mine: { enabled: true, durationMs: 1100, stateId: "mine" },
      burn: { enabled: false, durationMs: 3500, stateId: "burn" }
    } }
  });
  assert.ok(required.includes("status-effect-hypno"));
  assert.ok(required.includes("status-effect-mine"));
  assert.equal(required.includes("status-effect-burn"), false);
});

test("authored attack events and motion overrides require an attack arena scenario even with an empty attack list", () => {
  const configuredEvent = getRequiredMonsterTestScenarios({
    singleImageProfile: { states: { attack: true } },
    monsterBehavior: { attacks: [], events: { attack: { enabled: true, steps: [{ kind: "motion", state: "attack" }] } } }
  });
  assert.ok(configuredEvent.includes("attack"));
  const customMotion = getRequiredMonsterTestScenarios({
    singleImageProfile: { states: { attack: true }, stateMotionOverrides: { attack: { duration: 640, lean: 18 } } },
    monsterBehavior: { attacks: [], events: {} }
  });
  assert.ok(customMotion.includes("attack"));
  const disabledAttack = getRequiredMonsterTestScenarios({
    singleImageProfile: { states: { attack: true } },
    monsterBehavior: { attacks: [], events: { attack: { enabled: false, steps: [{ kind: "motion", state: "attack" }] } } }
  });
  assert.equal(disabledAttack.includes("attack"), false);
});

test("readiness matches runtime defaults while allowing explicit monsters with no attacks", () => {
  const legacyDefault = getRequiredMonsterTestScenarios({
    singleImageProfile: { jump: false },
    monsterBehavior: { events: {} },
    combat: { mode: "melee" }
  });
  assert.ok(legacyDefault.includes("attack"));
  const explicitNone = getRequiredMonsterTestScenarios({
    singleImageProfile: { jump: false },
    monsterBehavior: { attacks: [], events: {} }
  });
  assert.equal(explicitNone.includes("attack"), false);
  const explicitlyDisabled = getRequiredMonsterTestScenarios({
    singleImageProfile: { jump: false },
    monsterBehavior: { attacks: [{ id: "primary", kind: "melee", enabled: false }], events: {} }
  });
  assert.equal(explicitlyDisabled.includes("attack"), false);
});



test("Atlas audio files and cue edits invalidate a monster test record", () => {
  const base = {
    type: "monster",
    path: "/assets/monsters/m004.png",
    atlasFormat: "phaser",
    atlasFrameConfig: { frameWidth: 128, frameHeight: 128 },
    atlasAnimations: { walk: { start: 0, end: 5 } },
    atlasAudioAssets: { walk: ["atlas-m004-walk-a1"] },
    atlasAudioCues: [{ assetId: "atlas-m004-walk-a1", state: "walk", frameIndex: 2, atMs: 180 }]
  };
  const config = createMonsterProductionConfig(base);
  const record = createTestRecord({ config, results: Object.fromEntries(getRequiredMonsterTestScenarios(config).map((id) => [id, true])) });
  assert.equal(isTestRecordValidFor(record, config), true);

  const changedAudioFile = createMonsterProductionConfig({
    ...base,
    atlasAudioAssets: { walk: ["atlas-m004-walk-b2"] },
    atlasAudioCues: [{ assetId: "atlas-m004-walk-b2", state: "walk", frameIndex: 2, atMs: 180 }]
  });
  assert.notEqual(computeMonsterConfigHash(config), computeMonsterConfigHash(changedAudioFile));
  assert.equal(isTestRecordValidFor(record, changedAudioFile), false);

  const changedCue = createMonsterProductionConfig({
    ...base,
    atlasAudioCues: [{ assetId: "atlas-m004-walk-a1", state: "walk", frameIndex: 4, atMs: 360 }]
  });
  assert.notEqual(computeMonsterConfigHash(config), computeMonsterConfigHash(changedCue));
  assert.equal(isTestRecordValidFor(record, changedCue), false);
});


test("required monster scenarios include production-profile behavior and canonical status-effect bindings", () => {
  const required = getRequiredMonsterTestScenarios({
    monsterProductionProfile: {
      behavior: { attacks: [], events: { jump: { enabled: true, steps: [{ kind: "motion", state: "jump" }] } } },
      monsterStatusEffects: { effects: { hypno: { enabled: true, durationMs: 0, stateId: "hypno" } } }
    },
    singleImageProfile: { jump: false },
    monsterBehavior: { attacks: [], events: {} }
  });
  assert.ok(required.includes("jump"));
  assert.ok(required.includes("status-effect-hypno"));
});


test("required monster scenarios resolve production-profile behavior and status effects", () => {
  const required = getRequiredMonsterTestScenarios({
    monsterProductionProfile: {
      behavior: { attacks: [], events: { jump: { enabled: true, steps: [{ kind: "motion", state: "jump" }] } } },
      monsterStatusEffects: { effects: { hypno: { enabled: true, durationMs: 0, stateId: "hypno" } } }
    },
    singleImageProfile: { jump: false },
    monsterBehavior: { attacks: [], events: {} }
  });
  assert.ok(required.includes("jump"));
  assert.ok(required.includes("status-effect-hypno"));
});
