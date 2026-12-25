import { validateUnifiedCombatProfile } from "../rules/unifiedCombatEngine.mjs";
import { normalizeStudioMonsterProjectile } from "./monsterProfiles.mjs";
import { plantRangeToAttackRangeStage } from "./attackRangeCells.mjs";

export function createDefaultUnifiedMonsterCombatProfile(asset = {}, options = {}) {
  const id = String(asset.id || "monster-id");
  const defaultDamage = Number.isFinite(Number(options.defaultDamage))
    ? Math.max(0, Number(options.defaultDamage))
    : Number(asset.combat?.damage) || 30;
  const defaultCooldownMs = Number.isFinite(Number(options.defaultCooldownMs))
    ? Math.max(0, Number(options.defaultCooldownMs))
    : Number(asset.combat?.cooldownMs) || 1800;
  const animations = asset.atlasAnimations && typeof asset.atlasAnimations === "object"
    ? asset.atlasAnimations
    : {};
  const findAnimation = (names) => names.map((name) => animations[name]).find((animation) =>
    Array.isArray(animation?.frames) && animation.frames.length
  );
  const attackAnimation = findAnimation(["attack", "bite"]);
  const attackAnimationName = Array.isArray(animations.attack?.frames) && animations.attack.frames.length
    ? "attack"
    : Array.isArray(animations.bite?.frames) && animations.bite.frames.length ? "bite" : "attack";
  const idleAnimation = findAnimation(["idle", "walk", "move", "run"]);
  const hurtAnimation = findAnimation(["hurt", "hit"]);
  const deathAnimation = findAnimation(["death"]);
  const fps = Math.max(1, Number(asset.atlasFrameConfig?.fps || attackAnimation?.fps) || 12);
  const attackFps = Math.max(1, Number(attackAnimation?.fps) || fps);
  const frameCount = (animation, fallback) => Math.max(1, animation?.frames?.length || fallback);
  const attackEndFrame = frameCount(attackAnimation, 48);
  const releaseFrame = 1;
  const stateRange = (animation, fallbackEnd) => ({
    startFrame: 1,
    endFrame: frameCount(animation, fallbackEnd),
    stillFromFrame: 1
  });
  const defaultClip = {
    file: "",
    fps: attackFps,
    clipSeconds: attackEndFrame / attackFps,
    sourceOffsetFrame: 0,
    startFrame: 1,
    endFrame: attackEndFrame,
    releaseFrame,
    reloadDoneFrame: attackEndFrame,
    windupEndFrame: releaseFrame
  };
  const sharedProjectile = normalizeStudioMonsterProjectile(asset);
  const projectileKey = asset.projectileTextureKey || asset.fxLoadoutProjectileTextureKey ||
    asset.combat?.projectile?.key || null;
  const rawAttacks = Array.isArray(asset.monsterBehavior?.attacks)
    ? asset.monsterBehavior.attacks.filter((attack) => attack && attack.enabled !== false)
    : [];
  const hasSavedProjectile = Boolean(sharedProjectile?.assetId && sharedProjectile?.path && projectileKey);
  const configuredAttacks = rawAttacks.map((raw, index) => {
    const isProjectile = raw.kind === "projectile" || raw.means === "projectile";
    const rawProjectile = raw.projectile && typeof raw.projectile === "object" ? raw.projectile : {};
    const projectile = isProjectile
      ? {
          ...(sharedProjectile || {}),
          ...rawProjectile,
          assetId: rawProjectile.assetId || rawProjectile.id || sharedProjectile?.assetId || asset.combat?.projectile?.id,
          id: rawProjectile.assetId || rawProjectile.id || sharedProjectile?.assetId || asset.combat?.projectile?.id,
          path: rawProjectile.path || sharedProjectile?.path || asset.combat?.projectile?.path,
          key: rawProjectile.key || projectileKey,
          speed: Number(rawProjectile.speed) || sharedProjectile?.speed || 460,
          sizePercent: Number(rawProjectile.sizePercent) || sharedProjectile?.sizePercent || 100,
          collisionRadius: Number(rawProjectile.collisionRadius) || sharedProjectile?.collisionRadius || 22
        }
      : null;
    if (isProjectile && !(projectile?.key && projectile?.assetId && projectile?.path)) return null;
    const rawProjectileRange = rawProjectile.range ?? rawProjectile.settings?.range ?? asset.combat?.projectileRange;
    const hasExplicitProjectileRange = rawProjectileRange !== undefined && rawProjectileRange !== null && Number.isFinite(Number(rawProjectileRange));
    const hasExplicitRangeStage = raw.rangeStage !== undefined && raw.rangeStage !== null && Number.isFinite(Number(raw.rangeStage));
    const maxRange = isProjectile
      ? Math.max(1, hasExplicitProjectileRange ? Number(rawProjectileRange) : 1)
      : Math.max(1, Number(raw.maxRange) || Number(raw.range) || 65);
    // Preserve legacy authored projectile distances as grid-cell stages.
    // An explicit Studio rangeStage always takes precedence.
    const rangeStage = hasExplicitRangeStage
      ? Math.max(1, Math.min(8, Math.floor(Number(raw.rangeStage))))
      : isProjectile && hasExplicitProjectileRange
        ? plantRangeToAttackRangeStage(Number(rawProjectileRange))
        : 1;
    const rawDamage = Number(raw.damage);
    const rawDamageMultiplier = Number(raw.damageMultiplier);
    const clip = {
      ...defaultClip,
      ...(raw.clip || {}),
      file: raw.clip?.file || "",
      releaseFrame: raw.clip?.releaseFrame ?? raw.clip?.startFrame ?? defaultClip.releaseFrame,
      windupEndFrame: raw.clip?.windupEndFrame ?? raw.clip?.startFrame ?? defaultClip.windupEndFrame
    };
    // A legacy/default reload frame may precede a newly-authored release frame.
    // Use the clip end as the fallback; explicit authored values remain validated.
    clip.reloadDoneFrame = raw.clip?.reloadDoneFrame ?? clip.endFrame;
    const attackDamage = Number.isFinite(rawDamage)
      ? Math.max(0, rawDamage)
      : Math.round(defaultDamage * (Number.isFinite(rawDamageMultiplier) ? Math.max(0, rawDamageMultiplier) : 1));
    return {
      id: String(raw.id || (isProjectile ? "projectile-" : "melee-") + (index + 1)),
      atlasAnimation: String(raw.atlasAnimation || raw.animationState || raw.animation || attackAnimationName),
      enabled: true,
      // Stages 1–8 represent zero through seven empty grid cells for every
      // attack type, including projectiles.
      range: rangeStage === 1 ? "close" : rangeStage <= 4 ? "medium" : "long",
      rangeStage,
      means: isProjectile ? "projectile" : (raw.means || "bite"),
      minRange: Math.max(0, Number(raw.minRange) || 0),
      maxRange,
      rangeHysteresis: Math.max(1, Number(raw.rangeHysteresis) || 1),
      priority: Number(raw.priority) || 0,
      damage: attackDamage,
      damageType: raw.damageType || asset.combat?.damageType || "physical",
      cooldownMs: Math.max(0, Number(raw.cooldownMs) || defaultCooldownMs),
      playbackRate: Math.max(0.1, Number(raw.playbackRate) || 1),
      interruptible: raw.interruptible || "windup_only",
      clip,
      spawnPointPct: raw.spawnPointPct || { x: 75, y: 50 },
      hitAreaPct: raw.hitAreaPct || { x: 65, y: 35, w: 25, h: 30 },
      projectile,
      maxTargets: Math.max(1, Number(raw.maxTargets) || 1),
      pierce: Math.max(0, Number(raw.pierce) || 0),
      targeting: raw.targeting || null,
      effects: Array.isArray(raw.effects) ? raw.effects : []
    };
  }).filter(Boolean);
  const hasExplicitDefaultProjectileRange = asset.combat?.projectileRange !== undefined &&
    asset.combat?.projectileRange !== null && Number.isFinite(Number(asset.combat.projectileRange));
  const defaultProjectileRange = hasExplicitDefaultProjectileRange
    ? Math.max(1, Number(asset.combat.projectileRange))
    : 1;
  const defaultProjectileRangeStage = hasExplicitDefaultProjectileRange
    ? plantRangeToAttackRangeStage(defaultProjectileRange)
    : 1;
  if (asset.combat?.mode === "projectile" && hasSavedProjectile &&
      !configuredAttacks.some((attack) => attack.means === "projectile")) {
    configuredAttacks.push({
      id: "primary-projectile",
      atlasAnimation: attackAnimationName,
      enabled: true,
      range: defaultProjectileRangeStage === 1 ? "close" : defaultProjectileRangeStage <= 4 ? "medium" : "long",
      rangeStage: defaultProjectileRangeStage,
      means: "projectile",
      minRange: 0,
      maxRange: defaultProjectileRange,
      rangeHysteresis: 1,
      priority: 0,
      damage: defaultDamage,
      damageType: asset.combat?.damageType || "physical",
      cooldownMs: defaultCooldownMs,
      playbackRate: 1,
      interruptible: "windup_only",
      clip: { ...defaultClip },
      spawnPointPct: { x: 75, y: 50 },
      hitAreaPct: { x: 65, y: 35, w: 25, h: 30 },
      projectile: {
        ...sharedProjectile,
        assetId: sharedProjectile.assetId,
        id: sharedProjectile.assetId,
        path: sharedProjectile.path,
        key: projectileKey
      },
      maxTargets: 1,
      pierce: 0,
      targeting: null,
      effects: []
    });
  }
  if (!configuredAttacks.length) {
    configuredAttacks.push({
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
      cooldownMs: defaultCooldownMs,
      playbackRate: 1,
      interruptible: "windup_only",
      clip: { ...defaultClip },
      spawnPointPct: { x: 75, y: 50 },
      hitAreaPct: { x: 65, y: 35, w: 25, h: 30 },
      projectile: null,
      maxTargets: 1,
      pierce: 0,
      targeting: null,
      effects: []
    });
  }
  return {
    id,
    kind: "monster",
    targeting: { mode: "nearest", laneOnly: true, blockersOnly: false },
    collision: { widthPct: 30, offsetXPct: 0 },
    globalCooldownMs: 0,
    movement: {
      canMove: true,
      stopWhenAttacking: true,
      onNoTarget: "advance",
      onOutOfRange: "advance",
      onAllOnCooldown: "wait",
      resumeAfterTargetLost: true,
      speedLevel: 1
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
    attacks: configuredAttacks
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
  profile.movement = { ...(profile.movement || {}), speedLevel: profile.movement?.speedLevel ?? 1 };
  const safeVideoPath = (file) => typeof file === "string" &&
    file.startsWith("/assets/") && !file.includes("..") &&
    /\.(mp4|webm)$/i.test(file);
  if (profile.clips?.file && !safeVideoPath(profile.clips.file)) {
    throw new RangeError("The optional state video must be a safe MP4/WebM file under /assets/.");
  }
  for (const attack of profile.attacks || []) {
    if (attack.means === "projectile") {
      if (attack.rangeStage === undefined || attack.rangeStage === null) {
        attack.rangeStage = 1;
        // A missing stage identifies a legacy/default profile, not a request
        // for its old 65px melee range to become a ranged projectile attack.
        attack.maxRange = Math.max((Number(attack.minRange) || 0) + 1, 1);
      } else {
        attack.maxRange = Math.max(Number(attack.maxRange) || 0, (Number(attack.minRange) || 0) + 1, 1);
      }
    } else if (attack.rangeStage === undefined || attack.rangeStage === null) {
      attack.rangeStage = 1;
    }
    if (attack?.clip?.file && !safeVideoPath(attack.clip.file)) {
      throw new RangeError("Attack " + attack?.id + " video must be a safe MP4/WebM file under /assets/.");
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
