import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStageEncounterConfig, validateStageEncounterConfig } from "../game/studio/stageEncounterConfig.mjs";
import committedConfig from "../game/data/stageEncounterConfig.json" with { type: "json" };

function validConfig(overrides = {}) {
  return {
    version: 1,
    stages: {
      1: {
        monsters: [{
          key: "scout-wave-one",
          id: "cave-scout",
          count: 2,
          wave: 1,
          spawnIntervalMs: 1800,
          firstSpawnDelayMs: 0,
          hpMultiplier: 1,
          speedMultiplier: 1,
          damageMultiplier: 1,
          attackIntervalMultiplier: 1,
          enabled: true
        }],
        plants: [{ id: "thorn-plant", count: 3, visible: true, enabled: true, unlocked: true }],
        background: "/assets/backgrounds/farm-battlefield-clean.svg",
        published: false,
        monstersConfigured: true,
        plantsConfigured: true,
        ...overrides
      }
    }
  };
}

test("the canonical stage schema preserves complete valid authored configurations", () => {
  const config = validConfig();
  const migrated = { ...config, schemaVersion: "1.0" };
  assert.deepEqual(validateStageEncounterConfig(config), migrated);
  assert.deepEqual(normalizeStageEncounterConfig(config), migrated);
  assert.equal(Object.hasOwn(config, "schemaVersion"), false, "migration must not mutate the caller document");
});

test("the canonical stage schema declares its schema version and accepts the current authored configuration", () => {
  assert.equal(committedConfig.schemaVersion, "1.0");
  assert.deepEqual(validateStageEncounterConfig(committedConfig), committedConfig);
});

test("the stage schema rejects invalid or non-canonical stage IDs and unknown fields", () => {
  assert.throws(() => validateStageEncounterConfig({
    version: 1,
    stages: { 1: validConfig().stages[1], 101: validConfig().stages[1] }
  }), /Stage IDs must be integers/);
  assert.throws(() => validateStageEncounterConfig({
    ...validConfig(),
    silentlyRepaired: true
  }), /unknown field silentlyRepaired/);
  assert.throws(() => validateStageEncounterConfig({
    version: 1,
    stages: { 1: { ...validConfig().stages[1], fallback: true } }
  }), /unknown field fallback/);
});

test("the stage schema rejects malformed roster entries instead of dropping or defaulting them", () => {
  for (const monster of [
    { id: "cave-scout", count: 0, wave: 1 },
    { id: "cave-scout", count: 1, wave: 6 },
    { id: "cave-scout", count: 1, wave: 1, hpMultiplier: 99 },
    { id: "cave-scout", count: 1, wave: 1, customField: true },
    null
  ]) {
    assert.throws(() => validateStageEncounterConfig(validConfig({ monsters: [monster] })));
  }
  assert.throws(() => validateStageEncounterConfig(validConfig({ plants: [null] })), /must be an object/);
  assert.throws(() => validateStageEncounterConfig(validConfig({
    plants: [{ id: "thorn-plant", count: 1, visible: "yes" }]
  })), /visible must be a boolean/);
});

test("normalization cannot repair missing, malformed, or invalid configuration data", () => {
  const malformed = validConfig({ monsters: [{ id: "cave-scout", wave: 1 }] });
  const snapshot = structuredClone(malformed);
  assert.throws(() => normalizeStageEncounterConfig(malformed), /count is invalid/);
  assert.deepEqual(malformed, snapshot);
  assert.throws(() => normalizeStageEncounterConfig({ version: 1, stages: {} }), /at least one stage/);
});
