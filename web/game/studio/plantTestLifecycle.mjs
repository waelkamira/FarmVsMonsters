import { computeMonsterConfigHash } from "./monsterLifecycle.mjs";

export const REQUIRED_PLANT_TEST_SCENARIOS = Object.freeze([
  "spawn",
  "idle",
  "attack",
  "hit",
  "death"
]);

const CONFIG_FIELDS = Object.freeze([
  "type",
  "path",
  "rows",
  "columns",
  "frameCount",
  "width",
  "height",
  "spriteSheet",
  "combat",
  "animationProfile",
  "atlasFormat",
  "atlasFrames",
  "atlasFrameConfig",
  "atlasAnimations",
  "atlasCombat",
  "atlasAudioAssets",
  "atlasAudioCues",
  "atlasUserEdits",
  "stateAnimations",
  "animationStates",
  "rigProfile",
  "pvzRigProfile",
  "fxProfile",
  "effects",
  "effectAnchors",
  "projectileImpactAnchor",
  "flipX"
]);

export function createPlantTestConfig(asset = {}) {
  return Object.fromEntries(CONFIG_FIELDS.map((field) => [field, asset?.[field] ?? null]));
}

export function computePlantTestConfigHash(asset) {
  return computeMonsterConfigHash(createPlantTestConfig(asset));
}

export function createPlantTestRecord({ asset, sessionId, observedScenarios, now = new Date().toISOString() }) {
  const observed = new Set(Array.isArray(observedScenarios) ? observedScenarios : []);
  const requiredScenarios = [...REQUIRED_PLANT_TEST_SCENARIOS];
  const scenarios = requiredScenarios.map((id) => ({ id, ok: observed.has(id) }));
  return Object.freeze({
    version: 1,
    configHash: computePlantTestConfigHash(asset),
    sessionId: String(sessionId || ""),
    testedAt: now,
    requiredScenarios,
    scenarios: Object.freeze(scenarios),
    passed: scenarios.every((scenario) => scenario.ok)
  });
}

export function isPlantTestRecordValidFor(record, asset) {
  return Boolean(
    record && record.version === 1 && record.passed === true &&
    typeof record.sessionId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(record.sessionId) &&
    record.configHash === computePlantTestConfigHash(asset) &&
    record.requiredScenarios?.length === REQUIRED_PLANT_TEST_SCENARIOS.length &&
    REQUIRED_PLANT_TEST_SCENARIOS.every((id) =>
      record.requiredScenarios.includes(id) && record.scenarios?.some((scenario) => scenario.id === id && scenario.ok === true)
    )
  );
}
