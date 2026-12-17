import { validateUnifiedCombatProfile } from "../rules/unifiedCombatEngine.mjs";

export function createDefaultUnifiedMonsterCombatProfile(asset = {}) {
  const id = String(asset.id || "monster-id");
  const animations = asset.atlasAnimations && typeof asset.atlasAnimations === "object"
    ? asset.atlasAnimations
    : {};
  const findAnimation = (names) => names.map((name) => animations[name]).find((animation) =>
    Array.isArray(animation?.frames) && animation.frames.length
  );
  const attackAnimation = findAnimation(["attack", "bite"]);
  const idleAnimation = findAnimation(["idle", "walk", "move", "run"]);
  const hurtAnimation = findAnimation(["hurt", "hit"]);
  const deathAnimation = findAnimation(["death"]);
  const fps = Math.max(1, Number(attackAnimation?.fps || asset.atlasFrameConfig?.fps) || 12);
  const frameCount = (animation, fallback) => Math.max(1, animation?.frames?.length || fallback);
  const attackEndFrame = frameCount(attackAnimation, 48);
  const releaseFrame = Math.max(1, Math.min(attackEndFrame, Math.ceil(attackEndFrame * 0.7)));
  const stateRange = (animation, fallbackEnd) => ({
    startFrame: 1,
    endFrame: frameCount(animation, fallbackEnd),
    stillFromFrame: 1
  });
  return {
    id,
    kind: "monster",
    targeting: { mode: "nearest", laneOnly: true },
    collision: { widthPct: 30, offsetXPct: 0 },
    globalCooldownMs: 0,
    movement: {
      canMove: true,
      stopWhenAttacking: true,
      onNoTarget: "advance",
      onOutOfRange: "advance",
      onAllOnCooldown: "wait",
      resumeAfterTargetLost: true
    },
    clips: {
      file: "",
      fps,
      clipSeconds: 8,
      stateSource: null,
      states: {
        idle_or_walk: stateRange(idleAnimation, 24),
        hurt: stateRange(hurtAnimation, 12),
        death: stateRange(deathAnimation, 36)
      }
    },
    attacks: [{
      id: "primary",
      atlasAnimation: "attack",
      enabled: true,
      range: "close",
      rangeStage: 1,
      means: "bite",
      minRange: 0,
      maxRange: 65,
      rangeHysteresis: 1,
      priority: 0,
      damage: Number(asset.combat?.damage) || 30,
      damageType: "physical",
      cooldownMs: Number(asset.combat?.cooldownMs) || 1800,
      playbackRate: 1,
      interruptible: "windup_only",
      clip: {
        file: "",
        fps: Math.max(1, Number(attackAnimation?.fps) || fps),
        clipSeconds: attackEndFrame / fps,
        sourceOffsetFrame: 0,
        startFrame: 1,
        endFrame: attackEndFrame,
        releaseFrame,
        reloadDoneFrame: attackEndFrame,
        windupEndFrame: releaseFrame
      },
      spawnPointPct: { x: 75, y: 50 },
      hitAreaPct: { x: 65, y: 35, w: 25, h: 30 },
      projectile: null,
      maxTargets: 1,
      pierce: 0,
      targeting: null,
      effects: []
    }]
  };
}

export function normalizeUnifiedMonsterCombatProfile(value, asset, assets = []) {
  if (!asset || asset.type !== "monster") {
    throw new TypeError("Unified combat profiles can only be saved for monsters.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Unified monster combat profile must be an object.");
  }
  const profile = JSON.parse(JSON.stringify(value));
  profile.id = asset.id;
  profile.kind = "monster";
  const safeVideoPath = (file) => typeof file === "string" &&
    file.startsWith("/assets/") && !file.includes("..") &&
    /\.(mp4|webm)$/i.test(file);
  if (profile.clips?.stateSource == null && !safeVideoPath(profile.clips?.file)) {
    throw new RangeError("The monster state clip must reference a safe MP4/WebM file under /assets/.");
  }
  if (profile.clips?.stateSource != null && profile.clips.file != null && profile.clips.file !== "" &&
      !safeVideoPath(profile.clips.file)) {
    throw new RangeError("The selected state-source clip path must be a safe MP4/WebM file under /assets/.");
  }
  for (const attack of profile.attacks || []) {
    if (attack.means === "projectile") {
      if (attack.rangeStage !== 8) {
        attack.maxRange = Math.max(Number(attack.maxRange) || 0, (Number(attack.minRange) || 0) + 1, 1280);
      }
      attack.rangeStage = 8;
    } else if (attack.rangeStage === undefined || attack.rangeStage === null) {
      attack.rangeStage = 1;
    }
    if (!safeVideoPath(attack?.clip?.file)) {
      throw new RangeError("Attack " + attack?.id + " must reference a safe MP4/WebM file under /assets/.");
    }
    if (attack?.means !== "projectile") continue;
    const requestedId = attack.projectile?.assetId || attack.projectile?.id;
    const projectile = assets.find((entry) =>
      entry?.id === requestedId &&
      ["projectile", "plantProjectile", "monsterProjectile"].includes(entry.type) &&
      entry.status !== "archived" &&
      typeof entry.path === "string" &&
      entry.path.startsWith("/assets/") &&
      !entry.path.includes("..")
    );
    if (!projectile) {
      throw new RangeError("Attack " + attack.id + " requires a saved, active projectile from the Studio library.");
    }
    attack.projectile = {
      ...(attack.projectile || {}),
      assetId: projectile.id,
      id: projectile.id,
      path: projectile.path,
      key: "studio-monster-projectile-" + projectile.id,
      speed: Number(attack.projectile?.speed) || 460,
      sizePercent: Number(attack.projectile?.sizePercent) || 100,
      collisionRadius: Number(attack.projectile?.collisionRadius) || 22
    };
  }
  validateUnifiedCombatProfile(profile);
  return profile;
}
