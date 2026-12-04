export const UNIVERSAL_COMPONENT_SCHEMAS = Object.freeze({
  VisualComponent: { fields: { resourceId: "string", anchor: "attachmentPoint", fit: "enum:contain|cover|native" } },
  AnimationComponent: { fields: { states: "animationStates", rigId: "optionalString", spriteSheet: "optionalSpriteSheet" } },
  RigComponent: { fields: { rigId: "string", root: "attachmentPoint", parts: "rigParts" } },
  AttachmentComponent: { fields: { attachmentId: "string", parentPartId: "optionalString", point: "attachmentPoint" } },
  WeaponComponent: { fields: { weaponId: "string", attachmentId: "string", kind: "enum:melee|projectile|area", damage: "number", cooldownMs: "number" } },
  ProjectileComponent: { fields: { projectileId: "string", resourceId: "string", speed: "number", range: "number", collisionRadius: "number", trajectory: "enum:straight|arc|sine|bezier" } },
  MeleeComponent: { fields: { range: "number", damage: "number", cooldownMs: "number", statusEffectId: "optionalString" } },
  RangedAttackComponent: { fields: { projectileId: "string", weaponAttachmentId: "string", cooldownMs: "number", damage: "number" } },
  CombatComponent: { fields: { hp: "number", damage: "number", cooldownMs: "number", range: "number" } },
  MovementComponent: { fields: { speed: "number", mode: "enum:ground|fly|hover|mount", states: "animationStates" } },
  MountComponent: { fields: { mountId: "string", riderAttachmentId: "string", passengers: "number" } },
  VehicleComponent: { fields: { vehicleId: "string", weaponAttachmentIds: "stringList", movementId: "optionalString" } },
  EffectComponent: { fields: { effectId: "string", visualEffectId: "optionalString", attachmentId: "optionalString" } },
  AudioComponent: { fields: { audioId: "string", resourceId: "string", trigger: "string", volume: "number" } },
  StatusEffectComponent: { fields: { statusEffectId: "string", durationMs: "optionalNumber", damagePerTick: "optionalNumber" } },
  HealthComponent: { fields: { hp: "number", armor: "optionalNumber" } },
  TargetingComponent: { fields: { mode: "enum:nearest|furthest|lowest-hp|highest-hp|lane", range: "number" } }
});

export function getUniversalAuthoringSchema(assetsOrPackage) {
  const packageRecord = assetsOrPackage?.universalPackage;
  const packageData = packageRecord?.manifest || packageRecord || assetsOrPackage?.components ? (packageRecord?.manifest || packageRecord) : null;
  const components = Array.isArray(packageData?.components) ? packageData.components : [];
  return components.map((component) => ({
    id: component.id,
    type: component.type,
    title: component.type.replace(/([A-Z])/g, " $1").trim(),
    fields: UNIVERSAL_COMPONENT_SCHEMAS[component.type]?.fields || {},
    config: component.config || {}
  })).filter((entry) => entry.type);
}
