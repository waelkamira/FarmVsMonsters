const STAGE_ID_PATTERN = /^(?:[1-9]|[1-9][0-9]|100)$/;
const ASSET_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const integerInRange = (value, min, max) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const optionalBoolean = (value, label) => {
  if (value !== undefined && typeof value !== "boolean") throw new TypeError(label + " must be a boolean.");
};
const optionalNumberInRange = (value, label, min, max) => {
  if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)) {
    throw new TypeError(label + " is outside the allowed range.");
  }
};

export function normalizeStageEncounterConfig(value) {
  const source = isObject(value) ? value : { version: 1, stages: {} };
  const stages = {};
  for (const [rawStage, raw] of Object.entries(isObject(source.stages) ? source.stages : {})) {
    if (!STAGE_ID_PATTERN.test(rawStage) || !isObject(raw)) continue;
    const stage = String(Number(rawStage));
    const maxWave = stage === "1" ? 5 : 10;
    const monsters = Array.isArray(raw.monsters) ? raw.monsters.map((item, index) => {
      if (!isObject(item)) return null;
      return {
        key: typeof item.key === "string" && item.key ? item.key : String(item.id || "monster") + "-" + (item.wave || 1) + "-" + index,
        id: typeof item.id === "string" ? item.id.trim().toLowerCase() : "",
        count: integerInRange(item.count, 1, 500) ? item.count : 1,
        wave: integerInRange(item.wave, 1, maxWave) ? item.wave : 1,
        spawnIntervalMs: integerInRange(item.spawnIntervalMs, 100, 60000) ? item.spawnIntervalMs : 1800,
        firstSpawnDelayMs: integerInRange(item.firstSpawnDelayMs, 0, 120000) ? item.firstSpawnDelayMs : 0,
        hpMultiplier: typeof item.hpMultiplier === "number" && item.hpMultiplier >= 0.1 && item.hpMultiplier <= 10 ? item.hpMultiplier : 1,
        speedMultiplier: typeof item.speedMultiplier === "number" && item.speedMultiplier >= 0.1 && item.speedMultiplier <= 5 ? item.speedMultiplier : 1,
        damageMultiplier: typeof item.damageMultiplier === "number" && item.damageMultiplier >= 0.1 && item.damageMultiplier <= 10 ? item.damageMultiplier : 1,
        attackIntervalMultiplier: typeof item.attackIntervalMultiplier === "number" && item.attackIntervalMultiplier >= 0.1 && item.attackIntervalMultiplier <= 10 ? item.attackIntervalMultiplier : 1,
        enabled: item.enabled !== false
      };
    }).filter(item => item && ASSET_ID_PATTERN.test(item.id)) : [];
    const plants = Array.isArray(raw.plants) ? raw.plants.map(item => {
      if (!isObject(item) || typeof item.id !== "string") return null;
      const visible = item.visible !== false && item.enabled !== false;
      return {
        id: item.id.trim().toLowerCase(),
        count: integerInRange(item.count, 1, 500) ? item.count : 1,
        visible,
        enabled: visible,
        unlocked: item.unlocked !== false
      };
    }).filter(item => item && ASSET_ID_PATTERN.test(item.id)) : [];
    const background = typeof raw.background === "string" &&
      /^\/assets\/backgrounds\/[a-z0-9._-]+\.(?:png|jpe?g|webp|svg)$/i.test(raw.background)
      ? raw.background : "/assets/backgrounds/farm-battlefield-clean.svg";
    stages[stage] = {
      monsters,
      plants,
      background,
      published: raw.published === true,
      monstersConfigured: raw.monstersConfigured === true,
      plantsConfigured: raw.plantsConfigured === true
    };
  }
  if (!stages["1"]) {
    stages["1"] = { monsters: [], plants: [], background: "/assets/backgrounds/farm-battlefield-clean.svg", published: false, monstersConfigured: true, plantsConfigured: true };
  }
  return { version: 1, stages };
}

export function validateStageEncounterConfig(value) {
  if (!isObject(value)) throw new TypeError("Stage configuration must be a JSON object.");
  if (value.version !== 1) throw new TypeError("Unsupported stage configuration version.");
  if (!isObject(value.stages)) throw new TypeError("Stage configuration stages must be an object.");
  const stageKeys = Object.keys(value.stages);
  if (stageKeys.length < 1) throw new TypeError("Stage configuration must contain at least one stage.");
  if (!Object.prototype.hasOwnProperty.call(value.stages, "1")) throw new TypeError("Stage configuration must include stage 1.");

  for (const [rawStage, stage] of Object.entries(value.stages)) {
    if (!STAGE_ID_PATTERN.test(rawStage)) throw new TypeError("Stage IDs must be integers from 1 through 100.");
    if (!isObject(stage)) throw new TypeError("Stage " + rawStage + " must be an object.");
    if (!Array.isArray(stage.monsters) || !Array.isArray(stage.plants)) {
      throw new TypeError("Stage " + rawStage + " must contain monster and plant arrays.");
    }
    optionalBoolean(stage.published, "Stage " + rawStage + ".published");
    optionalBoolean(stage.monstersConfigured, "Stage " + rawStage + ".monstersConfigured");
    optionalBoolean(stage.plantsConfigured, "Stage " + rawStage + ".plantsConfigured");
    if (typeof stage.background !== "string" ||
      !/^\/assets\/backgrounds\/[a-z0-9._-]+\.(?:png|jpe?g|webp|svg)$/i.test(stage.background)) {
      throw new TypeError("Stage " + rawStage + " has an invalid background path.");
    }
    const maxWave = rawStage === "1" ? 5 : 10;
    for (let index = 0; index < stage.monsters.length; index++) {
      const item = stage.monsters[index];
      const label = "Stage " + rawStage + " monster " + index;
      if (!isObject(item)) throw new TypeError(label + " must be an object.");
      if (typeof item.id !== "string" || !ASSET_ID_PATTERN.test(item.id.trim().toLowerCase())) throw new TypeError(label + " has an invalid id.");
      if (!integerInRange(item.count, 1, 500)) throw new TypeError(label + ".count is invalid.");
      if (!integerInRange(item.wave, 1, maxWave)) throw new TypeError(label + ".wave is invalid.");
      if (item.spawnIntervalMs !== undefined && !integerInRange(item.spawnIntervalMs, 100, 60000)) throw new TypeError(label + ".spawnIntervalMs is invalid.");
      if (item.firstSpawnDelayMs !== undefined && !integerInRange(item.firstSpawnDelayMs, 0, 120000)) throw new TypeError(label + ".firstSpawnDelayMs is invalid.");
      optionalNumberInRange(item.hpMultiplier, label + ".hpMultiplier", 0.1, 10);
      optionalNumberInRange(item.speedMultiplier, label + ".speedMultiplier", 0.1, 5);
      optionalNumberInRange(item.damageMultiplier, label + ".damageMultiplier", 0.1, 10);
      optionalNumberInRange(item.attackIntervalMultiplier, label + ".attackIntervalMultiplier", 0.1, 10);
      optionalBoolean(item.enabled, label + ".enabled");
      if (item.key !== undefined && (typeof item.key !== "string" || item.key.length < 1 || item.key.length > 128)) {
        throw new TypeError(label + ".key is invalid.");
      }
    }
    for (let index = 0; index < stage.plants.length; index++) {
      const item = stage.plants[index];
      const label = "Stage " + rawStage + " plant " + index;
      if (!isObject(item)) throw new TypeError(label + " must be an object.");
      if (typeof item.id !== "string" || !ASSET_ID_PATTERN.test(item.id.trim().toLowerCase())) throw new TypeError(label + " has an invalid id.");
      if (!integerInRange(item.count, 1, 500)) throw new TypeError(label + ".count is invalid.");
      optionalBoolean(item.visible, label + ".visible");
      optionalBoolean(item.enabled, label + ".enabled");
      optionalBoolean(item.unlocked, label + ".unlocked");
    }
  }
  return normalizeStageEncounterConfig(value);
}
