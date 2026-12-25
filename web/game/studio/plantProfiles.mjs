import { normalizeProjectilePathPoints } from "./projectileTrajectory.mjs";
import { resolveMonsterStatusEffectId } from "./monsterStatusEffects.mjs";
export const STUDIO_PLANT_BEHAVIORS = Object.freeze({
  projectile: Object.freeze({ label: "إطلاق مقذوفات", description: "يطلق قذيفة مرتبطة بهذه النبتة." }),
  blocker: Object.freeze({ label: "حاجز دفاعي", description: "يمتص عضّات الوحوش ويوقف تقدمها دون إطلاق مقذوفات." }),
  melee: Object.freeze({ label: "هجوم قريب", description: "يضرب أقرب وحش في المسار عندما يدخل نطاق الهجوم." }),
  contact: Object.freeze({ label: "ضرر تلامسي", description: "يلحق الضرر بالوحش أثناء توقفه لعض النبتة." }),
  energy: Object.freeze({ label: "منتج طاقة", description: "ينتج وحدات طاقة قابلة للجمع على فترات محددة." })
});

const LIMITS = Object.freeze({
  energyCost: [0, 250],
  hp: [1, 5000],
  cooldownMs: [250, 30000],
  damage: [1, 1000],
  range: [1, 1121],
  projectileSpeed: [0, 1200],
  projectileHeight: [-300, 300],
  projectileRotation: [-360, 360],
  projectileRotationOffset: [-360, 360],
  projectileRotationSmoothing: [0, 100],
  projectileCollisionRadius: [4, 100],
  projectileSizePercent: [25, 200],
  energyAmount: [1, 100],
  energyIntervalMs: [1000, 120000],
  sizePercent: [100, 1000]
});

function boundedNumber(value, field, fallback) {
  const numeric = Number(value ?? fallback);
  const [min, max] = LIMITS[field];
  if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
    throw new RangeError(`Invalid character combat setting: ${field} must be between ${min} and ${max}.`);
  }
  return Math.round(numeric);
}

export function createStudioPlantCombatProfile({
  projectile = null,
  behavior = "melee",
  statusEffectId = null,
  energyCost = 60,
  hp = 150,
  cooldownMs = 1800,
  attackCount = 1,
  attackCooldownsMs = null,
  damage = 30,
  range = 500,
  rangeStage = 8,\n  rangeStageUserEdited = false,
  projectileSpeed = 280,
  projectileHeight = 0,
  projectileEffectColor = "#ffc247",
  projectileRotation = 0,
  projectileRotationMode = "auto",
  projectileRotationOffset = 0,
  projectileRotationSmoothing = 35,
  projectileRotationKeyframes = null,
  projectileTrajectoryType = "arc",
  projectilePathPoints = null,
  projectileCurveX = 0,
  projectileCurveY = 110,
  projectileLaunchOffsetX = 14,
  projectileLaunchOffsetY = -30,
  projectileTargetOffsetX = 0,
  projectileTargetOffsetY = 0,
  projectileCollisionRadius = 22,
  projectileSizePercent = 100,
  projectileBaked = false,
  energyAmount = 15,
  energyIntervalMs = 12000,
  sizePercent = 100
} = {}) {
  const mode = behavior;
  const normalizedAttackCount = Number(attackCount);
  if (!Number.isInteger(normalizedAttackCount) || normalizedAttackCount < 1 || normalizedAttackCount > 8) {
    throw new RangeError("attackCount must be an integer from 1 to 8.");
  }
  if (attackCooldownsMs != null && !Array.isArray(attackCooldownsMs)) {
    throw new RangeError("attackCooldownsMs must be an array when provided.");
  }
  const normalizedCooldowns = Array.from({ length: normalizedAttackCount }, (_, index) => {
    const raw = Array.isArray(attackCooldownsMs) ? attackCooldownsMs[index] : null;
    const value = Number(raw ?? cooldownMs);
    if (!Number.isFinite(value) || value < 100 || value > 120000) {
      throw new RangeError("Each attack cooldown must be between 100 and 120000 milliseconds.");
    }
    return Math.round(value);
  });
  if (mode !== "projectile" && !Object.hasOwn(STUDIO_PLANT_BEHAVIORS, mode)) {
    throw new RangeError("Choose a supported attack or defense behavior for this character.");
  }
  if (mode === "projectile" && (!projectile?.path || !projectile?.id)) {
    throw new RangeError("A projectile character must have an associated projectile asset.");
  }
  const projectileFrameCount = Number(projectile?.frameCount ?? 1);
  const projectileRows = Number(projectile?.rows ?? 1);
  const projectileColumns = Number(projectile?.columns ?? 1);
  if (mode === "projectile" && (
    !Number.isInteger(projectileFrameCount) || projectileFrameCount < 1 || projectileFrameCount > 24 ||
    !Number.isInteger(projectileRows) || projectileRows < 1 ||
    !Number.isInteger(projectileColumns) || projectileColumns < 1 ||
    projectileRows * projectileColumns !== projectileFrameCount
  )) {
    throw new RangeError("Projectile Sprite Sheet frame count must match its rows × columns (1–24 frames).");
  }

  return Object.freeze({
    mode,
    statusEffectId: mode !== "projectile" || statusEffectId == null || statusEffectId === "" ? null : (() => { const id = resolveMonsterStatusEffectId(String(statusEffectId)); if (!id) throw new RangeError("Choose a supported monster status effect."); return id; })(),
    projectile: mode === "projectile" ? Object.freeze({
      id: String(projectile.id),
      path: String(projectile.path),
      filename: String(projectile.filename || ""),
      managed: projectile.managed === true,
      frameCount: projectileFrameCount,
      rows: projectileRows,
      columns: projectileColumns
    }) : null,
    energyCost: boundedNumber(energyCost, "energyCost", 60),
    hp: boundedNumber(hp, "hp", 150),
    cooldownMs: boundedNumber(cooldownMs, "cooldownMs", 1800),
    attackCount: normalizedAttackCount,
    attackCooldownsMs: Object.freeze(normalizedCooldowns),
    damage: mode === "blocker" || mode === "energy"
      ? 0
      : boundedNumber(damage, "damage", 30),
    range: boundedNumber(range, "range", 180),
    rangeStage: (() => { const stage = Number(rangeStage); if (!Number.isInteger(stage) || stage < 1 || stage > 8) throw new RangeError("rangeStage must be an integer from 1 to 8."); return stage; })(),\n    rangeStageUserEdited: rangeStageUserEdited === true,
    projectileSpeed: boundedNumber(projectileSpeed, "projectileSpeed", 280),
    projectileHeight: boundedNumber(projectileHeight, "projectileHeight", 0),
    projectileEffectColor: (() => { const color = String(projectileEffectColor ?? "#ffc247").trim().toLowerCase(); if (!/^#[0-9a-f]{6}$/.test(color)) throw new RangeError("Invalid character combat setting: projectileEffectColor must be a six-digit hex color."); return color; })(),
    projectileRotation: boundedNumber(projectileRotation, "projectileRotation", 0),
    projectileRotationMode: (() => { const value = String(projectileRotationMode || "auto"); if (!["fixed","auto","keyframed"].includes(value)) throw new RangeError("Invalid projectile rotation mode."); return value; })(),
    projectileRotationOffset: boundedNumber(projectileRotationOffset, "projectileRotationOffset", 0),
    projectileRotationSmoothing: boundedNumber(projectileRotationSmoothing, "projectileRotationSmoothing", 35),
    projectileRotationKeyframes: (() => {
      if (projectileRotationKeyframes == null) return [{ progress: 0, angle: 0 }, { progress: 1, angle: 0 }];
      if (!Array.isArray(projectileRotationKeyframes) || projectileRotationKeyframes.length < 2 || projectileRotationKeyframes.length > 12) throw new RangeError("Projectile rotation needs 2–12 keyframes.");
      const frames = projectileRotationKeyframes.map(frame => ({ progress: Number(frame.progress), angle: Number(frame.angle) }));
      if (frames.some(frame => !Number.isFinite(frame.progress) || frame.progress < 0 || frame.progress > 1 || !Number.isFinite(frame.angle) || frame.angle < -360 || frame.angle > 360)) throw new RangeError("Invalid projectile rotation keyframe.");
      frames.sort((a,b) => a.progress-b.progress);
      if (frames[0].progress !== 0 || frames[frames.length-1].progress !== 1 || frames.some((frame,index)=>index>0 && frame.progress-frames[index-1].progress<0.001)) throw new RangeError("Projectile rotation keyframes must span 0 to 1 with unique progress values.");
      return frames;
    })(),
    projectileTrajectoryType: (() => { const value = String(projectileTrajectoryType || "arc"); if (!["straight","arc","sine","bezier","custom"].includes(value)) throw new RangeError("Invalid projectile trajectory type."); return value; })(),
    projectilePathPoints: projectilePathPoints == null || (Array.isArray(projectilePathPoints) && projectilePathPoints.length === 0) ? null : normalizeProjectilePathPoints(projectilePathPoints),
    projectileCurveX: Math.max(-180, Math.min(180, Math.round(Number(projectileCurveX) || 0))),
    projectileCurveY: Math.max(-300, Math.min(300, Math.round(Number(projectileCurveY) || 0))),
    projectileLaunchOffsetX: Math.max(-300, Math.min(300, Math.round(Number(projectileLaunchOffsetX) || 0))),
    projectileLaunchOffsetY: Math.max(-300, Math.min(300, Math.round(Number(projectileLaunchOffsetY) || 0))),
    projectileTargetOffsetX: Math.max(-100, Math.min(100, Math.round(Number(projectileTargetOffsetX) || 0))),
    projectileTargetOffsetY: Math.max(-100, Math.min(100, Math.round(Number(projectileTargetOffsetY) || 0))),
    projectileCollisionRadius: boundedNumber(projectileCollisionRadius, "projectileCollisionRadius", 22),
    projectileSizePercent: boundedNumber(projectileSizePercent, "projectileSizePercent", 100),
    projectileBaked: projectileBaked === true,
    energyAmount: boundedNumber(energyAmount, "energyAmount", 15),
    energyIntervalMs: boundedNumber(energyIntervalMs, "energyIntervalMs", 12000),
    sizePercent: boundedNumber(sizePercent, "sizePercent", 100)
  });
}

export function validateStudioPlantCombatProfile(input) {
  try {
    return { valid: true, profile: createStudioPlantCombatProfile(input), errors: [] };
  } catch (error) {
    return { valid: false, profile: null, errors: [error.message] };
  }
}
