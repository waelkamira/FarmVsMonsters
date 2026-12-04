const TRUSTED_CAPABILITIES = Object.freeze([
  "melee-attack", "projectile-attack", "area-attack", "status-effect",
  "mount", "vehicle", "attachment", "movement", "health", "targeting", "weapon"
]);

export const IMPLEMENTED_CAPABILITY_ADAPTERS = Object.freeze({
  "melee-attack": "BattleScene monster attack loop",
  "projectile-attack": "BattleScene authored monster projectile event"
});

export const UNIMPLEMENTED_CAPABILITY_ADAPTERS = Object.freeze({
  "area-attack": "No generic area-radius executor in existing BattleScene",
  "status-effect": "Universal status-effect application is not wired to canonical BattleScene status profiles",
  "health": "Universal health values are not independently resolved into the existing combat runtime",
  "targeting": "Universal targeting mode is not connected to BattleScene target selection",
  "mount": "No generic mounted composition executor",
  "vehicle": "No generic vehicle executor",
  "attachment": "Existing rig attachments are parsed, but universal attachment execution is not wired",
  "movement": "Universal movement must use existing monster motion profiles",
  "weapon": "Universal weapon entities are not independently spawned"
});

const requireObject = (value) => value && typeof value === "object" && !Array.isArray(value);
const bounded = (value, fallback, min, max) => {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
};

export function resolveUniversalCapabilities(asset) {
  if (!asset || typeof asset !== "object") throw new TypeError("Universal capability resolution requires an asset.");
  const universal = asset.universalPackage;
  if (!universal) return {
    valid: true,
    capabilities: [],
    attacks: [],
    attachments: {},
    effects: [],
    movement: [],
    mount: null,
    vehicle: null,
    health: null,
    targeting: null,
    executed: [],
    unsupported: [],
    errors: []
  };
  const manifest = requireObject(universal.manifest) ? universal.manifest : universal;
  const declared = Array.isArray(manifest.capabilities) ? manifest.capabilities : [];
  const components = Array.isArray(manifest.components) ? manifest.components : [];
  const byId = new Map(components.map((component) => [component.id, component]));
  const attacks = [];
  const attachments = {};
  const effects = [];
  const movement = [];
  const errors = [];
  let mount = null;
  let vehicle = null;
  let health = null;
  let targeting = null;
  const executed = [];
  const unsupported = [];

  for (const capability of declared) {
    if (!IMPLEMENTED_CAPABILITY_ADAPTERS[capability.type]) {
      unsupported.push({ id: capability.id, type: capability.type, reason: UNIMPLEMENTED_CAPABILITY_ADAPTERS[capability.type] || "No trusted runtime adapter." });
      continue;
    }
    if (!TRUSTED_CAPABILITIES.includes(capability.type)) {
      errors.push("Unsupported executable capability: " + String(capability.type));
      continue;
    }
    const component = capability.componentId ? byId.get(capability.componentId) : null;
    const config = requireObject(capability.config) ? capability.config : {};
    switch (capability.type) {
      case "melee-attack":
        executed.push(capability.id);
        attacks.push({
          id: capability.id,
          kind: "melee",
          enabled: true,
          cooldownMs: Math.round(bounded(config.cooldownMs, 1800, 250, 30000)),
          damageMultiplier: bounded(config.damageMultiplier, 1, 0, 5),
          range: Math.round(bounded(config.range, 170, 24, 1200)),
          attachmentId: config.attachmentId || component?.config?.attachmentId || null
        });
        break;
      case "projectile-attack":
      case "ranged-attack":
        executed.push(capability.id);
        attacks.push({
          id: capability.id,
          kind: "projectile",
          enabled: true,
          cooldownMs: Math.round(bounded(config.cooldownMs, 1800, 250, 30000)),
          damageMultiplier: bounded(config.damageMultiplier, 1, 0, 5),
          projectile: {
            assetId: typeof config.projectileAssetId === "string" ? config.projectileAssetId : null,
            resourceId: typeof config.projectileResourceId === "string" ? config.projectileResourceId : null,
            speed: bounded(config.speed, 460, 60, 1200),
            range: bounded(config.range, 500, 24, 1200),
            sizePercent: bounded(config.sizePercent, 100, 25, 200),
            collisionRadius: bounded(config.collisionRadius, 22, 4, 100),
            trajectoryType: ["straight", "arc", "sine", "bezier"].includes(config.trajectoryType) ? config.trajectoryType : "straight",
            launchOffsetX: bounded(config.launchOffsetX, 0, -300, 300),
            launchOffsetY: bounded(config.launchOffsetY, 0, -300, 300)
          },
          attachmentId: config.attachmentId || config.weaponAttachmentId || component?.config?.attachmentId || null
        });
        break;
      case "area-attack":
        attacks.push({
          id: capability.id,
          kind: "melee",
          enabled: true,
          cooldownMs: Math.round(bounded(config.cooldownMs, 2200, 250, 30000)),
          damageMultiplier: bounded(config.damageMultiplier, 1, 0, 5),
          range: Math.round(bounded(config.radius, 220, 24, 1200)),
          areaRadius: Math.round(bounded(config.radius, 220, 24, 1200))
        });
        break;
      case "attachment":
      case "weapon":
        for (const point of Array.isArray(config.attachments) ? config.attachments : []) {
          if (!point || typeof point.id !== "string") continue;
          attachments[point.id] = {
            id: point.id,
            parentPartId: typeof point.parentPartId === "string" ? point.parentPartId : null,
            x: bounded(point.x, 0, -4096, 4096),
            y: bounded(point.y, 0, -4096, 4096)
          };
        }
        break;
      case "mount":
        mount = { mountId: capability.id, riderAttachmentId: config.riderAttachmentId || null, passengers: Math.round(bounded(config.passengers, 1, 1, 8)) };
        break;
      case "vehicle":
        vehicle = { vehicleId: capability.id, weaponAttachmentIds: Array.isArray(config.weaponAttachmentIds) ? config.weaponAttachmentIds : [], movementId: config.movementId || null };
        break;
      case "movement":
        movement.push({ id: capability.id, mode: ["ground", "fly", "hover", "mount"].includes(config.mode) ? config.mode : "ground", speed: bounded(config.speed, 30, 1, 1000) });
        break;
      case "health":
        health = { hp: bounded(config.hp, 150, 1, 50000), armor: bounded(config.armor, 0, 0, 100) };
        break;
      case "targeting":
        targeting = { mode: ["nearest", "furthest", "lowest-hp", "highest-hp", "lane"].includes(config.mode) ? config.mode : "nearest", range: bounded(config.range, 500, 24, 1200) };
        break;
      case "status-effect":
        executed.push(capability.id);
        effects.push({ id: capability.id, statusEffectId: typeof config.statusEffectId === "string" ? config.statusEffectId : null, durationMs: bounded(config.durationMs, 3000, 100, 120000), damagePerTick: bounded(config.damagePerTick, 0, 0, 500) });
        break;
      default:
        errors.push("Unregistered capability implementation: " + capability.type);
    }
  }
  return {
    valid: errors.length === 0 && unsupported.length === 0,
    errors,
    unsupported,
    executed,
    capabilities: declared,
    attacks,
    attachments,
    effects,
    movement,
    mount,
    vehicle,
    health,
    targeting
  };
}

export function hydrateUniversalMonsterBehavior(asset, existingBehavior = {}) {
  const normalized = existingBehavior && typeof existingBehavior === "object" ? existingBehavior : {};
  const resolution = resolveUniversalCapabilities(asset);
  if (!resolution.valid) return normalized;
  if (!resolution.attacks.length) return normalized;
  const resourcePaths = asset?.universalPackage?.resourcePaths || {};
  const manifest = asset?.universalPackage?.manifest;
  const components = Array.isArray(manifest?.components) ? manifest.components : [];
  const projectileComponents = new Map(components
    .filter((component) => component.type === "ProjectileComponent")
    .map((component) => [component.config?.projectileId, component]));
  const attacks = resolution.attacks.map((attack) => {
    if (attack.kind !== "projectile") return attack;
    const projectileId = attack.projectile.assetId;
    const component = projectileComponents.get(projectileId);
    const resourceId = component?.config?.resourceId || attack.projectile.resourceId;
    const path = resourcePaths[resourceId] || null;
    return {
      ...attack,
      projectile: {
        ...attack.projectile,
        ...(path ? {
          path,
          key: "studio-monster-projectile-" + projectileId
        } : {})
      }
    };
  }).filter((attack) => attack.kind !== "projectile" || Boolean(attack.projectile.path));
  if (!attacks.length) return normalized;
  return {
    ...normalized,
    version: 2,
    attacks,
    events: normalized.events && typeof normalized.events === "object" ? normalized.events : {}
  };
}

export function hydrateUniversalPlantCombat(asset, existingCombat = {}) {
  const resolution = resolveUniversalCapabilities(asset);
  if (!resolution.valid) return existingCombat || null;
  const next = existingCombat && typeof existingCombat === "object" ? { ...existingCombat } : {};
  const melee = resolution.attacks.find((attack) => attack.kind === "melee");
  const projectile = resolution.attacks.find((attack) => attack.kind === "projectile");
  if (melee) {
    next.mode = "melee";
    next.damage = Math.round(Number(next.damage) || 30);
    next.cooldownMs = Math.max(250, Math.round(melee.cooldownMs));
    next.range = Math.max(24, Math.round(melee.range));
  }
  if (projectile) {
    const manifest = asset?.universalPackage?.manifest;
    const resourcePaths = asset?.universalPackage?.resourcePaths || {};
    const component = (manifest?.components || []).find((item) =>
      item.type === "ProjectileComponent" &&
      item.config?.projectileId === projectile.projectile?.assetId
    );
    const path = resourcePaths[component?.config?.resourceId || projectile.projectile.resourceId] || null;
    if (path) {
      next.mode = "projectile";
      next.projectile = {
        id: projectile.projectile.assetId,
        path,
        filename: String(path).split("/").pop(),
        managed: false,
        frameCount: 1,
        rows: 1,
        columns: 1
      };
      next.projectileSpeed = Math.round(projectile.projectile.speed);
      next.projectileCollisionRadius = Math.round(projectile.projectile.collisionRadius);
      next.projectileSizePercent = Math.round(projectile.projectile.sizePercent);
      next.projectileTrajectoryType = projectile.projectile.trajectoryType;
      next.cooldownMs = Math.max(250, Math.round(projectile.cooldownMs));
    }
  }
  const effects = Array.isArray(resolution.effects) ? resolution.effects : [];
  if (effects.length) next.statusEffectId = effects[0].statusEffectId;
  if (resolution.health) {
    next.hp = Math.round(resolution.health.hp);
  }
  return next;
}
