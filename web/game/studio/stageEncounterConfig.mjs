const STAGE_ID_PATTERN = /^(?:[1-9]|[1-9][0-9]|100)$/;
const ASSET_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BACKGROUND_PATH_PATTERN = /^\/assets\/backgrounds\/[a-z0-9._-]+\.(?:png|jpe?g|webp|svg)$/i;

export const STAGE_FIELDS = Object.freeze(["monsters", "plants", "farmerId", "background", "published", "monstersConfigured", "plantsConfigured"]);
export const MONSTER_FIELDS = Object.freeze([
  "key", "id", "count", "wave", "spawnIntervalMs", "firstSpawnDelayMs", "hpMultiplier",
  "speedMultiplier", "damageMultiplier", "attackIntervalMultiplier", "enabled"
]);
export const PLANT_FIELDS = Object.freeze(["id", "count", "visible", "enabled", "unlocked", "hpMultiplier", "damageMultiplier", "attackCountMultiplier", "attackIntervalMultiplier", "energyCostMultiplier", "cooldownMultiplier", "rangeMultiplier", "rangeStageBonus", "projectileSpeedMultiplier", "energyAmountMultiplier", "energyIntervalMultiplier"]);
const STAGE_FIELD_SET = new Set(STAGE_FIELDS);
const MONSTER_FIELD_SET = new Set(MONSTER_FIELDS);
const PLANT_FIELD_SET = new Set(PLANT_FIELDS);

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
export const STAGE_CONFIG_SCHEMA_VERSION = "1.0";

export function migrateStageEncounterConfig(input) {
  if (!isObject(input)) throw new TypeError("Stage configuration must be a JSON object.");
  if (input.version !== 1) throw new TypeError("Unsupported stage configuration version.");
  if (input.schemaVersion === undefined) return { ...input, schemaVersion: STAGE_CONFIG_SCHEMA_VERSION };
  if (input.schemaVersion !== STAGE_CONFIG_SCHEMA_VERSION) throw new TypeError("Unsupported stage configuration schema version.");
  return input;
}
const integerInRange = (value, min, max) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const numberInRange = (value, min, max) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

function assertKnownFields(value, allowed, label) {
  for (const field of Object.keys(value)) {
    if (!allowed.has(field)) {
      const error = new TypeError(label + " contains unknown field " + field + ".");
      error.code = "UNKNOWN_FIELD";
      error.path = label + "." + field;
      throw error;
    }
  }
}

function optionalBoolean(value, label) {
  if (value !== undefined && typeof value !== "boolean") {
    throw new TypeError(label + " must be a boolean.");
  }
}

function optionalNumberInRange(value, label, min, max) {
  if (value !== undefined && !numberInRange(value, min, max)) {
    throw new TypeError(label + " is outside the allowed range.");
  }
}

function validateStageEncounterConfig(input) {
  const value = migrateStageEncounterConfig(input);
  assertKnownFields(value, new Set(["version", "schemaVersion", "stages"]), "Stage configuration");
  if (value.version !== 1 || value.schemaVersion !== STAGE_CONFIG_SCHEMA_VERSION) throw new TypeError("Unsupported stage configuration version.");
  if (!isObject(value.stages)) throw new TypeError("Stage configuration stages must be an object.");
  const stageKeys = Object.keys(value.stages);
  if (stageKeys.length < 1) throw new TypeError("Stage configuration must contain at least one stage.");
  if (!Object.prototype.hasOwnProperty.call(value.stages, "1")) throw new TypeError("Stage configuration must include stage 1.");

  for (const [stageId, stage] of Object.entries(value.stages)) {
    if (!STAGE_ID_PATTERN.test(stageId)) throw new TypeError("Stage IDs must be integers from 1 through 100.");
    if (!isObject(stage)) throw new TypeError("Stage " + stageId + " must be an object.");
    assertKnownFields(stage, STAGE_FIELD_SET, "Stage " + stageId);
    if (!Array.isArray(stage.monsters) || !Array.isArray(stage.plants)) {
      throw new TypeError("Stage " + stageId + " must contain monster and plant arrays.");
    }
    if (stage.farmerId !== undefined && stage.farmerId !== null && (typeof stage.farmerId !== "string" || !ASSET_ID_PATTERN.test(stage.farmerId.trim().toLowerCase()))) throw new TypeError("Stage " + stageId + ".farmerId is invalid.");
    optionalBoolean(stage.published, "Stage " + stageId + ".published");
    optionalBoolean(stage.monstersConfigured, "Stage " + stageId + ".monstersConfigured");
    optionalBoolean(stage.plantsConfigured, "Stage " + stageId + ".plantsConfigured");
    // Legacy compatibility only: Battle HUD is the sole source of battlefield backgrounds.
    if (stage.background !== undefined && (typeof stage.background !== "string" || !BACKGROUND_PATH_PATTERN.test(stage.background))) {
      throw new TypeError("Stage " + stageId + " has an invalid legacy background path.");
    }

    const maxWave = stageId === "1" ? 5 : 10;
    const monsterKeys = new Set();
    for (let index = 0; index < stage.monsters.length; index++) {
      const item = stage.monsters[index];
      const label = "Stage " + stageId + " monster " + index;
      if (!isObject(item)) throw new TypeError(label + " must be an object.");
      assertKnownFields(item, MONSTER_FIELD_SET, label);
      if (typeof item.id !== "string" || !ASSET_ID_PATTERN.test(item.id.trim().toLowerCase())) {
        throw new TypeError(label + " has an invalid id.");
      }
      if (!integerInRange(item.count, 1, 500)) throw new TypeError(label + ".count is invalid.");
      if (!integerInRange(item.wave, 1, maxWave)) throw new TypeError(label + ".wave is invalid.");
      if (item.spawnIntervalMs !== undefined && !integerInRange(item.spawnIntervalMs, 100, 60000)) {
        throw new TypeError(label + ".spawnIntervalMs is invalid.");
      }
      if (item.firstSpawnDelayMs !== undefined && !integerInRange(item.firstSpawnDelayMs, 0, 120000)) {
        throw new TypeError(label + ".firstSpawnDelayMs is invalid.");
      }
      optionalNumberInRange(item.hpMultiplier, label + ".hpMultiplier", 0.1, 10);
      optionalNumberInRange(item.speedMultiplier, label + ".speedMultiplier", 0.1, 5);
      optionalNumberInRange(item.damageMultiplier, label + ".damageMultiplier", 0.1, 10);
      optionalNumberInRange(item.attackIntervalMultiplier, label + ".attackIntervalMultiplier", 0.1, 10);
      optionalBoolean(item.enabled, label + ".enabled");
      if (item.key !== undefined && (typeof item.key !== "string" || item.key.length < 1 || item.key.length > 128)) {
        throw new TypeError(label + ".key is invalid.");
      }
      if (item.key && monsterKeys.has(item.key)) throw new TypeError(label + ".key is duplicated.");
      if (item.key) monsterKeys.add(item.key);
    }

    for (let index = 0; index < stage.plants.length; index++) {
      const item = stage.plants[index];
      const label = "Stage " + stageId + " plant " + index;
      if (!isObject(item)) throw new TypeError(label + " must be an object.");
      assertKnownFields(item, PLANT_FIELD_SET, label);
      if (typeof item.id !== "string" || !ASSET_ID_PATTERN.test(item.id.trim().toLowerCase())) {
        throw new TypeError(label + " has an invalid id.");
      }
      if (!integerInRange(item.count, 1, 500)) throw new TypeError(label + ".count is invalid.");
      optionalBoolean(item.visible, label + ".visible");
      optionalBoolean(item.enabled, label + ".enabled");
      optionalBoolean(item.unlocked, label + ".unlocked");
      for (const field of ["hpMultiplier", "damageMultiplier", "attackCountMultiplier", "attackIntervalMultiplier", "energyCostMultiplier", "cooldownMultiplier", "rangeMultiplier", "projectileSpeedMultiplier", "energyAmountMultiplier", "energyIntervalMultiplier"]) {
        optionalNumberInRange(item[field], label + "." + field, 0.1, 10);
      }
      optionalNumberInRange(item.rangeStageBonus, label + ".rangeStageBonus", 0, 7);
    }
  }

  return {
    version: 1,
    schemaVersion: STAGE_CONFIG_SCHEMA_VERSION,
    stages: Object.fromEntries(Object.entries(value.stages).map(([stageId, stage]) => [stageId, {
      ...stage,
      ...(stage.farmerId ? { farmerId: stage.farmerId.trim().toLowerCase() } : {}),
      monsters: stage.monsters.map(item => ({
        ...item,
        id: item.id.trim().toLowerCase()
      })),
      plants: stage.plants.map(item => ({
        ...item,
        id: item.id.trim().toLowerCase()
      }))
    }]))
  };
}

export { validateStageEncounterConfig };

export function normalizeStageEncounterConfig(value) {
  return validateStageEncounterConfig(value);
}
