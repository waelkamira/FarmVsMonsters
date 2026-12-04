const TRUSTED_CAPABILITIES = Object.freeze([
  "melee-attack", "projectile-attack", "area-attack", "status-effect",
  "mount", "vehicle", "attachment", "movement", "health", "targeting", "weapon"
]);

const requireObject = (value) => value && typeof value === "object" && !Array.isArray(value);
const bounded = (value, fallback, min, max) => {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
};

export function resolveUniversalCapabilities(asset) {
  if (!asset || typeof asset !== "object") throw new TypeError("Universal capability resolution requires an asset.");
  const universal = asset.universalPackage;
  if (!universal) return { valid: true, capabilities: [], attacks: [], attachments: {}, mount: null, vehicle: null, errors: [] };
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

  for (const capability of declared) {
    if (!TRUSTED_CAPABILITIES.includes(capability.type)) {
      errors.push("Unsupported executable capability: " + String(capability.type));
      continue;
    }
    const component = capability.componentId ? byId.get(capability.componentId) : null;
    const config = requireObject(capability.config) ? capability.config : {};
    switch (capability.type) {
      case "melee-attack":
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
        attacks.push({
          id: capability.id,
          kind: "projectile",
          enabled: true,
          cooldownMs: Math.round(bounded(config.cooldownMs, 1800, 250, 30000)),
          damageMultiplier: bounded(config.damageMultiplier, 1, 0, 5),
          projectile: {
            assetId: typeof config.projectileAssetId === "string" ? config.projectileAssetId : null,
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
        effects.push({ id: capability.id, statusEffectId: typeof config.statusEffectId === "string" ? config.statusEffectId : null, durationMs: bounded(config.durationMs, 3000, 100, 120000), damagePerTick: bounded(config.damagePerTick, 0, 0, 500) });
        break;
      default:
        errors.push("Unregistered capability implementation: " + capability.type);
    }
  }
  return { valid: errors.length === 0, errors, capabilities: declared, attacks, attachments, effects, movement, mount, vehicle, health, targeting };
}
