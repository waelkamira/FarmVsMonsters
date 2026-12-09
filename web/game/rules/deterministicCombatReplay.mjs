import {
  battleBoardCoordinates,
  battleGridCellCenter,
  battleLanePoint
} from "./battlefieldGeometry.mjs";
import {
  applyHitPointsDamage,
  calculateStatusEffectDamage,
  resolveEnergyPickup,
  resolveMonsterLaneStep,
  resolvePlantPlacement,
  resolvePlantUproot,
  resolveProjectileLaneStep,
  resolveStageMonsterGroupSpawnStep,
  findNextConfiguredMonsterWave,
  selectFarmerMeleeTarget
} from "./combatSimulation.mjs";
import {
  PHASE_ONE_BOARD,
  PHASE_ONE_COMBAT_CONTRACT_VERSION,
  PHASE_ONE_ENERGY,
  PHASE_ONE_FARMER,
  PHASE_ONE_MONSTER_RENDER_BOUNDS,
  PHASE_ONE_TIMING,
  getMonsterCombatStats
} from "./phaseOneCombatContract.mjs";
import { createSeededRandom, normalizeSimulationSeed } from "./seededRandom.mjs";
import { normalizeStageEncounterConfig } from "../studio/stageEncounterConfig.mjs";
import { createStudioPlantCombatProfile } from "../studio/plantProfiles.mjs";
import {
  createStudioMonsterProfile,
  resolveStudioMonsterRuntimeProfile
} from "../studio/monsterProfiles.mjs";
import {
  isSingleImageMonsterJumpEnabled,
  resolveSingleImageMonsterJumpRandomRanges,
  resolveSingleImageMonsterJumpStep
} from "../studio/singleImageMonsterRuntime.mjs";
import {
  MONSTER_EVENT_IDS,
  normalizeMonsterBehavior
} from "../studio/monsterEventRuntime.mjs";
import {
  hydrateUniversalMonsterBehavior,
  hydrateUniversalPlantCombat,
  resolveUniversalCapabilities
} from "../studio/capabilityRuntime.mjs";
import { getProjectileTrajectoryPoint } from "../studio/projectileTrajectory.mjs";
import {
  MONSTER_STATUS_EFFECT_DEFINITIONS,
  createMonsterStatusEffectProfile,
  resolveMonsterStatusEffect,
  resolveMonsterStatusEffectId
} from "../studio/monsterStatusEffects.mjs";

export const COMBAT_REPLAY_VERSION = 1;
export const COMBAT_SIMULATION_STEP_MS = 50;

const MAX_REPLAY_BYTES = 2 * 1024 * 1024;
const MAX_REPLAY_EVENTS = 20000;
const MAX_DURATION_MS = 60 * 60 * 1000;
const FARMER_PLANT_DURATION_MS = PHASE_ONE_FARMER.plantingAnimationDurationMs;
const approvedSnapshots = new WeakSet();
const RESOURCE_PATH_PATTERN = /^\/assets\/[a-z0-9._/-]+\.(?:png|jpe?g|webp|svg|json|wav|ogg)$/i;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA_PATTERN = /^[a-f0-9]{40}$/i;
const PLANT_FIELDS = new Set([
  "id", "status", "combat", "effects", "attackDurationMs", "impactDelayMs",
  "visualWidthPx", "visualHeightPx", "biteReach", "statusEffects"
]);
const MONSTER_FIELDS = new Set([
  "id", "status", "monsterProfile", "combat", "monsterStatusEffects",
  "attacks", "monsterBehavior", "singleImageProfile"
]);
const EVENT_FIELDS = Object.freeze({
  "select-plant": new Set(["tick", "sequence", "type", "plantId"]),
  plant: new Set(["tick", "sequence", "type", "col", "row"]),
  uproot: new Set(["tick", "sequence", "type", "col", "row"]),
  "collect-energy": new Set(["tick", "sequence", "type", "pickupId"]),
  "farmer-move": new Set(["tick", "sequence", "type", "dx", "dy", "durationTicks"]),
  "club-attack": new Set(["tick", "sequence", "type"])
});

const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const assert = (condition, code) => {
  if (!condition) throw new TypeError(code);
};
const finiteInRange = (value, min, max) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const integerInRange = (value, min, max) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

function assertOnlyFields(value, allowed, code) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new TypeError(code + ":" + key);
  }
}

function cloneAndFreeze(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(cloneAndFreeze));
  if (!isRecord(value)) return value;
  const copy = {};
  for (const [key, nested] of Object.entries(value)) copy[key] = cloneAndFreeze(nested);
  return Object.freeze(copy);
}

function indexAssets(values, label, allowedFields) {
  assert(Array.isArray(values), "INVALID_" + label.toUpperCase() + "_ASSETS");
  assert(values.length <= 1000, "TOO_MANY_" + label.toUpperCase() + "_ASSETS");
  const result = new Map();
  for (const value of values) {
    assert(isRecord(value), "INVALID_" + label.toUpperCase() + "_ASSET");
    assertOnlyFields(value, allowedFields, "UNKNOWN_" + label.toUpperCase() + "_FIELD");
    assert(typeof value.id === "string" && ID_PATTERN.test(value.id), "INVALID_" + label.toUpperCase() + "_ID");
    assert(!result.has(value.id), "DUPLICATE_" + label.toUpperCase() + "_ID");
    result.set(value.id, value);
  }
  return result;
}

function assertCompleteRoster(roster, assets, kind) {
  for (const entry of roster) {
    if (entry.enabled === false || entry.unlocked === false) continue;
    assert(assets.has(entry.id), "MISSING_" + kind.toUpperCase() + "_ASSET:" + entry.id);
  }
}

function validateStatusProfile(value, label) {
  if (value === undefined || value === null) return;
  assert(isRecord(value), "INVALID_STATUS_PROFILE:" + label);
  const knownIds = new Set(MONSTER_STATUS_EFFECT_DEFINITIONS.map(item => item.id));
  const source = value.effects === undefined ? value : value.effects;
  if (value.effects !== undefined) {
    assertOnlyFields(value, new Set(["version", "effects"]), "UNKNOWN_STATUS_PROFILE_FIELD");
    assert(value.version === undefined || value.version === 1, "UNSUPPORTED_STATUS_PROFILE_VERSION");
  }
  assert(isRecord(source), "INVALID_STATUS_PROFILE_EFFECTS:" + label);
  const bindingFields = new Set([
    "enabled", "stateId", "durationMs", "maxStacks", "instantDamage", "damagePerSecond",
    "movementMultiplier", "attackMultiplier", "scaleMultiplier", "knockbackDistance",
    "knockbackDirection", "pullStrength", "verticalImpulse", "sinkDistance", "fullHoldMs",
    "recoveryIntervalMs", "cumulativeHits", "priority", "stunned", "charmed", "ignoreArmor", "visual"
  ]);
  const visualFields = new Set([
    "intensity", "scale", "speed", "durationMs", "alpha", "offsetX", "offsetY", "rotation"
  ]);
  for (const [effectId, binding] of Object.entries(source)) {
    assert(knownIds.has(effectId), "UNKNOWN_STATUS_EFFECT:" + effectId);
    assert(isRecord(binding), "INVALID_STATUS_EFFECT:" + effectId);
    assertOnlyFields(binding, bindingFields, "UNKNOWN_STATUS_EFFECT_FIELD");
    const numericRanges = {
      durationMs: [0, 60000],
      maxStacks: [1, 5],
      instantDamage: [0, 1000],
      damagePerSecond: [0, 1000],
      movementMultiplier: [0, 2],
      attackMultiplier: [0, 2],
      scaleMultiplier: [0.1, 2],
      knockbackDistance: [0, 700],
      pullStrength: [0, 30],
      verticalImpulse: [0, 220],
      sinkDistance: [0, 70],
      fullHoldMs: [0, 30000],
      recoveryIntervalMs: [100, 2000],
      cumulativeHits: [1, 10],
      priority: [0, 200]
    };
    for (const [field, [min, max]] of Object.entries(numericRanges)) {
      if (binding[field] !== undefined) {
        assert(finiteInRange(binding[field], min, max), "INVALID_STATUS_EFFECT_VALUE:" + field);
      }
    }
    if (binding.knockbackDirection !== undefined) {
      assert(binding.knockbackDirection === -1 || binding.knockbackDirection === 1,
        "INVALID_STATUS_EFFECT_DIRECTION");
    }
    for (const field of ["enabled", "stunned", "charmed", "ignoreArmor"]) {
      if (binding[field] !== undefined) assert(typeof binding[field] === "boolean", "INVALID_STATUS_EFFECT_BOOLEAN:" + field);
    }
    if (binding.stateId !== undefined && binding.stateId !== null && binding.stateId !== "") {
      assert(typeof binding.stateId === "string" && ID_PATTERN.test(binding.stateId) && binding.stateId.length <= 48,
        "INVALID_STATUS_EFFECT_STATE");
    }
    if (binding.visual !== undefined) {
      assert(isRecord(binding.visual), "INVALID_STATUS_EFFECT_VISUAL:" + effectId);
      assertOnlyFields(binding.visual, visualFields, "UNKNOWN_STATUS_EFFECT_VISUAL_FIELD");
      const visualRanges = {
        intensity: [0, 3], scale: [0.25, 3], speed: [0.25, 3], durationMs: [0, 10000],
        alpha: [0, 1], offsetX: [-100, 100], offsetY: [-100, 100], rotation: [-180, 180]
      };
      for (const [field, [min, max]] of Object.entries(visualRanges)) {
        if (binding.visual[field] !== undefined) {
          assert(finiteInRange(binding.visual[field], min, max), "INVALID_STATUS_EFFECT_VISUAL_VALUE:" + field);
        }
      }
    }
  }
}

function validatePlantRecord(asset) {
  assert(asset.status === "published", "PLANT_ASSET_NOT_PUBLISHED:" + asset.id);
  if (asset.combat && isRecord(asset.combat)) {
    const numericFields = new Set([
      "energyCost", "hp", "cooldownMs", "damage", "range", "projectileSpeed", "projectileHeight",
      "projectileRotation", "projectileRotationOffset", "projectileRotationSmoothing", "projectileCurveX",
      "projectileCurveY", "projectileLaunchOffsetX", "projectileLaunchOffsetY", "projectileTargetOffsetX",
      "projectileTargetOffsetY", "projectileCollisionRadius", "projectileSizePercent", "energyAmount",
      "energyIntervalMs", "sizePercent"
    ]);
    for (const field of numericFields) {
      if (asset.combat[field] !== undefined) {
        assert(typeof asset.combat[field] === "number" && Number.isFinite(asset.combat[field]),
          "INVALID_PLANT_COMBAT_VALUE:" + field);
      }
    }
  }
  const combatFields = new Set([
    "projectile", "behavior", "statusEffectId", "energyCost", "hp", "cooldownMs", "damage",
    "range", "projectileSpeed", "projectileHeight", "projectileEffectColor", "projectileRotation",
    "projectileRotationMode", "projectileRotationOffset", "projectileRotationSmoothing",
    "projectileRotationKeyframes", "projectileTrajectoryType", "projectilePathPoints",
    "projectileCurveX", "projectileCurveY", "projectileLaunchOffsetX", "projectileLaunchOffsetY",
    "projectileTargetOffsetX", "projectileTargetOffsetY", "projectileCollisionRadius",
    "projectileSizePercent", "energyAmount", "energyIntervalMs", "sizePercent"
  ]);
  assert(isRecord(asset.combat), "INVALID_PLANT_COMBAT:" + asset.id);
  assertOnlyFields(asset.combat, combatFields, "UNKNOWN_PLANT_COMBAT_FIELD");
  if (asset.combat.projectile !== undefined && asset.combat.projectile !== null) {
    assertOnlyFields(asset.combat.projectile,
      new Set(["id", "path", "filename", "managed", "frameCount", "rows", "columns"]),
      "UNKNOWN_PLANT_PROJECTILE_FIELD");
  }
  if (asset.combat.projectileRotationKeyframes !== undefined &&
      asset.combat.projectileRotationKeyframes !== null) {
    assert(Array.isArray(asset.combat.projectileRotationKeyframes), "INVALID_PLANT_ROTATION_KEYFRAMES");
    asset.combat.projectileRotationKeyframes.forEach(frame =>
      assertOnlyFields(frame, new Set(["progress", "angle"]), "UNKNOWN_PLANT_ROTATION_FIELD"));
  }
  const combat = createStudioPlantCombatProfile(asset.combat);
  const authoredEffects = asset.effects === undefined ? [] : asset.effects;
  assert(Array.isArray(authoredEffects) && authoredEffects.length <= 4, "INVALID_PLANT_EFFECTS:" + asset.id);
  assert(authoredEffects.every(effect => typeof effect === "string" && resolveMonsterStatusEffectId(effect)),
    "INVALID_PLANT_EFFECTS:" + asset.id);
  const effects = [...new Set([
    ...authoredEffects,
    ...(combat.mode === "projectile" && combat.statusEffectId ? [combat.statusEffectId] : [])
  ])];
  const attackDurationMs = asset.attackDurationMs ?? 0;
  const impactDelayMs = asset.impactDelayMs ?? attackDurationMs;
  assert(integerInRange(attackDurationMs, 0, 10000), "INVALID_PLANT_ATTACK_DURATION:" + asset.id);
  assert(integerInRange(impactDelayMs, 0, attackDurationMs), "INVALID_PLANT_IMPACT_DELAY:" + asset.id);
  const visualWidthPx = asset.visualWidthPx;
  const visualHeightPx = asset.visualHeightPx;
  const biteReach = asset.biteReach;
  assert(finiteInRange(visualWidthPx, 1, 8192) &&
    finiteInRange(visualHeightPx, 1, 8192), "MISSING_OR_INVALID_PLANT_DIMENSIONS:" + asset.id);
  if (biteReach !== undefined) assert(finiteInRange(biteReach, 0, 1000), "INVALID_PLANT_BITE_REACH:" + asset.id);
  validateStatusProfile(asset.statusEffects, asset.id);
  return {
    id: asset.id,
    combat,
    effects: effects.slice(),
    attackDurationMs,
    impactDelayMs,
    visualWidthPx,
    visualHeightPx,
    biteReach,
    statusEffects: createMonsterStatusEffectProfile(asset.statusEffects)
  };
}

function validateMonsterRecord(asset) {
  assert(asset.status === "published", "MONSTER_ASSET_NOT_PUBLISHED:" + asset.id);
  assert(isRecord(asset.monsterProfile), "INVALID_MONSTER_PROFILE:" + asset.id);
  assertOnlyFields(asset.monsterProfile, new Set([
    "baseArchetype", "hpMultiplier", "speedMultiplier", "damageMultiplier",
    "attackIntervalMultiplier", "widthScale", "heightScale", "spawnWeight", "firstWave"
  ]), "UNKNOWN_MONSTER_PROFILE_FIELD");
  for (const field of [
    "hpMultiplier", "speedMultiplier", "damageMultiplier", "attackIntervalMultiplier",
    "widthScale", "heightScale", "spawnWeight", "firstWave"
  ]) {
    if (asset.monsterProfile[field] !== undefined) {
      assert(typeof asset.monsterProfile[field] === "number" && Number.isFinite(asset.monsterProfile[field]),
        "INVALID_MONSTER_PROFILE_VALUE:" + field);
    }
  }
  const monsterProfile = createStudioMonsterProfile(asset.monsterProfile);
  const combat = asset.combat === undefined ? {} : asset.combat;
  assert(isRecord(combat), "INVALID_MONSTER_COMBAT:" + asset.id);
  const allowedCombat = new Set([
    "hp", "damage", "cooldownMs", "range", "mode", "projectileSpeed",
    "projectileDamageMultiplier", "biteReach", "widthScale", "damageType"
  ]);
  assertOnlyFields(combat, allowedCombat, "UNKNOWN_MONSTER_COMBAT_FIELD");
  for (const key of ["hp", "damage", "cooldownMs", "range", "projectileSpeed", "projectileDamageMultiplier", "biteReach", "widthScale"]) {
    if (combat[key] !== undefined) assert(finiteInRange(combat[key], 0, 100000), "INVALID_MONSTER_COMBAT_VALUE:" + key);
  }
  const mode = combat.mode ?? "melee";
  assert(mode === "melee" || mode === "projectile", "UNSUPPORTED_MONSTER_ATTACK_MODE:" + asset.id);
  const singleImageProfile = asset.singleImageProfile ?? {};
  assert(isRecord(singleImageProfile), "INVALID_SINGLE_IMAGE_PROFILE:" + asset.id);
  assertOnlyFields(singleImageProfile, new Set(["enabled", "jump", "states"]), "UNKNOWN_SINGLE_IMAGE_PROFILE_FIELD");
  if (singleImageProfile.enabled !== undefined) assert(typeof singleImageProfile.enabled === "boolean", "INVALID_SINGLE_IMAGE_ENABLED");
  if (singleImageProfile.jump !== undefined) assert(typeof singleImageProfile.jump === "boolean", "INVALID_SINGLE_IMAGE_JUMP");
  const states = singleImageProfile.states ?? {};
  assert(isRecord(states), "INVALID_SINGLE_IMAGE_STATES");
  assertOnlyFields(states, new Set(["jump"]), "UNKNOWN_SINGLE_IMAGE_STATE");
  if (states.jump !== undefined) assert(typeof states.jump === "boolean", "INVALID_SINGLE_IMAGE_JUMP_STATE");
  validateStatusProfile(asset.monsterStatusEffects, asset.id);
  const behavior = asset.monsterBehavior ?? {};
  assert(isRecord(behavior), "INVALID_MONSTER_BEHAVIOR:" + asset.id);
  assertOnlyFields(behavior, new Set(["version", "attacks", "events"]), "UNKNOWN_MONSTER_BEHAVIOR_FIELD");
  assert(behavior.version === undefined || behavior.version === 2, "UNSUPPORTED_MONSTER_BEHAVIOR_VERSION");
  assert(behavior.attacks === undefined || asset.attacks === undefined, "DUPLICATE_MONSTER_ATTACK_CONFIG");
  const attacks = behavior.attacks === undefined ? asset.attacks : behavior.attacks;
  assert(attacks === undefined || (Array.isArray(attacks) && attacks.length <= 8),
    "INVALID_MONSTER_ATTACKS:" + asset.id);
  const rawAttacks = attacks ?? undefined;
  const attackInput = rawAttacks?.map(attack =>
    isRecord(attack) && isRecord(attack.projectile?.settings)
      ? { ...attack, projectile: { ...attack.projectile.settings, ...attack.projectile } }
      : attack
  );
  if (attackInput) {
    const attackFields = new Set([
      "id", "label", "kind", "enabled", "cooldownMs", "damageMultiplier",
      "range", "areaRadius", "attachmentId", "projectile"
    ]);
    const projectileFields = new Set([
      "assetId", "resourceId", "path", "key", "speed", "range", "sizePercent", "collisionRadius",
      "trajectoryType", "curveX", "curveY", "launchOffsetX", "launchOffsetY",
      "targetOffsetX", "targetOffsetY", "settings"
    ]);
    const projectileNumericRanges = {
      speed: [60, 1200], range: [24, 1200], sizePercent: [25, 200],
      collisionRadius: [4, 100], curveX: [-300, 300], curveY: [-300, 300],
      launchOffsetX: [-300, 300], launchOffsetY: [-300, 300],
      targetOffsetX: [-100, 100], targetOffsetY: [-100, 100]
    };
    for (const attack of attackInput) {
      assert(isRecord(attack), "INVALID_MONSTER_ATTACK:" + asset.id);
      assertOnlyFields(attack, attackFields, "UNKNOWN_MONSTER_ATTACK_FIELD");
      assert(typeof attack.id === "string" && ID_PATTERN.test(attack.id), "INVALID_MONSTER_ATTACK_ID");
      assert(attack.kind === "melee" || attack.kind === "projectile", "UNSUPPORTED_MONSTER_ATTACK:" + asset.id);
      if (attack.label !== undefined) assert(typeof attack.label === "string" && attack.label.length <= 48, "INVALID_MONSTER_ATTACK_LABEL");
      if (attack.enabled !== undefined) assert(typeof attack.enabled === "boolean", "INVALID_MONSTER_ATTACK_ENABLED");
      if (attack.cooldownMs !== undefined) assert(integerInRange(attack.cooldownMs, 250, 30000), "INVALID_MONSTER_ATTACK_COOLDOWN");
      if (attack.damageMultiplier !== undefined) assert(finiteInRange(attack.damageMultiplier, 0, 5), "INVALID_MONSTER_ATTACK_DAMAGE");
      if (attack.range !== undefined) assert(finiteInRange(attack.range, 24, 1200), "INVALID_MONSTER_ATTACK_RANGE");
      if (attack.areaRadius !== undefined) assert(finiteInRange(attack.areaRadius, 24, 1200), "INVALID_MONSTER_ATTACK_RADIUS");
      if (attack.attachmentId !== undefined && attack.attachmentId !== null) {
        assert(typeof attack.attachmentId === "string" && ID_PATTERN.test(attack.attachmentId),
          "INVALID_MONSTER_ATTACK_ATTACHMENT");
      }
      if (attack.projectile !== undefined) {
        assert(attack.kind === "projectile" && isRecord(attack.projectile), "INVALID_MONSTER_PROJECTILE_CONFIG");
        assertOnlyFields(attack.projectile, projectileFields, "UNKNOWN_MONSTER_PROJECTILE_FIELD");
        for (const [field, [min, max]] of Object.entries(projectileNumericRanges)) {
          if (attack.projectile[field] !== undefined) assert(finiteInRange(attack.projectile[field], min, max), "INVALID_MONSTER_PROJECTILE_VALUE:" + field);
        }
        if (attack.projectile.assetId !== undefined) {
          assert(typeof attack.projectile.assetId === "string" && ID_PATTERN.test(attack.projectile.assetId),
            "INVALID_MONSTER_PROJECTILE_ASSET_ID");
        }
        if (attack.projectile.resourceId !== undefined) {
          assert(typeof attack.projectile.resourceId === "string" && ID_PATTERN.test(attack.projectile.resourceId),
            "INVALID_MONSTER_PROJECTILE_RESOURCE_ID");
        }
        if (attack.projectile.trajectoryType !== undefined) {
          assert(["straight", "arc", "sine", "bezier"].includes(attack.projectile.trajectoryType), "INVALID_MONSTER_PROJECTILE_TRAJECTORY");
        }
        if (attack.projectile.settings !== undefined) {
          assert(isRecord(attack.projectile.settings), "INVALID_MONSTER_PROJECTILE_SETTINGS");
          assertOnlyFields(attack.projectile.settings, new Set(Object.keys(projectileNumericRanges).concat(["trajectoryType"])),
            "UNKNOWN_MONSTER_PROJECTILE_SETTINGS_FIELD");
        }
      }
    }
  }
  if (behavior.events !== undefined) {
    assert(isRecord(behavior.events), "INVALID_MONSTER_EVENTS");
    for (const [eventId, event] of Object.entries(behavior.events)) {
      assert(MONSTER_EVENT_IDS.includes(eventId), "UNKNOWN_MONSTER_EVENT:" + eventId);
      assert(isRecord(event), "INVALID_MONSTER_EVENT:" + eventId);
      assertOnlyFields(event, new Set(["enabled", "steps"]), "UNKNOWN_MONSTER_EVENT_FIELD");
      if (event.enabled !== undefined) assert(typeof event.enabled === "boolean", "INVALID_MONSTER_EVENT_ENABLED");
      assert(Array.isArray(event.steps) && event.steps.length <= 24, "INVALID_MONSTER_EVENT_STEPS");
      for (const step of event.steps) {
        assert(isRecord(step), "INVALID_MONSTER_EVENT_STEP");
        const commonFields = new Set(["id", "atMs", "kind"]);
        const kindFields = {
          motion: ["state", "durationMs", "override"],
          fx: ["effectId", "channel", "offset", "scale", "alpha", "rotation", "intensity", "speed", "durationMs"],
          sound: ["sounds", "loop", "cooldownMs", "priority", "group", "durationMs"],
          projectile: ["attackId"]
        };
        assert(Object.prototype.hasOwnProperty.call(kindFields, step.kind), "INVALID_MONSTER_EVENT_STEP_KIND");
        assertOnlyFields(step, new Set([...commonFields, ...kindFields[step.kind]]), "UNKNOWN_MONSTER_EVENT_STEP_FIELD");
        assert(finiteInRange(step.atMs ?? 0, 0, 10000), "INVALID_MONSTER_EVENT_STEP_TIME");
        if (step.kind === "projectile") {
          assert(typeof step.attackId === "string" && ID_PATTERN.test(step.attackId), "INVALID_MONSTER_EVENT_ATTACK");
        }
      }
    }
  }
  const normalizedBehavior = normalizeMonsterBehavior({
    ...(attackInput ? { attacks: attackInput } : {}),
    events: behavior.events || {}
  });
  assert(normalizedBehavior.valid, "INVALID_MONSTER_BEHAVIOR:" + asset.id);
  const normalizedAttacks = normalizedBehavior.behavior.attacks;
  if (mode === "projectile") {
    assert(normalizedAttacks.some(item => item.kind === "projectile" && item.enabled),
      "MISSING_MONSTER_PROJECTILE_ATTACK:" + asset.id);
  }
  return {
    id: asset.id,
    monsterProfile,
    combat: { ...combat, mode },
    monsterStatusEffects: createMonsterStatusEffectProfile(asset.monsterStatusEffects),
    singleImageProfile: {
      enabled: singleImageProfile.enabled !== false,
      jump: singleImageProfile.jump === true,
      states: { jump: states.jump }
    },
    attacks: rawAttacks ? normalizedAttacks : [],
    monsterBehavior: normalizedBehavior.behavior
  };
}

/**
 * Compile server-loaded, approved stage data into an immutable replay snapshot.
 * The caller must load configuration and assets from the pinned source commit;
 * a snapshot received from a client is never an authority.
 */
export function createApprovedCombatSnapshot({
  sourceCommitSha,
  stageId,
  configuration,
  plants,
  monsters,
  resources = [],
  boardControlPoints,
  durationMs = 10 * 60 * 1000
} = {}) {
  assert(typeof sourceCommitSha === "string" && SHA_PATTERN.test(sourceCommitSha), "INVALID_SOURCE_COMMIT_SHA");
  assert(integerInRange(stageId, 1, 100), "INVALID_STAGE_ID");
  assert(isRecord(configuration), "INVALID_STAGE_CONFIGURATION");
  const normalized = normalizeStageEncounterConfig(configuration);
  const stage = normalized.stages[String(stageId)];
  assert(stage, "UNKNOWN_STAGE_ID");
  assert(stage.published === true, "STAGE_NOT_PUBLISHED");
  assert(integerInRange(durationMs, COMBAT_SIMULATION_STEP_MS, MAX_DURATION_MS) &&
    durationMs % COMBAT_SIMULATION_STEP_MS === 0, "INVALID_SIMULATION_DURATION");

  assert(Array.isArray(plants) && Array.isArray(monsters), "INVALID_STAGE_ASSETS");
  const preparedPlants = plants.map(asset => {
    if (!isRecord(asset)) return asset;
    const combat = asset.universalPackage
      ? (() => {
        const capabilities = resolveUniversalCapabilities(asset);
        assert(capabilities.valid, "UNSUPPORTED_UNIVERSAL_PLANT_CAPABILITIES:" + asset.id);
        return hydrateUniversalPlantCombat(asset, asset.combat);
      })()
      : asset.combat;
    return {
      id: asset.id, status: asset.status, combat, effects: asset.effects,
      attackDurationMs: asset.attackDurationMs, impactDelayMs: asset.impactDelayMs,
      visualWidthPx: asset.visualWidthPx, visualHeightPx: asset.visualHeightPx,
      biteReach: asset.biteReach, statusEffects: asset.statusEffects
    };
  });
  const preparedMonsters = monsters.map(asset => {
    if (!isRecord(asset)) return asset;
    if (asset.universalPackage) {
      const capabilities = resolveUniversalCapabilities(asset);
      assert(capabilities.valid, "UNSUPPORTED_UNIVERSAL_MONSTER_CAPABILITIES:" + asset.id);
    }
    const behavior = asset.monsterProductionProfile?.behavior || asset.monsterBehavior;
    return {
      id: asset.id, status: asset.status, monsterProfile: asset.monsterProfile,
      combat: asset.combat, monsterStatusEffects: asset.monsterStatusEffects,
      attacks: asset.attacks, singleImageProfile: asset.singleImageProfile,
      monsterBehavior: hydrateUniversalMonsterBehavior(asset, behavior)
    };
  });
  const plantAssets = indexAssets(preparedPlants, "plant", PLANT_FIELDS);
  const monsterAssets = indexAssets(preparedMonsters, "monster", MONSTER_FIELDS);
  const resourceAssets = indexAssets(resources, "resource", new Set(["id", "status", "path"]));
  assertCompleteRoster(stage.plants, plantAssets, "plant");
  assertCompleteRoster(stage.monsters, monsterAssets, "monster");

  const compiledPlants = Array.from(plantAssets.values(), validatePlantRecord);
  const compiledMonsters = Array.from(monsterAssets.values(), validateMonsterRecord);
  for (const resource of resourceAssets.values()) {
    assert(resource.status === "published", "RESOURCE_ASSET_NOT_PUBLISHED:" + resource.id);
    assert(typeof resource.path === "string" && RESOURCE_PATH_PATTERN.test(resource.path) &&
      !resource.path.includes(".."), "INVALID_RESOURCE_PATH:" + resource.id);
  }
  for (const monster of compiledMonsters) {
    for (const attack of monster.attacks) {
      if (attack.kind !== "projectile" || !attack.enabled) continue;
      const projectile = attack.projectile;
      const resource = Array.from(resourceAssets.values()).find(item => item.path === projectile?.path);
      assert(resource && projectile?.assetId, "UNRESOLVED_MONSTER_PROJECTILE:" + monster.id + ":" + attack.id);
      assert(projectile.key === "studio-monster-projectile-" + projectile.assetId,
        "INVALID_MONSTER_PROJECTILE_KEY:" + monster.id + ":" + attack.id);
    }
  }
  for (const plant of plantAssets.values()) {
    if (plant.combat.behavior !== "projectile") continue;
    const resource = Array.from(resourceAssets.values()).find(item =>
      item.path === plant.combat.projectile?.path);
    assert(resource, "UNRESOLVED_PLANT_PROJECTILE:" + plant.id);
  }
  for (const entry of stage.plants) {
    if (entry.enabled === false || entry.unlocked === false) continue;
    const plant = plantAssets.get(entry.id);
    assert(plant && compiledPlants.some(item => item.id === entry.id), "INVALID_STAGE_PLANT:" + entry.id);
  }
  for (const entry of stage.monsters) {
    if (entry.enabled === false) continue;
    const monster = monsterAssets.get(entry.id);
    assert(monster && compiledMonsters.some(item => item.id === entry.id), "INVALID_STAGE_MONSTER:" + entry.id);
  }

  assert(Array.isArray(boardControlPoints) && boardControlPoints.length === PHASE_ONE_BOARD.rows + 1,
    "INVALID_BOARD_GEOMETRY");
  assert(boardControlPoints.every(row => Array.isArray(row) && row.length === PHASE_ONE_BOARD.columns + 1 &&
    row.every(point => isRecord(point) && finiteInRange(point.x, -10000, 10000) &&
      finiteInRange(point.y, -10000, 10000))), "INVALID_BOARD_GEOMETRY");
  const enabledGroups = stage.monsters.filter(entry => entry.enabled !== false);
  assert(enabledGroups.length > 0, "EMPTY_STAGE_MONSTER_ROSTER");
  assert(enabledGroups.some(group => group.wave === 1), "STAGE_MISSING_FIRST_WAVE");
  assert(enabledGroups.every(group => monsterAssets.has(group.id)), "MISSING_STAGE_MONSTER");

  const snapshot = cloneAndFreeze({
    version: COMBAT_REPLAY_VERSION,
    contractVersion: PHASE_ONE_COMBAT_CONTRACT_VERSION,
    stageConfigurationVersion: normalized.version,
    stageId,
    sourceCommitSha: sourceCommitSha.toLowerCase(),
    durationTicks: durationMs / COMBAT_SIMULATION_STEP_MS,
    stage: {
      ...stage,
      monsters: stage.monsters.map(entry => ({ ...entry })),
      plants: stage.plants.map(entry => ({ ...entry }))
    },
    plants: compiledPlants,
    monsters: compiledMonsters,
    resources: Array.from(resourceAssets.values()),
    boardControlPoints
  });
  approvedSnapshots.add(snapshot);
  return snapshot;
}

function validateReplayInput(input, snapshot) {
  assert(isRecord(input), "INVALID_REPLAY_INPUT");
  assertOnlyFields(input, new Set(["version", "events"]), "UNKNOWN_REPLAY_FIELD");
  assert(input.version === COMBAT_REPLAY_VERSION, "UNSUPPORTED_REPLAY_VERSION");
  assert(Array.isArray(input.events) && input.events.length <= MAX_REPLAY_EVENTS, "INVALID_REPLAY_EVENTS");
  let encoded;
  try {
    encoded = JSON.stringify(input);
  } catch {
    throw new TypeError("INVALID_REPLAY_ENCODING");
  }
  assert(new TextEncoder().encode(encoded).byteLength <= MAX_REPLAY_BYTES, "REPLAY_TOO_LARGE");
  let previousTick = -1;
  let previousSequence = -1;
  const sequences = new Set();
  for (const event of input.events) {
    assert(isRecord(event) && typeof event.type === "string" && EVENT_FIELDS[event.type], "UNKNOWN_REPLAY_EVENT");
    assertOnlyFields(event, EVENT_FIELDS[event.type], "UNKNOWN_REPLAY_EVENT_FIELD");
    assert(integerInRange(event.tick, 0, snapshot.durationTicks), "REPLAY_EVENT_OUTSIDE_DURATION");
    assert(integerInRange(event.sequence, 0, MAX_REPLAY_EVENTS), "INVALID_REPLAY_SEQUENCE");
    assert(!sequences.has(event.sequence), "DUPLICATE_REPLAY_SEQUENCE");
    sequences.add(event.sequence);
    assert(event.tick > previousTick || (event.tick === previousTick && event.sequence > previousSequence),
      "REPLAY_EVENTS_NOT_ORDERED");
    previousTick = event.tick;
    previousSequence = event.sequence;
    if (event.type === "select-plant") assert(typeof event.plantId === "string" && ID_PATTERN.test(event.plantId), "INVALID_PLANT_SELECTION");
    if (event.type === "plant" || event.type === "uproot") {
      assert(integerInRange(event.col, 0, PHASE_ONE_BOARD.columns - 1) &&
        integerInRange(event.row, 0, PHASE_ONE_BOARD.rows - 1), "INVALID_PLANT_CELL");
    }
    if (event.type === "collect-energy") assert(typeof event.pickupId === "string" && /^pickup-[1-9]\d*$/.test(event.pickupId), "INVALID_PICKUP_ID");
    if (event.type === "farmer-move") {
      assert(finiteInRange(event.dx, -1, 1) && finiteInRange(event.dy, -1, 1) &&
        (event.dx !== 0 || event.dy !== 0) && integerInRange(event.durationTicks, 1, snapshot.durationTicks) &&
        event.tick + event.durationTicks <= snapshot.durationTicks,
      "INVALID_FARMER_MOVE");
    }
  }
}

function getPlantingCellCenter(nodes, col, row) {
  const center = battleGridCellCenter(nodes, col, row);
  return { x: center.x, y: center.y - (row < 3 ? 5 : 0) };
}

function getEntityDamageMultiplier(monster, ignoreArmor = false) {
  return calculateStatusEffectDamage(1, monster.profile.incomingDamageMultiplier, 1, ignoreArmor);
}

function createSimulationState(snapshot, seed) {
  const random = createSeededRandom(seed);
  const groups = snapshot.stage.monsters.filter(entry => entry.enabled !== false);
  const plantById = new Map(snapshot.plants.map(item => [item.id, item]));
  const monsterById = new Map(snapshot.monsters.map(item => [item.id, item]));
  return {
    tick: 0,
    timeMs: 0,
    random,
    groups,
    plantById,
    monsterById,
    wave: 1,
    waveIntermissionMs: 0,
    waveElapsedMs: 0,
    groupProgress: groups.map(() => ({ spawned: 0 })),
    kills: 0,
    energy: PHASE_ONE_ENERGY.initial,
    selectedPlantId: null,
    plants: [],
    monsters: [],
    projectiles: [],
    pendingMonsterEvents: [],
    pickups: [],
    nextPickupId: 1,
    nextMonsterId: 1,
    seedCooldowns: new Map(),
    farmer: {
      x: PHASE_ONE_FARMER.initialX,
      y: battleGridCellCenter(snapshot.boardControlPoints, 0, 2).y,
      busyUntil: 0,
      move: null,
      target: null,
      emergencyMode: false,
      hasPlantedDefender: false
    },
    status: "running",
    events: [],
    nextEventSequence: 0,
    pendingInput: new Map()
  };
}

function appendResultEvent(state, type, data = {}) {
  state.events.push({ tick: state.tick, sequence: state.nextEventSequence++, type, ...data });
}

function allGroupsScheduled(state) {
  const current = state.groups.filter(group => group.wave === state.wave);
  return current.length > 0 && current.every((group, index) => {
    const fullIndex = state.groups.indexOf(group);
    return state.groupProgress[fullIndex].spawned >= group.count;
  });
}

function groupStep(state, deltaMs) {
  const current = state.groups.filter(group => group.wave === state.wave);
  const indexes = current.map(group => state.groups.indexOf(group));
  const spawnStep = resolveStageMonsterGroupSpawnStep({
    groups: current,
    progress: indexes.map(index => state.groupProgress[index]),
    elapsedMs: state.waveElapsedMs,
    deltaMs
  });
  state.waveElapsedMs = spawnStep.elapsedMs;
  indexes.forEach((index, offset) => {
    state.groupProgress[index] = spawnStep.progress[offset];
  });
  for (const due of spawnStep.dueSpawns) spawnMonster(state, current[due.groupIndex]);
}

function spawnMonster(state, entry) {
  const asset = state.monsterById.get(entry.id);
  if (!asset) throw new TypeError("MISSING_MONSTER_ASSET:" + entry.id);
  const archetype = asset.monsterProfile.baseArchetype;
  const base = getMonsterCombatStats(archetype, entry.wave);
  const resolved = resolveStudioMonsterRuntimeProfile(base, asset.monsterProfile, asset.combat);
  const hpMultiplier = entry.hpMultiplier ?? 1;
  const speedMultiplier = entry.speedMultiplier ?? 1;
  const damageMultiplier = entry.damageMultiplier ?? 1;
  const attackIntervalMultiplier = entry.attackIntervalMultiplier ?? 1;
  const profile = {
    ...resolved,
    hp: Math.max(1, Math.round(resolved.hp * hpMultiplier)),
    maxHp: Math.max(1, Math.round(resolved.maxHp * hpMultiplier)),
    speed: resolved.speed * speedMultiplier,
    plantDamage: Math.max(1, Math.round(resolved.plantDamage * damageMultiplier)),
    attackIntervalMs: Math.max(100, Math.round(resolved.attackIntervalMs * attackIntervalMultiplier))
  };
  const row = state.random.nextInt(0, PHASE_ONE_BOARD.rows - 1);
  const monster = {
    id: "monster-" + state.nextMonsterId++,
    assetId: entry.id,
    row,
    localX: PHASE_ONE_BOARD.spawnLocalX,
    hp: profile.hp,
    maxHp: profile.maxHp,
    speed: profile.speed,
    damage: profile.plantDamage,
    attackIntervalMs: profile.attackIntervalMs,
    attackCooldownMs: 0,
    profile,
    asset,
    alive: true,
    charmed: false,
    isJumping: false,
    jumpCooldownMs: 0,
    jumpElapsedMs: 0,
    jumpDurationMs: 560,
    statuses: new Map(),
    freezeHits: 0,
    freezeRemainingMs: 0,
    freezeDecayMs: 0,
    freezeRequiredHits: 5,
    freezeFullHoldMs: 0,
    freezeRecoveryMs: 0,
    freezeRecoveryIntervalMs: 400,
    freezeFrameIndex: 0,
    iceBiteCooldownMs: 3600,
    hitStopRemainingMs: 0,
    authoredProjectileCooldowns: new Map(),
    isEating: false,
    isEatingIce: false
  };
  state.monsters.push(monster);
  appendResultEvent(state, "monster-spawned", { monsterId: monster.id, assetId: entry.id, row });
}

function currentPlantEntry(state, id) {
  return state.stagePlantsById.get(id);
}

function beginPlanting(state, event) {
  const id = state.selectedPlantId;
  const entry = currentPlantEntry(state, id);
  if (!entry || entry.enabled === false || entry.unlocked === false) throw new TypeError("PLANT_NOT_AVAILABLE");
  const asset = state.plantById.get(id);
  if (!asset) throw new TypeError("UNKNOWN_PLANT_ID");
  if (state.farmer.busyUntil > state.timeMs) throw new TypeError("FARMER_BUSY");
  if ((state.seedCooldowns.get(id) || 0) > state.timeMs) throw new TypeError("SEED_PACKET_RECHARGING");
  const placement = resolvePlantPlacement({
    energy: state.energy,
    plants: state.plants,
    type: id,
    col: event.col,
    row: event.row,
    columns: PHASE_ONE_BOARD.columns,
    rows: PHASE_ONE_BOARD.rows,
    customConfig: { plantingEnergyCost: asset.combat.energyCost, hp: asset.combat.hp }
  });
  if (!placement.ok) throw new TypeError(placement.reason);
  if (state.plants.filter(plant => plant.assetId === id).length >= entry.count) throw new TypeError("PLANT_LIMIT_REACHED");

  const target = getPlantingCellCenter(state.snapshot.boardControlPoints, event.col, event.row);
  const targetBoard = battleBoardCoordinates(state.snapshot.boardControlPoints,
    PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows, target.x, target.y);
  const startBoard = battleBoardCoordinates(state.snapshot.boardControlPoints,
    PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows, state.farmer.x, state.farmer.y);
  const gridWidth = state.snapshot.boardControlPoints[0][PHASE_ONE_BOARD.columns].x -
    state.snapshot.boardControlPoints[0][0].x;
  const gridHeight = state.snapshot.boardControlPoints[PHASE_ONE_BOARD.rows][0].y -
    state.snapshot.boardControlPoints[0][0].y;
  const routeLength = Math.max(1, Math.hypot(
    (targetBoard.u - startBoard.u) * gridWidth,
    (targetBoard.v - startBoard.v) * gridHeight
  ));
  const travelMs = Math.ceil(routeLength / PHASE_ONE_FARMER.plantingSpeedPxPerSecond * 1000);
  const placementAt = state.timeMs + travelMs;
  state.farmer.target = {
    kind: "plant",
    col: event.col,
    row: event.row,
    plantId: id,
    startedAt: state.timeMs,
    placementAt,
    target,
    returnPosition: { x: state.farmer.x, y: state.farmer.y },
    returnAt: 0
  };
  state.farmer.move = null;
  state.farmer.busyUntil = Infinity;
  appendResultEvent(state, "planting-started", { plantId: id, col: event.col, row: event.row });
}

function placePlant(state, target) {
  const asset = state.plantById.get(target.plantId);
  const placement = asset && resolvePlantPlacement({
    energy: state.energy,
    plants: state.plants,
    type: target.plantId,
    col: target.col,
    row: target.row,
    columns: PHASE_ONE_BOARD.columns,
    rows: PHASE_ONE_BOARD.rows,
    customConfig: { plantingEnergyCost: asset.combat.energyCost, hp: asset.combat.hp }
  });
  if (!placement?.ok) {
    state.farmer.target = null;
    state.farmer.busyUntil = state.timeMs;
    appendResultEvent(state, "planting-cancelled", { plantId: target.plantId });
    return;
  }
  state.energy = placement.energy;
  const plant = {
    ...placement.plant,
    id: "plant-" + (state.plants.length + 1),
    assetId: target.plantId,
    col: target.col,
    row: target.row,
    localX: (() => {
      const board = battleBoardCoordinates(state.snapshot.boardControlPoints,
        PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows, target.target.x, target.target.y);
      const width = state.snapshot.boardControlPoints[0][PHASE_ONE_BOARD.columns].x -
        state.snapshot.boardControlPoints[0][0].x;
      return board.u * width - width / 2;
    })(),
    maxHp: placement.plant.hp,
    alive: true,
    asset,
    cooldownMs: 0,
    attackRemainingMs: 0,
    attackTargetId: null,
    productionRemainingMs: asset.combat.energyIntervalMs,
    energyCost: placement.plant.energyCost
  };
  state.plants.push(plant);
  state.seedCooldowns.set(target.plantId, state.timeMs + asset.combat.cooldownMs);
  if (asset.combat.mode === "blocker" || asset.combat.blocksMonsters) {
    state.farmer.hasPlantedDefender = true;
    state.farmer.emergencyMode = false;
  }
  const returnDistance = Math.hypot(target.returnPosition.x - target.target.x, target.returnPosition.y - target.target.y);
  target.returnAt = state.timeMs + FARMER_PLANT_DURATION_MS +
    Math.max(0, Math.ceil(Math.max(0, returnDistance - 5) /
      PHASE_ONE_FARMER.returnSpeedPxPerSecond * 1000));
  target.kind = "return";
  state.farmer.x = target.target.x;
  state.farmer.y = target.target.y;
  state.farmer.busyUntil = target.returnAt;
  appendResultEvent(state, "plant-placed", { plantId: target.plantId, col: target.col, row: target.row });
}

function statusBindings(monster, effectIds) {
  return effectIds.map(effectId =>
    resolveMonsterStatusEffect(monster.asset.monsterStatusEffects, effectId)
  ).filter(Boolean);
}

function applyPlantHit(state, plant, monster, damage) {
  if (!plant.alive || !monster.alive) return;
  for (const binding of statusBindings(monster, plant.asset.effects)) {
    if (binding.id === "freeze") {
      if (monster.freezeHits >= binding.cumulativeHits) continue;
      monster.freezeHits += 1;
      monster.freezeDecayMs = binding.durationMs;
      monster.freezeRequiredHits = binding.cumulativeHits;
      if (monster.freezeHits >= binding.cumulativeHits) {
        monster.freezeFullHoldMs = binding.fullHoldMs;
        monster.freezeRecoveryIntervalMs = binding.recoveryIntervalMs;
        monster.freezeRecoveryMs = monster.freezeFullHoldMs > 0
          ? 0
          : monster.freezeRecoveryIntervalMs;
        monster.freezeFrameIndex = 8;
      }
    } else {
      const previous = monster.statuses.get(binding.id);
      const active = previous && previous.expiresAt > state.timeMs ? previous : null;
      const stacks = Math.min(binding.maxStacks, (active?.stacks || 0) + 1);
      monster.statuses.set(binding.id, {
        expiresAt: binding.durationMs === 0 ? Infinity : state.timeMs + binding.durationMs,
        remainingMs: binding.durationMs === 0 ? Infinity : binding.durationMs,
        stacks,
        damagePerSecond: binding.damagePerSecond * stacks,
        damageRemainder: active?.damageRemainder || 0,
        movementMultiplier: binding.movementMultiplier,
        attackMultiplier: binding.attackMultiplier,
        stunned: binding.stunned,
        charmed: binding.charmed,
        ignoreArmor: binding.ignoreArmor
      });
    }
    if (binding.instantDamage > 0) {
      const statusDamage = binding.instantDamage * getEntityDamageMultiplier(monster, binding.ignoreArmor);
      monster.hp = applyHitPointsDamage(monster.hp, statusDamage).hp;
      if (monster.hp <= 0) {
        defeatMonster(state, monster);
        return;
      }
    }
    if (binding.knockbackDistance > 0) {
      monster.localX = Math.max(-PHASE_ONE_BOARD.laneWidth / 2, Math.min(PHASE_ONE_BOARD.spawnLocalX,
        monster.localX + binding.knockbackDirection * binding.knockbackDistance));
    }
    appendResultEvent(state, "status-applied", {
      monsterId: monster.id,
      effectId: binding.id,
      ...(binding.id === "freeze" ? { freezeStage: monster.freezeHits } : {})
    });
  }
  const amount = damage * getEntityDamageMultiplier(monster);
  monster.hp = applyHitPointsDamage(monster.hp, amount).hp;
  appendResultEvent(state, "monster-damaged", { monsterId: monster.id, plantId: plant.id, damage: amount });
  if (monster.freezeHits === 0) monster.hitStopRemainingMs = 80;
  if (monster.hp <= 0) defeatMonster(state, monster);
}

function defeatMonster(state, monster) {
  if (!monster.alive) return;
  monster.alive = false;
  state.kills += 1;
  appendResultEvent(state, "monster-defeated", { monsterId: monster.id });
}

function findPlantTarget(state, plant) {
  return state.monsters.find(monster => monster.alive && !monster.charmed &&
    monster.row === plant.row && monster.localX > plant.localX &&
    monster.localX <= PHASE_ONE_BOARD.laneWidth / 2 &&
    monster.localX - plant.localX <= plant.asset.combat.range) || null;
}

function spawnEnergyPickup(state, plant) {
  const pickupId = "pickup-" + state.nextPickupId++;
  state.pickups.push({
    id: pickupId,
    amount: plant.asset.combat.energyAmount,
    expiresAt: state.timeMs + PHASE_ONE_TIMING.energyPickupTtlMs,
    alive: true
  });
  appendResultEvent(state, "energy-spawned", { pickupId, amount: plant.asset.combat.energyAmount });
}

function updatePlants(state, deltaMs) {
  for (const plant of state.plants) {
    if (!plant.alive) continue;
    const combat = plant.asset.combat;
    if (combat.mode === "blocker") continue;
    if (combat.mode === "energy") {
      plant.productionRemainingMs -= deltaMs;
      if (plant.productionRemainingMs <= 0) {
        plant.productionRemainingMs += combat.energyIntervalMs;
        spawnEnergyPickup(state, plant);
      }
      continue;
    }
    plant.cooldownMs -= deltaMs;
    plant.attackRemainingMs = Math.max(0, plant.attackRemainingMs - deltaMs);
    if (plant.attackTargetId && plant.attackRemainingMs === 0) {
      const target = state.monsters.find(monster => monster.id === plant.attackTargetId);
      if (target?.alive) {
        if (combat.mode === "projectile") {
          state.projectiles.push({
            kind: "plant",
            plantId: plant.id,
            targetId: target.id,
            row: plant.row,
            localX: plant.localX,
            targetLocalX: target.localX,
            speed: combat.projectileSpeed,
            damage: combat.damage,
            collisionRadius: combat.projectileCollisionRadius,
            effects: plant.asset.effects,
            alive: true
          });
          appendResultEvent(state, "plant-projectile-fired", { plantId: plant.id, monsterId: target.id });
        } else {
          applyPlantHit(state, plant, target, combat.damage);
        }
      }
      plant.attackTargetId = null;
    }
    if (plant.attackTargetId || plant.cooldownMs > 0) continue;
    const target = findPlantTarget(state, plant);
    if (!target || (combat.mode === "contact" && !target.isEating)) continue;
    plant.cooldownMs = combat.cooldownMs;
    plant.attackTargetId = target.id;
    plant.attackRemainingMs = plant.asset.impactDelayMs;
    if (plant.attackRemainingMs === 0) {
      if (combat.mode === "projectile") {
        state.projectiles.push({
          kind: "plant", plantId: plant.id, targetId: target.id, row: plant.row,
          localX: plant.localX, targetLocalX: target.localX, speed: combat.projectileSpeed,
          damage: combat.damage, collisionRadius: combat.projectileCollisionRadius,
          effects: plant.asset.effects, alive: true
        });
        plant.attackTargetId = null;
        appendResultEvent(state, "plant-projectile-fired", { plantId: plant.id, monsterId: target.id });
      } else {
        applyPlantHit(state, plant, target, combat.damage);
        plant.attackTargetId = null;
      }
    }
  }
}

function updateFarmerEmergencyMode(state) {
  state.farmer.emergencyMode = state.farmer.hasPlantedDefender &&
    !state.plants.some(plant => plant.alive &&
      (plant.asset.combat.mode === "blocker" || plant.asset.combat.blocksMonsters));
}

function selectBlocker(state, monster) {
  const blockers = state.plants.filter(plant => plant.alive && plant.row === monster.row &&
    plant.localX <= monster.localX + getBiteReach(state, monster, plant));
  return blockers.sort((a, b) => b.localX - a.localX)[0] || null;
}

function getBiteReach(state, monster, plant) {
  if (Number.isFinite(plant.asset.biteReach)) return plant.asset.biteReach;
  const nodes = state.snapshot.boardControlPoints;
  const row = plant.row;
  const plantLaneY = battleGridCellCenter(nodes, 0, row).y;
  const adjacentPlantLaneY = battleGridCellCenter(
    nodes, 0, row < PHASE_ONE_BOARD.rows - 1 ? row + 1 : row - 1
  ).y;
  const plantPerspective = Math.max(0.62, Math.min(1.08,
    Math.abs(adjacentPlantLaneY - plantLaneY) / 54));
  const plantSize = Math.max(0.25, Math.min(2,
    (Number(plant.asset.combat.sizePercent) || 100) / 100));
  const plantWidth = Math.min(
    88 * plantPerspective * plantSize * plant.asset.visualWidthPx / plant.asset.visualHeightPx,
    100 * plantPerspective * plantSize
  );
  const monsterLaneY = battleGridCellCenter(nodes, 0, monster.row).y;
  const adjacentMonsterLaneY = battleGridCellCenter(
    nodes, 0, monster.row < PHASE_ONE_BOARD.rows - 1 ? monster.row + 1 : monster.row - 1
  ).y;
  const monsterLaneGap = Math.abs(adjacentMonsterLaneY - monsterLaneY);
  const monsterScale = Math.max(0.28, Math.min(0.62, monsterLaneGap / 108));
  const monsterWidth = PHASE_ONE_MONSTER_RENDER_BOUNDS.width *
    monsterScale * monster.profile.widthScale * 0.72;
  const x1 = battleLanePoint(nodes, PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows,
    plant.localX, plant.row).x;
  const x2 = battleLanePoint(nodes, PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows,
    plant.localX + 1, plant.row).x;
  const pixelsPerLaneUnit = Math.max(0.01, Math.abs(x2 - x1));
  return (monsterWidth / 2 + plantWidth / 2 + 10) / pixelsPerLaneUnit;
}

function hasMonsterProjectileEvent(monster, eventId) {
  const event = monster.asset.monsterBehavior.events[eventId];
  return Boolean(event?.enabled !== false && event?.steps.some(step => step.kind === "projectile"));
}

function fireAuthoredProjectile(state, monster, attackId, target) {
  const attack = monster.asset.attacks.find(item => item.id === attackId);
  if (!monster.alive || !attack?.enabled || attack.kind !== "projectile" || !target?.alive) return false;
  const projectile = attack.projectile;
  if (!projectile?.assetId || projectile.trajectoryType !== "straight") return false;
  if ((monster.authoredProjectileCooldowns.get(attack.id) || 0) > state.timeMs) return false;
  const targetKind = state.monsters.includes(target) ? "monster" : "plant";
  const start = battleLanePoint(
    state.snapshot.boardControlPoints, PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows,
    monster.localX, monster.row
  );
  const end = battleLanePoint(
    state.snapshot.boardControlPoints, PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows,
    target.localX, target.row
  );
  state.projectiles.push({
    kind: "monster",
    monsterId: monster.id,
    targetId: target.id,
    targetKind,
    row: target.row,
    startX: start.x + projectile.launchOffsetX,
    startY: start.y + projectile.launchOffsetY,
    endX: end.x + projectile.targetOffsetX,
    endY: end.y + projectile.targetOffsetY,
    targetOffsetX: projectile.targetOffsetX,
    targetOffsetY: projectile.targetOffsetY,
    trajectory: {
      type: projectile.trajectoryType,
      curveX: projectile.curveX,
      curveY: projectile.curveY,
      height: 0
    },
    progress: 0,
    speed: projectile.speed,
    damage: monster.damage * attack.damageMultiplier,
    collisionRadius: projectile.collisionRadius,
    attackId: attack.id,
    alive: true,
    source: monster
  });
  monster.authoredProjectileCooldowns.set(attack.id,
    state.timeMs + Math.max(250, attack.cooldownMs || 1800));
  appendResultEvent(state, "monster-projectile-fired", { monsterId: monster.id, targetId: target.id });
  return true;
}

function triggerMonsterEvent(state, monster, eventId, target = null) {
  const event = monster.asset.monsterBehavior.events[eventId];
  if (!event || event.enabled === false) return;
  const existing = state.pendingMonsterEvents.filter(item =>
    item.monster === monster && item.eventId === eventId);
  if (eventId === "attack" && existing.length) return;
  state.pendingMonsterEvents = state.pendingMonsterEvents.filter(item =>
    item.monster !== monster || item.eventId !== eventId);
  for (const step of event.steps) {
    if (step.kind !== "projectile" && step.atMs <= 0) continue;
    if (step.atMs <= 0) {
      fireAuthoredProjectile(state, monster, step.attackId, target);
      continue;
    }
    state.pendingMonsterEvents.push({
      dueTick: state.tick + Math.max(0, Math.ceil(step.atMs / COMBAT_SIMULATION_STEP_MS) - 1),
      monster,
      target,
      eventId,
      step
    });
  }
}

function updatePendingMonsterEvents(state) {
  const due = state.pendingMonsterEvents
    .filter(item => item.dueTick <= state.tick)
    .sort((a, b) => a.dueTick - b.dueTick);
  state.pendingMonsterEvents = state.pendingMonsterEvents.filter(item => item.dueTick > state.tick);
  for (const item of due) {
    if (item.step.kind === "projectile") {
      fireAuthoredProjectile(state, item.monster, item.step.attackId, item.target);
    }
  }
}

function getStatusModifiers(state, monster, deltaMs) {
  let speedMultiplier = 1;
  let attackMultiplier = 1;
  let stunned = false;
  let charmed = false;
  let damage = 0;
  for (const [id, status] of monster.statuses) {
    status.remainingMs -= deltaMs;
    if (status.remainingMs <= 0) {
      monster.statuses.delete(id);
      continue;
    }
    monster.charmed = charmed;
    speedMultiplier *= status.movementMultiplier;
    attackMultiplier *= status.attackMultiplier;
    stunned ||= status.stunned;
    charmed ||= status.charmed;
    const accumulated = status.damageRemainder + status.damagePerSecond * deltaMs / 1000;
    const wholeDamage = Math.floor(accumulated);
    status.damageRemainder = accumulated - wholeDamage;
    damage += wholeDamage * getEntityDamageMultiplier(monster, status.ignoreArmor);
  }
  if (damage > 0) {
    monster.hp = applyHitPointsDamage(monster.hp, damage).hp;
    if (monster.hp <= 0) defeatMonster(state, monster);
  }
  return { speedMultiplier, attackMultiplier, stunned, charmed };
}

function thawMonster(state, monster) {
  if (monster.freezeHits > 0) {
    appendResultEvent(state, "freeze-thawed", { monsterId: monster.id });
  }
  monster.freezeHits = 0;
  monster.freezeDecayMs = 0;
  monster.freezeFullHoldMs = 0;
  monster.freezeRecoveryMs = 0;
  monster.freezeFrameIndex = 0;
  monster.freezeRequiredHits = 5;
}

function updateFreezeState(state, monster, deltaMs, isBeingEaten) {
  if (monster.freezeHits <= 0) return { speedMultiplier: 1, attackMultiplier: 1, frozen: false };
  const requiredHits = Math.max(1, monster.freezeRequiredHits || 5);
  if (monster.freezeHits >= requiredHits) {
    if (!isBeingEaten) {
      if (monster.freezeFullHoldMs > 0) {
        monster.freezeFullHoldMs = Math.max(0, monster.freezeFullHoldMs - deltaMs);
        if (monster.freezeFullHoldMs === 0) {
          monster.freezeRecoveryMs = monster.freezeRecoveryIntervalMs;
        }
      } else if (monster.freezeRecoveryMs > 0) {
        monster.freezeRecoveryMs -= deltaMs;
        if (monster.freezeRecoveryMs <= 0) {
          const frameStep = Math.max(1, Math.round(8 / Math.max(1, requiredHits - 1)));
          monster.freezeFrameIndex = Math.max(0, monster.freezeFrameIndex - frameStep);
          monster.freezeHits = monster.freezeFrameIndex > 0
            ? Math.max(1, Math.round((monster.freezeFrameIndex / 8) * (requiredHits - 1)) + 1)
            : 0;
          if (monster.freezeHits > 0) {
            monster.freezeRecoveryMs = monster.freezeRecoveryIntervalMs;
          } else {
            thawMonster(state, monster);
            return { speedMultiplier: 1, attackMultiplier: 1, frozen: false };
          }
        }
      }
    }
    return { speedMultiplier: 0, attackMultiplier: 0, frozen: true };
  }
  if (!isBeingEaten && monster.freezeDecayMs > 0) {
    monster.freezeDecayMs = Math.max(0, monster.freezeDecayMs - deltaMs);
    if (monster.freezeDecayMs === 0) {
      thawMonster(state, monster);
      return { speedMultiplier: 1, attackMultiplier: 1, frozen: false };
    }
  }
  const multipliers = [0.8, 0.6, 0.4, 0.2];
  const multiplier = multipliers[Math.min(monster.freezeHits - 1, multipliers.length - 1)];
  return { speedMultiplier: multiplier, attackMultiplier: multiplier, frozen: false };
}

function updateIceEaters(state, deltaMs) {
  const iceEaters = new Map();
  for (const monster of state.monsters) {
    monster.isEatingIce = false;
    if (!monster.alive || monster.freezeHits < 1) continue;
    const eater = state.monsters
      .filter(candidate => candidate.alive && !candidate.charmed &&
        !Array.from(candidate.statuses.values()).some(status => status.stunned) &&
        candidate.freezeHits === 0 &&
        candidate !== monster && candidate.row === monster.row &&
        candidate.localX > monster.localX && candidate.localX - monster.localX <= 92)
      .sort((a, b) => a.localX - b.localX)[0];
    if (eater) iceEaters.set(eater, monster);
  }
  for (const [eater, frozen] of iceEaters) {
    eater.isEatingIce = true;
    eater.attackCooldownMs = 0;
    frozen.iceBiteCooldownMs -= deltaMs;
    if (frozen.iceBiteCooldownMs > 0) continue;
    frozen.freezeHits = Math.max(0, frozen.freezeHits - 1);
    frozen.freezeFrameIndex = frozen.freezeHits > 0
      ? Math.round(((frozen.freezeHits - 1) / Math.max(1, frozen.freezeRequiredHits - 1)) * 8)
      : 0;
    frozen.iceBiteCooldownMs = 3600;
    if (frozen.freezeHits === 0) {
      thawMonster(state, frozen);
      frozen.iceBiteCooldownMs = 0;
    } else {
      frozen.freezeFullHoldMs = 0;
      frozen.freezeRecoveryMs = 0;
    }
  }
  return iceEaters;
}

function updateMonsters(state, deltaMs) {
  const iceEaters = updateIceEaters(state, deltaMs);
  for (const monster of state.monsters) {
    if (!monster.alive) continue;
    const status = getStatusModifiers(state, monster, deltaMs);
    if (!monster.alive) continue;
    if (monster.hitStopRemainingMs > 0) {
      monster.hitStopRemainingMs = Math.max(0, monster.hitStopRemainingMs - deltaMs);
      continue;
    }
    if (iceEaters.has(monster)) continue;
    const freeze = updateFreezeState(
      state, monster, deltaMs, Array.from(iceEaters.values()).includes(monster)
    );
    status.speedMultiplier *= freeze.speedMultiplier;
    status.attackMultiplier *= freeze.attackMultiplier;
    if (freeze.frozen) status.stunned = true;
    monster.attackCooldownMs -= deltaMs * status.attackMultiplier;
    const blocker = status.charmed ? null : selectBlocker(state, monster);
    if (status.charmed) {
      monster.isJumping = false;
      monster.jumpElapsedMs = 0;
      const target = state.monsters.filter(other => other.alive && !other.charmed &&
        other !== monster && other.row === monster.row && other.localX > monster.localX)
        .sort((a, b) => a.localX - b.localX)[0];
      if (target) {
        const range = Math.max(28, monster.profile.attackRange || 75);
        if (target.localX - monster.localX <= range && monster.attackCooldownMs <= 0) {
          const damage = Math.max(1, Math.round(monster.damage * getEntityDamageMultiplier(target)));
          triggerMonsterEvent(state, monster, "attack", target);
          target.hp = applyHitPointsDamage(target.hp, damage).hp;
          monster.attackCooldownMs = monster.attackIntervalMs;
          appendResultEvent(state, "charmed-attack", { monsterId: monster.id, targetId: target.id });
          if (target.hp <= 0) defeatMonster(state, target);
        } else {
          monster.localX += Math.min(Math.max(0, target.localX - range - monster.localX),
            monster.speed * status.speedMultiplier * deltaMs / 1000);
        }
      }
      continue;
    }
    const projectileAttack = monster.asset.attacks.find(item => item.enabled && item.kind === "projectile") || null;
    const attackRange = Math.max(24,
      projectileAttack?.projectile?.range || monster.profile.attackRange || 170);
    const hasRangedAttack = Boolean(projectileAttack?.projectile?.assetId);
    const rangedBlockerX = blocker && hasRangedAttack
      ? blocker.localX + attackRange
      : blocker?.localX ?? null;
    const biteReach = blocker ? getBiteReach(state, monster, blocker) : 0;
    if (blocker && hasRangedAttack &&
        monster.localX - blocker.localX > biteReach &&
        monster.localX - blocker.localX <= attackRange) {
      if (monster.attackCooldownMs <= 0 && status.attackMultiplier > 0) {
        const hasEventProjectile = hasMonsterProjectileEvent(monster, "attack");
        triggerMonsterEvent(state, monster, "attack", blocker);
        if (!hasEventProjectile) fireAuthoredProjectile(state, monster, projectileAttack.id, blocker);
        const projectileAttacks = monster.asset.attacks.filter(item =>
          item.enabled && item.kind === "projectile");
        monster.attackCooldownMs = hasEventProjectile
          ? Math.min(...projectileAttacks.map(item => item.cooldownMs || 1800))
          : (projectileAttack.cooldownMs || monster.attackIntervalMs);
      }
      continue;
    }
    const meleeAttack = monster.asset.attacks.length
      ? monster.asset.attacks.find(item => item.enabled && item.kind === "melee")
      : { damageMultiplier: 1, cooldownMs: null };
    if (blocker && meleeAttack && monster.localX - blocker.localX <= biteReach) {
      monster.isJumping = false;
      monster.jumpElapsedMs = 0;
      monster.isEating = true;
      if (monster.attackCooldownMs <= 0 && status.attackMultiplier > 0) {
        const damage = Math.max(0, Math.round(monster.damage * (meleeAttack.damageMultiplier ?? 1)));
        triggerMonsterEvent(state, monster, "attack", blocker);
        blocker.hp = applyHitPointsDamage(blocker.hp, damage).hp;
        monster.attackCooldownMs = meleeAttack.cooldownMs || monster.attackIntervalMs;
        appendResultEvent(state, "monster-bite", { monsterId: monster.id, plantId: blocker.id, damage });
        if (blocker.hp <= 0) {
          blocker.alive = false;
          appendResultEvent(state, "plant-destroyed", { plantId: blocker.id });
          updateFarmerEmergencyMode(state);
        }
      }
      continue;
    }
    monster.isEating = false;
    if (!blocker && monster.localX <= PHASE_ONE_BOARD.homeLocalX + 34) {
      state.status = "defeat";
      appendResultEvent(state, "battle-defeat", { monsterId: monster.id });
      return;
    }
    const jumpProfile = monster.profile;
    const jumpEnabled = !monster.isEating && status.speedMultiplier > 0 &&
      isSingleImageMonsterJumpEnabled(monster.asset.singleImageProfile);
    const jumpRanges = resolveSingleImageMonsterJumpRandomRanges(jumpProfile);
    const jumpWillStart = jumpEnabled && !monster.isJumping &&
      monster.jumpCooldownMs - deltaMs <= 0;
    const jumpWillLand = jumpEnabled && monster.isJumping &&
      monster.jumpElapsedMs + deltaMs >= monster.jumpDurationMs;
    const jump = resolveSingleImageMonsterJumpStep({
      isJumping: monster.isJumping,
      cooldownMs: monster.jumpCooldownMs,
      elapsedMs: monster.jumpElapsedMs,
      durationMs: monster.jumpDurationMs,
      deltaMs,
      speedMultiplier: Math.max(1, Number(jumpProfile.jumpSpeedMultiplier) || 1.12),
      visualHeight: 34,
      visualScale: 1,
      nextDurationMs: jumpWillStart
        ? state.random.nextInt(jumpRanges.durationMinMs, jumpRanges.durationMaxMs)
        : null,
      nextCooldownMs: jumpWillLand
        ? state.random.nextInt(jumpRanges.cooldownMinMs, jumpRanges.cooldownMaxMs)
        : null,
      enabled: jumpEnabled
    });
    monster.isJumping = jump.isJumping;
    monster.jumpCooldownMs = jump.cooldownMs;
    monster.jumpElapsedMs = jump.elapsedMs;
    monster.jumpDurationMs = jump.durationMs;
    const step = resolveMonsterLaneStep({
      localX: monster.localX,
      speed: status.stunned ? 0 : monster.speed * status.speedMultiplier * jump.movementMultiplier,
      deltaSeconds: deltaMs / 1000,
      blockerLocalX: rangedBlockerX,
      biteReach: blocker && rangedBlockerX === blocker.localX ? biteReach : 0
    });
    monster.localX = step.localX;
  }
  state.monsters = state.monsters.filter(monster => monster.alive);
}

function updateProjectiles(state, deltaMs) {
  for (const shot of state.projectiles) {
    if (!shot.alive) continue;
    if (shot.kind === "monster") {
      const target = shot.targetKind === "monster"
        ? state.monsters.find(monster => monster.id === shot.targetId && monster.alive)
        : state.plants.find(plant => plant.id === shot.targetId && plant.alive);
      if (!target || target.row !== shot.row || !shot.source.alive) {
        shot.alive = false;
        continue;
      }
      const end = battleLanePoint(
        state.snapshot.boardControlPoints, PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows,
        target.localX, target.row
      );
      shot.endX = end.x + (shot.targetOffsetX || 0);
      shot.endY = end.y + (shot.targetOffsetY || 0);
      const distance = Math.max(1, Math.hypot(shot.endX - shot.startX, shot.endY - shot.startY));
      shot.progress = Math.min(1, shot.progress + (shot.speed * deltaMs / 1000) / distance);
      const point = getProjectileTrajectoryPoint({
        progress: shot.progress,
        startX: shot.startX,
        startY: shot.startY,
        endX: shot.endX,
        endY: shot.endY,
        trajectory: shot.trajectory
      });
      if (shot.progress < 1 && Math.hypot(point.x - shot.endX, point.y - shot.endY) > shot.collisionRadius) continue;
      shot.alive = false;
      triggerMonsterEvent(state, shot.source, "projectile-impact", target);
      if (shot.targetKind === "monster") {
        target.hp = applyHitPointsDamage(target.hp, shot.damage).hp;
        target.hitStopRemainingMs = target.freezeHits > 0 ? target.hitStopRemainingMs : 80;
        appendResultEvent(state, "monster-damaged", { monsterId: target.id, attackerId: shot.source.id, damage: shot.damage });
        if (target.hp <= 0) defeatMonster(state, target);
      } else {
        target.hp = applyHitPointsDamage(target.hp, shot.damage).hp;
        appendResultEvent(state, "plant-damaged", { plantId: target.id, monsterId: shot.source.id, damage: shot.damage });
        if (target.hp <= 0) {
          target.alive = false;
          appendResultEvent(state, "plant-destroyed", { plantId: target.id });
          updateFarmerEmergencyMode(state);
        }
      }
      continue;
    }
    const target = state.monsters.find(monster => monster.id === shot.targetId && monster.alive);
    if (!target || target.row !== shot.row) {
      shot.alive = false;
      continue;
    }
    shot.targetLocalX = shot.direction === -1
      ? Math.min(shot.localX - 1, target.localX)
      : Math.max(shot.localX + 1, target.localX);
    if (shot.direction === -1) {
      shot.localX -= shot.speed * deltaMs / 1000;
      if (shot.localX - shot.collisionRadius > shot.targetLocalX) continue;
    } else {
      shot.localX = resolveProjectileLaneStep({
        localX: shot.localX,
        speed: shot.speed,
        deltaSeconds: deltaMs / 1000
      });
      if (shot.localX + shot.collisionRadius < shot.targetLocalX) continue;
    }
    shot.alive = false;
    if (shot.kind === "plant") {
      const plant = state.plants.find(item => item.id === shot.plantId);
      if (plant?.alive) applyPlantHit(state, plant, target, shot.damage);
    }
  }
  state.projectiles = state.projectiles.filter(shot => shot.alive);
}

function processAction(state, event) {
  if (event.type === "select-plant") {
    const entry = state.stagePlantsById.get(event.plantId);
    if (!entry || entry.enabled === false || entry.unlocked === false || !state.plantById.has(event.plantId)) {
      throw new TypeError("PLANT_NOT_AVAILABLE");
    }
    state.selectedPlantId = event.plantId;
    appendResultEvent(state, "plant-selected", { plantId: event.plantId });
  } else if (event.type === "plant") {
    beginPlanting(state, event);
  } else if (event.type === "uproot") {
    const plant = state.plants.find(item => item.alive && item.col === event.col && item.row === event.row);
    if (!plant) throw new TypeError("NO_PLANT_TO_UPROOT");
    const uproot = resolvePlantUproot({
      energy: state.energy,
      plant: {
        ...plant,
        studioPlant: { combat: { energyCost: plant.asset.combat.energyCost } }
      }
    });
    if (!uproot.ok) throw new TypeError(uproot.reason);
    plant.alive = false;
    state.energy = uproot.energy;
    updateFarmerEmergencyMode(state);
    appendResultEvent(state, "plant-uprooted", { plantId: plant.id, refund: uproot.refund });
  } else if (event.type === "collect-energy") {
    const pickup = state.pickups.find(item => item.id === event.pickupId && item.alive);
    if (!pickup || pickup.expiresAt <= state.timeMs) throw new TypeError("ENERGY_PICKUP_UNAVAILABLE");
    const collected = resolveEnergyPickup(state.energy, pickup.amount);
    state.energy = collected.energy;
    pickup.alive = false;
    appendResultEvent(state, "energy-collected", { pickupId: pickup.id, amount: collected.collected });
  } else if (event.type === "farmer-move") {
    if (state.farmer.busyUntil > state.timeMs) throw new TypeError("FARMER_BUSY");
    state.farmer.move = {
      dx: event.dx,
      dy: event.dy,
      remainingTicks: event.durationTicks
    };
  } else if (event.type === "club-attack") {
    if (state.farmer.busyUntil > state.timeMs) throw new TypeError("FARMER_BUSY");
    if (!state.farmer.emergencyMode || state.plants.some(plant => plant.alive &&
      (plant.asset.combat.mode === "blocker" || plant.asset.combat.blocksMonsters))) {
      throw new TypeError("CLUB_ATTACK_NOT_AVAILABLE");
    }
    const farmerBoard = battleBoardCoordinates(state.snapshot.boardControlPoints,
      PHASE_ONE_BOARD.columns, PHASE_ONE_BOARD.rows, state.farmer.x, state.farmer.y);
    const row = Math.max(0, Math.min(PHASE_ONE_BOARD.rows - 1,
      Math.floor(farmerBoard.v * PHASE_ONE_BOARD.rows)));
    const targetOptions = state.monsters.map(monster => ({
      ...monster,
      x: battleLanePoint(state.snapshot.boardControlPoints, PHASE_ONE_BOARD.columns,
        PHASE_ONE_BOARD.rows, monster.localX, monster.row).x
    }));
    const target = selectFarmerMeleeTarget({
      monsters: targetOptions,
      row,
      farmerX: state.farmer.x,
      reach: PHASE_ONE_FARMER.clubReachPx
    });
    if (target) {
      const currentTarget = state.monsters.find(monster => monster.id === target.id);
      currentTarget.hp = applyHitPointsDamage(currentTarget.hp,
        PHASE_ONE_FARMER.clubDamage * getEntityDamageMultiplier(currentTarget)).hp;
      appendResultEvent(state, "farmer-club-hit", { monsterId: target.id });
      if (currentTarget.hp <= 0) defeatMonster(state, currentTarget);
    } else {
      appendResultEvent(state, "farmer-club-missed");
    }
  }
}

function beginNextWave(state) {
  const next = findNextConfiguredMonsterWave(state.groups, state.wave + 1,
    Math.max(...state.groups.map(group => group.wave)));
  if (!next) {
    state.status = "victory";
    appendResultEvent(state, "battle-victory");
    return;
  }
  state.wave = next;
  state.waveIntermissionMs = PHASE_ONE_TIMING.waveIntermissionMs;
  state.waveElapsedMs = 0;
  appendResultEvent(state, "wave-started", { wave: next });
}

function stepSimulation(state, deltaMs) {
  state.tick += 1;
  state.timeMs = state.tick * COMBAT_SIMULATION_STEP_MS;
  for (const [plantId, cooldownUntil] of state.seedCooldowns) {
    if (cooldownUntil <= state.timeMs) state.seedCooldowns.delete(plantId);
  }
  for (const event of state.pendingInput.get(state.tick) || []) processAction(state, event);
  const target = state.farmer.target;
  if (target?.kind === "plant" && state.timeMs >= target.placementAt) {
    placePlant(state, target);
  } else if (target?.returnAt && state.timeMs >= target.returnAt) {
    state.farmer.x = target.returnPosition.x;
    state.farmer.y = target.returnPosition.y;
    state.farmer.target = null;
    state.farmer.busyUntil = state.timeMs;
  }
  if (state.farmer.move) {
    const move = state.farmer.move;
    const laneTop = battleGridCellCenter(state.snapshot.boardControlPoints, 0, 0).y;
    const laneBottom = battleGridCellCenter(
      state.snapshot.boardControlPoints, 0, PHASE_ONE_BOARD.rows - 1
    ).y;
    const movement = PHASE_ONE_FARMER.movementBounds;
    state.farmer.x = Math.max(movement.minX, Math.min(movement.maxX,
      state.farmer.x + move.dx * PHASE_ONE_FARMER.movementSpeedPxPerSecond * deltaMs / 1000));
    state.farmer.y = Math.max(laneTop - movement.lanePaddingPx,
      Math.min(laneBottom + movement.lanePaddingPx,
        state.farmer.y + move.dy * PHASE_ONE_FARMER.movementSpeedPxPerSecond * deltaMs / 1000));
    move.remainingTicks -= 1;
    if (move.remainingTicks <= 0) state.farmer.move = null;
  }
  const intermissionBefore = state.waveIntermissionMs;
  state.waveIntermissionMs = Math.max(0, state.waveIntermissionMs - deltaMs);
  if (state.waveIntermissionMs === 0) {
    groupStep(state, Math.max(0, deltaMs - intermissionBefore));
  }
  updatePlants(state, deltaMs);
  updateMonsters(state, deltaMs);
  if (state.status !== "running") return;
  updatePendingMonsterEvents(state);
  updateProjectiles(state, deltaMs);
  for (const pickup of state.pickups) {
    if (pickup.alive && pickup.expiresAt <= state.timeMs) {
      pickup.alive = false;
      appendResultEvent(state, "energy-expired", { pickupId: pickup.id });
    }
  }
  state.pickups = state.pickups.filter(pickup => pickup.alive);
  if (allGroupsScheduled(state) && state.monsters.length === 0) beginNextWave(state);
}

export function runCombatReplay({ snapshot, seed, input } = {}) {
  assert(isRecord(snapshot), "INVALID_COMBAT_SNAPSHOT");
  assert(approvedSnapshots.has(snapshot) && Object.isFrozen(snapshot) && snapshot.version === COMBAT_REPLAY_VERSION &&
    snapshot.contractVersion === PHASE_ONE_COMBAT_CONTRACT_VERSION, "UNSUPPORTED_COMBAT_SNAPSHOT");
  assert(typeof snapshot.sourceCommitSha === "string" && SHA_PATTERN.test(snapshot.sourceCommitSha), "INVALID_SOURCE_COMMIT_SHA");
  assert(snapshot.stage?.published === true, "STAGE_NOT_PUBLISHED");
  normalizeSimulationSeed(seed);
  validateReplayInput(input, snapshot);

  const state = createSimulationState(snapshot, seed);
  state.snapshot = snapshot;
  state.stagePlantsById = new Map(snapshot.stage.plants.map(entry => [entry.id, entry]));
  for (const event of input.events) {
    const list = state.pendingInput.get(event.tick) || [];
    list.push(event);
    state.pendingInput.set(event.tick, list);
  }
  appendResultEvent(state, "battle-started", { stageId: snapshot.stageId, wave: state.wave });
  for (let tick = 0; tick <= snapshot.durationTicks && state.status === "running"; tick += 1) {
    if (tick === 0) {
      for (const event of state.pendingInput.get(0) || []) processAction(state, event);
      continue;
    }
    stepSimulation(state, COMBAT_SIMULATION_STEP_MS);
  }

  return cloneAndFreeze({
    status: state.status === "running" ? "incomplete" : state.status,
    victory: state.status === "victory",
    kills: state.kills,
    energy: state.energy,
    tick: state.tick,
    wave: state.wave,
    remainingMonsters: state.monsters.filter(monster => monster.alive).length,
    plants: state.plants.filter(plant => plant.alive).map(plant => ({
      id: plant.id, assetId: plant.assetId, col: plant.col, row: plant.row, hp: plant.hp
    })),
    events: state.events
  });
}

export function validateCombatReplayInput(input, snapshot) {
  validateReplayInput(input, snapshot);
  return true;
}
