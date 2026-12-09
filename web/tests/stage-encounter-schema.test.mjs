import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStageEncounterConfig, validateStageEncounterConfig } from "../game/studio/stageEncounterConfig.mjs";
import { createStageMonsterEntry, removePlantOnlyFieldsFromMonsterEntries } from "../game/studio/stageRosterInput.mjs";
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
  assert.deepEqual(validateStageEncounterConfig(config), config);
  assert.deepEqual(normalizeStageEncounterConfig(config), config);
});

test("the stage roster creates monster entries accepted by the canonical schema", () => {
  const entry = createStageMonsterEntry({
    key: "atlas-wave-one",
    id: "2-atlas",
    count: 1,
    wave: 1,
    spawnIntervalMs: 5000,
    firstSpawnDelayMs: 0,
    hpMultiplier: 1,
    speedMultiplier: 1,
    damageMultiplier: 1,
    attackIntervalMultiplier: 1
  });
  assert.deepEqual(validateStageEncounterConfig(validConfig({ monsters: [entry] })).stages["1"].monsters[0], entry);
  assert.equal(Object.hasOwn(entry, "visible"), false);
  assert.equal(Object.hasOwn(entry, "unlocked"), false);
});

test("the stage save repair preserves a failed local monster draft and removes only plant-only flags", () => {
  const entry = createStageMonsterEntry({
    key: "atlas-wave-one",
    id: "2-atlas",
    count: 1,
    wave: 1,
    spawnIntervalMs: 5000,
    firstSpawnDelayMs: 0,
    hpMultiplier: 1,
    speedMultiplier: 1,
    damageMultiplier: 1,
    attackIntervalMultiplier: 1
  });
  const legacyEntry = { ...entry, visible: true, unlocked: true };
  const draft = validConfig({ monsters: [legacyEntry] });
  const repaired = removePlantOnlyFieldsFromMonsterEntries(draft);
  assert.equal(repaired.changed, true);
  assert.deepEqual(repaired.config.stages["1"].monsters[0], entry);
  assert.deepEqual(validateStageEncounterConfig(repaired.config).stages["1"].monsters[0], entry);
  assert.deepEqual(draft.stages["1"].monsters[0], legacyEntry);
});

test("the canonical stage schema accepts the current authored stage configuration", () => {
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
