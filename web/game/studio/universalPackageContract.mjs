import { isCompatiblePhaserVersion } from "./phaserSemverCompatibility.mjs";

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const UNIVERSAL_COMPONENT_TYPES = Object.freeze([
  "VisualComponent", "AnimationComponent", "RigComponent", "AttachmentComponent",
  "WeaponComponent", "ProjectileComponent", "MeleeComponent", "RangedAttackComponent",
  "CombatComponent", "MovementComponent", "MountComponent", "VehicleComponent",
  "EffectComponent", "AudioComponent", "StatusEffectComponent", "HealthComponent",
  "TargetingComponent"
]);
export const UNIVERSAL_ASSET_TYPES = Object.freeze(["plant", "monster", "character", "weapon", "machine", "vehicle", "mount", "item", "projectile", "stage"]);
export const UNIVERSAL_CAPABILITY_TYPES = Object.freeze([
  "melee-attack", "projectile-attack", "area-attack", "status-effect",
  "mount", "vehicle", "attachment", "movement", "health", "targeting", "weapon"
]);
const object = (value, label) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(label + " must be an object.");
  return value;
};
const string = (value, label, max = 128) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new TypeError(label + " is required.");
  return value.trim();
};
const safePath = (value, label) => {
  const path = string(value, label, 512).replace(/\\/g, "/");
  if (path.startsWith("/") || path.split("/").includes("..") || path.includes("\0")) throw new TypeError(label + " is unsafe.");
  return path;
};

export function validateUniversalPackageManifest(input, availableFiles = []) {
  const manifest = object(input, "Universal package manifest");
  if (manifest.packageFormat !== "fvm-universal-package") throw new TypeError("Unsupported universal package format.");
  if (manifest.packageVersion !== 1 || manifest.schemaVersion !== "1.0") throw new TypeError("Unsupported universal package or schema version.");
  const metadata = object(manifest.metadata, "Package metadata");
  const packageId = string(metadata.packageId || metadata.id, "Package metadata.packageId", 64).toLowerCase();
  if (!ID.test(packageId)) throw new TypeError("Package ID must use lowercase letters, numbers, and hyphens.");
  const assets = Array.isArray(manifest.assets) ? manifest.assets : [];
  if (!assets.length || assets.length > 64) throw new TypeError("A universal package must contain 1 to 64 assets.");
  const assetIds = new Set();
  const normalizedAssets = assets.map((raw, index) => {
    const asset = object(raw, "Asset " + index);
    const id = string(asset.id, "Asset " + index + ".id", 64).toLowerCase();
    if (!ID.test(id) || assetIds.has(id)) throw new TypeError("Asset IDs must be unique lowercase safe identifiers.");
    assetIds.add(id);
    if (!UNIVERSAL_ASSET_TYPES.includes(asset.type)) throw new TypeError("Unsupported asset type: " + String(asset.type) + ".");
    return {
      id,
      type: asset.type,
      name: string(asset.name || id, "Asset " + index + ".name", 80),
      previewResourceId: typeof asset.previewResourceId === "string" ? asset.previewResourceId : null,
      componentIds: Array.isArray(asset.componentIds) ? asset.componentIds.map((id) => string(id, "Asset component ID", 64)) : []
    };
  });
  const componentIds = new Set();
  const components = (Array.isArray(manifest.components) ? manifest.components : []).map((raw, index) => {
    const component = object(raw, "Component " + index);
    const id = string(component.id, "Component " + index + ".id", 64);
    if (!ID.test(id) || componentIds.has(id)) throw new TypeError("Component IDs must be unique lowercase safe identifiers.");
    componentIds.add(id);
    if (!UNIVERSAL_COMPONENT_TYPES.includes(component.type)) throw new TypeError("Unsupported component type: " + String(component.type) + ".");
    const config = component.config == null ? {} : object(component.config, "Component " + id + ".config");
    return Object.freeze({ id, type: component.type, config: JSON.parse(JSON.stringify(config)) });
  });
  for (const asset of normalizedAssets) {
    for (const componentId of asset.componentIds) if (!componentIds.has(componentId)) throw new TypeError("Asset " + asset.id + " references missing component " + componentId + ".");
  }
  const capabilityIds = new Set();
  const capabilities = (Array.isArray(manifest.capabilities) ? manifest.capabilities : []).map((raw, index) => {
    const capability = object(raw, "Capability " + index);
    const id = string(capability.id, "Capability " + index + ".id", 64);
    if (!ID.test(id) || capabilityIds.has(id)) throw new TypeError("Capability IDs must be unique lowercase safe identifiers.");
    capabilityIds.add(id);
    if (!UNIVERSAL_CAPABILITY_TYPES.includes(capability.type)) throw new TypeError("Unsupported capability: " + String(capability.type) + ".");
    if (capability.componentId && !componentIds.has(capability.componentId)) throw new TypeError("Capability " + id + " references a missing component.");
    return Object.freeze({
      id,
      type: capability.type,
      componentId: typeof capability.componentId === "string" ? capability.componentId : null,
      config: JSON.parse(JSON.stringify(capability.config == null ? {} : object(capability.config, "Capability " + id + ".config")))
    });
  });
  const relationships = (Array.isArray(manifest.relationships) ? manifest.relationships : []).map((raw, index) => {
    const relationship = object(raw, "Relationship " + index);
    return Object.freeze({
      type: string(relationship.type, "Relationship " + index + ".type", 48),
      parentId: typeof relationship.parentId === "string" ? relationship.parentId : null,
      childId: typeof relationship.childId === "string" ? relationship.childId : null,
      attachmentId: typeof relationship.attachmentId === "string" ? relationship.attachmentId : null
    });
  });
  const resources = (Array.isArray(manifest.resources) ? manifest.resources : []).map((raw, index) => {
    const resource = object(raw, "Resource " + index);
    const id = string(resource.id, "Resource " + index + ".id", 64);
    const path = safePath(resource.path, "Resource " + index + ".path");
    if (resource.required !== false && !availableFiles.some((file) => file === path)) throw new TypeError("Resource " + id + " is missing: " + path);
    if (!["image", "audio", "animation", "data", "rig", "effect"].includes(resource.type)) throw new TypeError("Unsupported resource type: " + String(resource.type) + ".");
    return Object.freeze({
      id, path, type: resource.type,
      required: resource.required !== false,
      format: typeof resource.format === "string" ? resource.format : null,
      role: typeof resource.role === "string" ? resource.role : null
    });
  });
  const compatibility = object(manifest.compatibility || { engine: "phaser", engineVersion: null, minimumSchemaVersion: "1.0" }, "Compatibility");
  if (compatibility.engine !== "phaser") throw new TypeError("Incompatible engine requirements.");
  const phaser = isCompatiblePhaserVersion(compatibility.engineVersion);
  if (!phaser.compatible) throw new TypeError(phaser.reason || "Incompatible engine requirements.");
  return Object.freeze({
    packageFormat: "fvm-universal-package",
    packageVersion: 1,
    schemaVersion: "1.0",
    metadata: { packageId, name: string(metadata.name || packageId, "Package name", 80), description: typeof metadata.description === "string" ? metadata.description.slice(0, 500) : "" },
    assets: normalizedAssets,
    components,
    capabilities,
    relationships,
    resources,
    dependencies: Array.isArray(manifest.dependencies) ? manifest.dependencies.map((item) => JSON.parse(JSON.stringify(item))).slice(0, 64) : [],
    compatibility: JSON.parse(JSON.stringify(compatibility)),
    preview: manifest.preview && typeof manifest.preview === "object" ? JSON.parse(JSON.stringify(manifest.preview)) : null
  });
}
