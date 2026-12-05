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

export const CAPABILITY_CONFIG_FIELDS = Object.freeze({
  "melee-attack": ["range", "cooldownMs", "damageMultiplier", "attachmentId"],
  "projectile-attack": ["projectileAssetId", "projectileResourceId", "speed", "range", "cooldownMs", "damageMultiplier", "attachmentId", "weaponAttachmentId", "sizePercent", "collisionRadius", "trajectoryType", "launchOffsetX", "launchOffsetY"],
  "area-attack": ["cooldownMs", "damageMultiplier", "radius"],
  "status-effect": ["statusEffectId", "durationMs", "damagePerTick"],
  mount: ["riderAttachmentId", "passengers"],
  vehicle: ["weaponAttachmentIds", "movementId"],
  attachment: ["attachments"],
  movement: ["mode", "speed"],
  health: ["hp", "armor"],
  targeting: ["mode", "range"],
  weapon: ["attachments"]
});

export class PackageContractError extends TypeError {
  constructor(code, path, message) {
    super(message);
    this.name = "PackageContractError";
    this.code = code;
    this.path = path;
  }
}

function assertKnownFields(value, allowed, path) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new PackageContractError("UNKNOWN_FIELD", path ? path + "." + key : key, "Unknown field at " + (path ? path + "." + key : key) + ".");
    }
  }
}

function assertCapabilityConfig(config, type, path) {
  const allowed = CAPABILITY_CONFIG_FIELDS[type] || [];
  assertKnownFields(config, allowed, path);
  if (Object.prototype.hasOwnProperty.call(config, "attachments")) {
    if (!Array.isArray(config.attachments)) throw new TypeError(path + ".attachments must be an array.");
    config.attachments.forEach((attachment, index) => {
      const attachmentPath = path + ".attachments[" + index + "]";
      if (!attachment || typeof attachment !== "object" || Array.isArray(attachment)) {
        throw new TypeError(attachmentPath + " must be an object.");
      }
      assertKnownFields(attachment, ["id", "parentPartId", "x", "y"], attachmentPath);
      if (attachment.id !== undefined && typeof attachment.id !== "string") throw new TypeError(attachmentPath + ".id must be a string.");
      if (attachment.parentPartId !== undefined && typeof attachment.parentPartId !== "string") throw new TypeError(attachmentPath + ".parentPartId must be a string.");
      if (attachment.x !== undefined && !Number.isFinite(attachment.x)) throw new TypeError(attachmentPath + ".x must be a finite number.");
      if (attachment.y !== undefined && !Number.isFinite(attachment.y)) throw new TypeError(attachmentPath + ".y must be a finite number.");
    });
  }
}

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

function optionalArray(value, label) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new TypeError(label + " must be an array.");
  return value;
}
function optionalString(value, label) {
  if (value == null) return null;
  if (typeof value !== "string") throw new TypeError(label + " must be a string.");
  return value;
}

export function validateUniversalPackageManifest(input, availableFiles = []) {
  const manifest = object(input, "Universal package manifest");
  assertKnownFields(manifest, ["packageFormat", "packageVersion", "schemaVersion", "metadata", "assets", "components", "capabilities", "relationships", "resources", "dependencies", "compatibility", "preview"], "manifest");
  if (manifest.packageFormat !== "fvm-universal-package") throw new TypeError("Unsupported universal package format.");
  if (manifest.packageVersion !== 1 || manifest.schemaVersion !== "1.0") throw new TypeError("Unsupported universal package or schema version.");
  const metadata = object(manifest.metadata, "Package metadata");
  assertKnownFields(metadata, ["packageId", "id", "name", "description"], "metadata");
  const packageId = string(metadata.packageId || metadata.id, "Package metadata.packageId", 64).toLowerCase();
  const packageName = optionalString(metadata.name, "Package metadata.name");
  if (!ID.test(packageId)) throw new TypeError("Package ID must use lowercase letters, numbers, and hyphens.");
  const assets = optionalArray(manifest.assets, "manifest.assets");
  if (!assets.length || assets.length > 64) throw new TypeError("A universal package must contain 1 to 64 assets.");
  const assetIds = new Set();
  const normalizedAssets = assets.map((raw, index) => {
    const asset = object(raw, "Asset " + index);
    const path = "assets[" + index + "]";
    assertKnownFields(asset, ["id", "type", "name", "previewResourceId", "componentIds"], path);
    const id = string(asset.id, "Asset " + index + ".id", 64).toLowerCase();
    if (!ID.test(id) || assetIds.has(id)) throw new TypeError("Asset IDs must be unique lowercase safe identifiers.");
    assetIds.add(id);
    if (!UNIVERSAL_ASSET_TYPES.includes(asset.type)) throw new TypeError("Unsupported asset type: " + String(asset.type) + ".");
    const previewResourceId = optionalString(asset.previewResourceId, "Asset " + index + ".previewResourceId");
    const componentIdsInput = optionalArray(asset.componentIds, "Asset " + index + ".componentIds");
    const name = optionalString(asset.name, "Asset " + index + ".name");
    return {
      id,
      type: asset.type,
      name: string(name || id, "Asset " + index + ".name", 80),
      previewResourceId,
      componentIds: componentIdsInput.map((id) => string(id, "Asset component ID", 64))
    };
  });
  const componentIds = new Set();
  const components = optionalArray(manifest.components, "manifest.components").map((raw, index) => {
    const component = object(raw, "Component " + index);
    assertKnownFields(component, ["id", "type", "config"], "components[" + index + "]");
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
  const capabilities = optionalArray(manifest.capabilities, "manifest.capabilities").map((raw, index) => {
    const capability = object(raw, "Capability " + index);
    const path = "capabilities[" + index + "]";
    assertKnownFields(capability, ["id", "type", "componentId", "config"], path);
    const id = string(capability.id, "Capability " + index + ".id", 64);
    if (!ID.test(id) || capabilityIds.has(id)) throw new TypeError("Capability IDs must be unique lowercase safe identifiers.");
    capabilityIds.add(id);
    if (!UNIVERSAL_CAPABILITY_TYPES.includes(capability.type)) {
      throw new PackageContractError("UNKNOWN_CAPABILITY", path + ".type", "Unsupported capability: " + String(capability.type) + ".");
    }
    const componentId = optionalString(capability.componentId, "Capability " + id + ".componentId");
    if (componentId && !componentIds.has(componentId)) throw new TypeError("Capability " + id + " references a missing component.");
    const config = capability.config == null ? {} : object(capability.config, "Capability " + id + ".config");
    assertCapabilityConfig(config, capability.type, path + ".config");
    return Object.freeze({
      id,
      type: capability.type,
      componentId,
      config: JSON.parse(JSON.stringify(config))
    });
  });
  const relationships = optionalArray(manifest.relationships, "manifest.relationships").map((raw, index) => {
    const relationship = object(raw, "Relationship " + index);
    assertKnownFields(relationship, ["type", "parentId", "childId", "attachmentId"], "relationships[" + index + "]");
    return Object.freeze({
      type: string(relationship.type, "Relationship " + index + ".type", 48),
      parentId: optionalString(relationship.parentId, "Relationship " + index + ".parentId"),
      childId: optionalString(relationship.childId, "Relationship " + index + ".childId"),
      attachmentId: optionalString(relationship.attachmentId, "Relationship " + index + ".attachmentId")
    });
  });
  const resources = optionalArray(manifest.resources, "manifest.resources").map((raw, index) => {
    const resource = object(raw, "Resource " + index);
    assertKnownFields(resource, ["id", "path", "type", "required", "format", "role"], "resources[" + index + "]");
    const id = string(resource.id, "Resource " + index + ".id", 64);
    const path = safePath(resource.path, "Resource " + index + ".path");
    if (resource.required != null && typeof resource.required !== "boolean") throw new TypeError("Resource " + id + ".required must be a boolean.");
    const format = optionalString(resource.format, "Resource " + id + ".format");
    const role = optionalString(resource.role, "Resource " + id + ".role");
    if (resource.required !== false && !availableFiles.some((file) => file === path)) throw new TypeError("Resource " + id + " is missing: " + path);
    if (!["image", "audio", "animation", "data", "rig", "effect"].includes(resource.type)) throw new TypeError("Unsupported resource type: " + String(resource.type) + ".");
    return Object.freeze({
      id, path, type: resource.type,
      required: resource.required !== false,
      format,
      role
    });
  });
  const compatibility = object(manifest.compatibility || { engine: "phaser", engineVersion: null, minimumSchemaVersion: "1.0" }, "Compatibility");
  assertKnownFields(compatibility, ["engine", "engineVersion", "minimumSchemaVersion"], "compatibility");
  if (compatibility.engine !== "phaser") throw new TypeError("Incompatible engine requirements.");
  const phaser = isCompatiblePhaserVersion(compatibility.engineVersion);
  if (!phaser.compatible) throw new TypeError(phaser.reason || "Incompatible engine requirements.");
  const dependenciesInput = optionalArray(manifest.dependencies, "manifest.dependencies");
  if (dependenciesInput.length > 64) throw new TypeError("Universal package dependencies exceed 64 items.");
  const dependencies = dependenciesInput.map((item, index) => {
    const dependency = object(item, "Dependency " + index);
    assertKnownFields(dependency, ["packageId", "id", "packageVersion", "schemaVersion"], "dependencies[" + index + "]");
    return JSON.parse(JSON.stringify(dependency));
  });
  const preview = manifest.preview == null ? null : object(manifest.preview, "Preview");
  if (preview) {
    assertKnownFields(preview, ["approximate", "cleanup"], "preview");
    if (preview.approximate != null && typeof preview.approximate !== "boolean") throw new TypeError("preview.approximate must be a boolean.");
    optionalString(preview.cleanup, "preview.cleanup");
  }
  if (metadata.description != null && typeof metadata.description !== "string") throw new TypeError("Package metadata.description must be a string.");
  if (typeof metadata.description === "string" && metadata.description.length > 500) throw new TypeError("Package metadata.description exceeds 500 characters.");
  if (compatibility.engineVersion != null && typeof compatibility.engineVersion !== "string") throw new TypeError("compatibility.engineVersion must be a string.");
  if (compatibility.minimumSchemaVersion != null && typeof compatibility.minimumSchemaVersion !== "string") throw new TypeError("compatibility.minimumSchemaVersion must be a string.");
  return Object.freeze({
    packageFormat: "fvm-universal-package",
    packageVersion: 1,
    schemaVersion: "1.0",
    metadata: { packageId, name: string(packageName || packageId, "Package name", 80), description: metadata.description || "" },
    assets: normalizedAssets,
    components,
    capabilities,
    relationships,
    resources,
    dependencies,
    compatibility: JSON.parse(JSON.stringify(compatibility)),
    preview: preview ? JSON.parse(JSON.stringify(preview)) : null
  });
}
