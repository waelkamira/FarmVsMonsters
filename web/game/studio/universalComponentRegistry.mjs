export const UNIVERSAL_COMPONENT_SCHEMAS = Object.freeze({
  VisualComponent: { fields: {
    resourceId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    anchor: { type:"attachmentPoint", required:false },
    fit: { type:"enum", required:true, allowed:["contain","cover","native"] }
  } },
  AnimationComponent: { fields: {
    states: { type:"object", required:true, additionalProperties:{
      type:"object",required:true,additionalProperties:false,
      properties:{
        resourceId:{type:"string",required:false,pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$"},
        rigId:{type:"string",required:false,pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$"},
        frameCount:{type:"number",required:true,min:1,max:24},
        startFrame:{type:"number",required:false,min:0,max:23},
        endFrame:{type:"number",required:false,min:0,max:23},
        fps:{type:"number",required:false,min:1,max:30},
        durationMs:{type:"number",required:false,min:20,max:120000},
        loop:{type:"boolean",required:false}
      }
    } },
    rigId: { type:"string", required:false, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    spriteSheet: { type:"object", required:false, additionalProperties:false, properties:{
      rows:{type:"number",required:true,min:1,max:100},
      columns:{type:"number",required:true,min:1,max:100},
      frameCount:{type:"number",required:true,min:1,max:100},
      frameWidth:{type:"number",required:false,min:1,max:4096},
      frameHeight:{type:"number",required:false,min:1,max:4096},
      loop:{type:"boolean",required:false},
      fps:{type:"number",required:false,min:1,max:30}
    } }
  } },
  RigComponent: { fields: {
    rigId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    root: { type:"attachmentPoint", required:true },
    parts: { type:"array", required:true, minItems:1, maxItems:64, items:{
      type:"object",required:true,additionalProperties:false,
      properties:{
        id:{type:"string",required:true,pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$"},
        parentId:{type:"string",required:false,pattern:"^(root|[a-z0-9]+(?:-[a-z0-9]+)*)$"},
        type:{type:"enum",required:true,allowed:["sprite-part","wheel","helical-cone"]},
        point:{type:"attachmentPoint",required:true},
        pivot:{type:"attachmentPoint",required:false},
        width:{type:"number",required:false,min:1,max:4096},
        height:{type:"number",required:false,min:1,max:4096},
        resourceId:{type:"string",required:false,pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$"}
      }
    } }
  } },
  AttachmentComponent: { fields: {
    attachmentId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    parentPartId: { type:"string", required:false, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    point: { type:"attachmentPoint", required:true }
  } },
  WeaponComponent: { fields: {
    weaponId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    attachmentId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    kind: { type:"enum", required:true, allowed:["melee","projectile","area"] },
    damage: { type:"number", required:true, min:0, max:5000 },
    cooldownMs: { type:"number", required:true, min:250, max:30000 }
  } },
  ProjectileComponent: { fields: {
    projectileId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    resourceId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    speed: { type:"number", required:true, min:60, max:1200 },
    range: { type:"number", required:true, min:24, max:1200 },
    collisionRadius: { type:"number", required:true, min:4, max:100 },
    trajectory: { type:"enum", required:true, allowed:["straight","arc","sine","bezier"] }
  } },
  MeleeComponent: { fields: {
    range: { type:"number", required:true, min:24, max:1200 },
    damage: { type:"number", required:true, min:0, max:5000 },
    cooldownMs: { type:"number", required:true, min:250, max:30000 },
    statusEffectId: { type:"string", required:false, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" }
  } },
  RangedAttackComponent: { fields: {
    projectileId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    weaponAttachmentId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    cooldownMs: { type:"number", required:true, min:250, max:30000 },
    damage: { type:"number", required:true, min:0, max:5000 }
  } },
  CombatComponent: { fields: {
    hp: { type:"number", required:true, min:1, max:50000 },
    damage: { type:"number", required:true, min:0, max:5000 },
    cooldownMs: { type:"number", required:true, min:250, max:30000 },
    range: { type:"number", required:true, min:24, max:1200 }
  } },
  MovementComponent: { fields: {
    speed: { type:"number", required:true, min:1, max:1000 },
    mode: { type:"enum", required:true, allowed:["ground","fly","hover","mount"] },
    states: { type:"animationStates", required:false }
  } },
  MountComponent: { fields: {
    mountId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    riderAttachmentId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    passengers: { type:"number", required:true, min:1, max:8 }
  } },
  VehicleComponent: { fields: {
    vehicleId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    weaponAttachmentIds: { type:"stringList", required:true },
    movementId: { type:"string", required:false, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" }
  } },
  EffectComponent: { fields: {
    effectId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    visualEffectId: { type:"string", required:false, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    attachmentId: { type:"string", required:false, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" }
  } },
  AudioComponent: { fields: {
    audioId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    resourceId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    trigger: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    volume: { type:"number", required:true, min:0, max:1 }
  } },
  StatusEffectComponent: { fields: {
    statusEffectId: { type:"string", required:true, pattern:"^[a-z0-9]+(?:-[a-z0-9]+)*$" },
    durationMs: { type:"number", required:false, min:100, max:120000 },
    damagePerTick: { type:"number", required:false, min:0, max:500 }
  } },
  HealthComponent: { fields: {
    hp: { type:"number", required:true, min:1, max:50000 },
    armor: { type:"number", required:false, min:0, max:100 }
  } },
  TargetingComponent: { fields: {
    mode: { type:"enum", required:true, allowed:["nearest","furthest","lowest-hp","highest-hp","lane"] },
    range: { type:"number", required:true, min:24, max:1200 }
  } }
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
