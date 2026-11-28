import { CHARACTER_ACTION_STATES, CHARACTER_EFFECT_STATES } from "./characterStateAnimations.mjs";

const RIG_CLIPS = Object.freeze({
  idle: "idle",
  walk: "move",
  run: "move",
  attack: "attack",
  hurt: "hit",
  death: "death"
});

const LEGACY_CLIPS = Object.freeze({
  idle: "idle",
  walk: "move",
  run: "move",
  attack: "attack"
});

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function findRigClip(rigProfile, clipId) {
  return Array.isArray(rigProfile?.clips) ? rigProfile.clips.find((clip) => clip?.id === clipId) || null : null;
}

function normalizeFireFrame(value) {
  if (value === null || value === undefined || value === "") return null;
  const frame = Number(value);
  return Number.isInteger(frame) && frame >= 0 ? frame : null;
}

function normalizeMuzzleOffset(value) {
  const offset = asObject(value);
  if (!Number.isFinite(Number(offset.x)) || !Number.isFinite(Number(offset.y))) return null;
  return { x: Number(offset.x), y: Number(offset.y) };
}

/**
 * Builds a derived V2 runtime view from the existing registry fields.
 * It deliberately does not write or persist a second character-data object.
 */
export function normalizeStudioCharacterData(asset = {}, kind = asset.type) {
  const id = String(asset.id || "");
  const stateAnimations = asObject(asset.stateAnimations);
  const animationProfile = asObject(asset.animationProfile);
  const rigProfile = asset.rigProfile && typeof asset.rigProfile === "object" ? asset.rigProfile : null;

  const resolveAction = (stateId) => {
    const rigClipId = RIG_CLIPS[stateId];
    const rigClip = rigClipId ? findRigClip(rigProfile, rigClipId) : null;
    if (rigClip) return { stateId, source: "rig", clipId: rigClipId, clip: rigClip };

    const sheet = asObject(stateAnimations[stateId]);
    if (sheet.path) {
      return {
        stateId,
        source: "state-sheet",
        animationKey: `studio-${kind}-${id}-state-${stateId}`,
        sheet
      };
    }

    const legacyKey = LEGACY_CLIPS[stateId];
    const legacyClip = legacyKey ? asObject(animationProfile[legacyKey]) : null;
    if (legacyClip && Object.keys(legacyClip).length) {
      return {
        stateId,
        source: "legacy-sheet",
        animationKey: kind === "plant" ? `studio-${id}-${legacyKey}` : `studio-${kind}-${id}-${legacyKey}`,
        clipKey: legacyKey,
        clip: legacyClip
      };
    }

    return { stateId, source: "none" };
  };

  const actions = Object.fromEntries(CHARACTER_ACTION_STATES.map(({ id: stateId }) => [stateId, resolveAction(stateId)]));
  const effects = Object.fromEntries(CHARACTER_EFFECT_STATES.map(({ id: stateId }) => {
    const sheet = asObject(stateAnimations[stateId]);
    return [stateId, sheet.path ? { stateId, source: "state-sheet", animationKey: `studio-${kind}-${id}-state-${stateId}`, sheet } : { stateId, source: "none" }];
  }));

  const combat = asObject(asset.combat);
  const projectileSource = asObject(combat.projectile);
  const projectile = Object.keys(projectileSource).length ? {
    ...projectileSource,
    fireFrame: normalizeFireFrame(projectileSource.fireFrame),
    muzzleOffset: normalizeMuzzleOffset(projectileSource.muzzleOffset)
  } : null;
  const legacyMuzzleOffset = {
    x: Number.isFinite(Number(combat.projectileLaunchOffsetX)) ? Number(combat.projectileLaunchOffsetX) : 14,
    y: Number.isFinite(Number(combat.projectileLaunchOffsetY)) ? Number(combat.projectileLaunchOffsetY) : -30
  };

  return {
    schemaVersion: 2,
    id,
    type: String(asset.type || kind || ""),
    animation: { actions, effects, animationProfile, rigProfile },
    weapon: {
      projectile,
      muzzleOffset: projectile?.muzzleOffset || legacyMuzzleOffset,
      fireFrame: projectile?.fireFrame ?? null
    },
    combat,
    monsterProfile: asObject(asset.monsterProfile)
  };
}

export function resolveStudioCharacterActionState(asset, stateId, kind = asset?.type) {
  return normalizeStudioCharacterData(asset, kind).animation.actions[String(stateId || "")] || { stateId, source: "none" };
}
