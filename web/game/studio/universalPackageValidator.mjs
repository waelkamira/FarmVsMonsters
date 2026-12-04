import { validateUniversalPackageManifest } from "./universalPackageContract.mjs";
import { IMPLEMENTED_CAPABILITY_ADAPTERS, UNIMPLEMENTED_CAPABILITY_ADAPTERS } from "./capabilityRuntime.mjs";
import { UNIVERSAL_COMPONENT_SCHEMAS } from "./universalComponentRegistry.mjs";

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EXECUTABLE_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".wasm", ".exe", ".dll", ".sh", ".bat", ".ps1", ".py"]);

const emptyReport = () => ({
  valid: false,
  validContract: false,
  correctable_errors: [],
  missing_resources: [],
  unsupported_formats: [],
  unsupported_capabilities: [],
  incompatible_versions: [],
  security_violations: [],
  resolved: null
});

function isObject(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }

function finiteIn(value, min, max) {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max;
}

function validateField(type, value, label, errors) {
  if (type === "string" || type === "optionalString") {
    if (value === undefined && type === "optionalString") return;
    if (typeof value !== "string" || (value !== "" && value.length > 128)) errors.push(label + " must be a string.");
  } else if (type === "number" || type === "optionalNumber") {
    if (value === undefined && type === "optionalNumber") return;
    if (typeof value !== "number" || !Number.isFinite(value)) errors.push(label + " must be a finite number.");
  } else if (type === "attachmentPoint") {
    if (value === undefined) return;
    if (!isObject(value) || !finiteIn(value.x, -4096, 4096) || !finiteIn(value.y, -4096, 4096)) errors.push(label + " must be an attachment point with x/y coordinates.");
  } else if (type === "stringList") {
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !ID_PATTERN.test(item))) errors.push(label + " must be an array of lowercase IDs.");
  } else if (type === "animationStates") {
    if (value === undefined) return;
    if (!isObject(value)) errors.push(label + " must be an animation state object.");
  } else if (type === "rigParts") {
    if (value === undefined) return;
    if (!Array.isArray(value) || value.some((item) => !isObject(item))) errors.push(label + " must be an array of rig part objects.");
  } else if (type === "optionalSpriteSheet") {
    if (value === undefined) return;
    if (!isObject(value)) errors.push(label + " must be a sprite sheet object.");
  } else if (type.startsWith("enum:")) {
    if (value !== undefined && !type.slice(5).split("|").includes(String(value))) errors.push(label + " must be one of " + type.slice(5).replace("|", ", "));
  }
}

function validateComponentConfig(component, report) {
  const schema = UNIVERSAL_COMPONENT_SCHEMAS[component.type];
  if (!schema) {
    report.correctable_errors.push("Unknown component schema: " + component.type);
    return;
  }
  if (!isObject(component.config)) {
    report.correctable_errors.push("Component " + component.id + " config must be an object.");
    return;
  }
  for (const [field, type] of Object.entries(schema.fields)) {
    validateField(type, component.config[field], "Component " + component.id + "." + field, report.correctable_errors);
  }
  for (const key of Object.keys(component.config)) {
    if (!Object.prototype.hasOwnProperty.call(schema.fields, key)) {
      report.correctable_errors.push("Component " + component.id + " has unknown config field: " + key);
    }
  }
}

function normalizeDependency(dependency) {
  if (!isObject(dependency)) return null;
  return {
    packageId: typeof dependency.packageId === "string" ? dependency.packageId : typeof dependency.id === "string" ? dependency.id : null,
    packageVersion: dependency.packageVersion,
    schemaVersion: dependency.schemaVersion
  };
}

export function validateUniversalPackage(input, availableFiles = [], unknownFiles = []) {
  const report = emptyReport();
  if (!isObject(input)) {
    report.correctable_errors.push("Manifest must be a JSON object.");
    return report;
  }
  if (input.packageFormat !== "fvm-universal-package") {
    report.incompatible_versions.push("packageFormat must be fvm-universal-package.");
  }
  if (input.packageVersion !== 1 || input.schemaVersion !== "1.0") {
    report.incompatible_versions.push("Package/schema version must be 1 / 1.0.");
  }
  const knownManifestKeys = new Set([
    "packageFormat", "packageVersion", "schemaVersion", "metadata", "assets", "components",
    "capabilities", "relationships", "resources", "dependencies", "compatibility", "preview"
  ]);
  for (const key of Object.keys(input)) {
    if (!knownManifestKeys.has(key)) report.correctable_errors.push("Unknown manifest field: " + key);
  }
  for (const name of unknownFiles) {
    const lower = name.toLowerCase();
    const extension = lower.slice(lower.lastIndexOf("."));
    if (EXECUTABLE_EXTENSIONS.has(extension) || /(?:script|javascript|module|executable)/i.test(name)) {
      report.security_violations.push("Executable or script file is forbidden: " + name);
    } else {
      report.correctable_errors.push("Unknown or unsupported package file: " + name);
    }
  }
  let manifest;
  try {
    manifest = validateUniversalPackageManifest(input, availableFiles);
    report.validContract = true;
  } catch (error) {
    const message = error.message || String(error);
    if (/missing/i.test(message)) report.missing_resources.push(message);
    else if (/version|engine|incompatible/i.test(message)) report.incompatible_versions.push(message);
    else if (/unsafe|traversal|script|javascript|executable/i.test(message)) report.security_violations.push(message);
    else report.correctable_errors.push(message);
    return report;
  }

  for (const component of manifest.components) validateComponentConfig(component, report);

  const assetIds = new Set(manifest.assets.map((asset) => asset.id));
  const componentIds = new Set(manifest.components.map((component) => component.id));
  const capabilityIds = new Set(manifest.capabilities.map((capability) => capability.id));
  const resourceIds = new Set(manifest.resources.map((resource) => resource.id));
  if (resourceIds.size !== manifest.resources.length) report.correctable_errors.push("Duplicate resource ID detected.");

  for (const asset of manifest.assets) {
    for (const componentId of asset.componentIds) {
      if (!componentIds.has(componentId)) report.correctable_errors.push("Asset " + asset.id + " references missing component " + componentId + ".");
    }
  }
  for (const resource of manifest.resources) {
    if (!availableFiles.includes(resource.path)) {
      if (resource.required) report.missing_resources.push("Required resource " + resource.id + " is missing: " + resource.path);
      continue;
    }
    if (resource.type === "image" && !["png", "webp", "jpeg", "jpg", "gif"].includes(String(resource.format || "").toLowerCase())) {
      report.unsupported_formats.push("Image resource " + resource.id + " has unsupported format: " + String(resource.format));
    }
    if (resource.type === "audio" && !["mp3", "wav", "ogg", "m4a"].includes(String(resource.format || "").toLowerCase())) {
      report.unsupported_formats.push("Audio resource " + resource.id + " has unsupported format: " + String(resource.format));
    }
  }
  for (const relationship of manifest.relationships) {
    if (relationship.parentId && !assetIds.has(relationship.parentId) && !componentIds.has(relationship.parentId)) {
      report.correctable_errors.push("Relationship references missing parent: " + relationship.parentId);
    }
    if (relationship.childId && !assetIds.has(relationship.childId) && !componentIds.has(relationship.childId)) {
      report.correctable_errors.push("Relationship references missing child: " + relationship.childId);
    }
    const attachmentIds = new Set();
    for (const component of manifest.components) {
      for (const key of ["attachmentId", "riderAttachmentId", "weaponAttachmentId"]) {
        if (typeof component.config?.[key] === "string") attachmentIds.add(component.config[key]);
      }
      if (Array.isArray(component.config?.weaponAttachmentIds)) component.config.weaponAttachmentIds.forEach((id) => attachmentIds.add(id));
      if (Array.isArray(component.config?.attachments)) component.config.attachments.forEach((item) => { if (typeof item?.id === "string") attachmentIds.add(item.id); });
    }
    if (relationship.attachmentId && !attachmentIds.has(relationship.attachmentId) && !componentIds.has(relationship.attachmentId)) {
      report.correctable_errors.push("Relationship references missing attachment: " + relationship.attachmentId);
    }
  }
  for (const capability of manifest.capabilities) {
    if (!Object.prototype.hasOwnProperty.call(IMPLEMENTED_CAPABILITY_ADAPTERS, capability.type) &&
        !Object.prototype.hasOwnProperty.call(UNIMPLEMENTED_CAPABILITY_ADAPTERS, capability.type)) {
      report.unsupported_capabilities.push(capability.id + ": " + capability.type);
    } else if (UNIMPLEMENTED_CAPABILITY_ADAPTERS[capability.type]) {
      report.unsupported_capabilities.push(capability.id + ": " + capability.type + " — " + UNIMPLEMENTED_CAPABILITY_ADAPTERS[capability.type]);
    }
    if (capability.componentId && !componentIds.has(capability.componentId)) {
      report.correctable_errors.push("Capability " + capability.id + " references missing component " + capability.componentId + ".");
    }
  }
  for (const dependency of manifest.dependencies.map(normalizeDependency).filter(Boolean)) {
    if (!dependency.packageId) report.correctable_errors.push("Dependency is missing packageId.");
    if (dependency.schemaVersion && dependency.schemaVersion !== "1.0") report.incompatible_versions.push("Dependency " + dependency.packageId + " uses incompatible schema " + dependency.schemaVersion + ".");
  }

  const unsupportedTypes = manifest.resources.filter((resource) => !["image", "audio", "animation", "data", "rig", "effect"].includes(resource.type));
  if (unsupportedTypes.length) report.unsupported_formats.push(...unsupportedTypes.map((resource) => "Unsupported resource type " + resource.type + " for " + resource.id));

  if (!availableFiles.length) report.missing_resources.push("Package contains no resources.");
  report.resolved = {
    manifest,
    assets: manifest.assets,
    components: manifest.components,
    capabilities: manifest.capabilities,
    resources: manifest.resources,
    relationships: manifest.relationships
  };
  report.valid = report.validContract &&
    !report.correctable_errors.length &&
    !report.missing_resources.length &&
    !report.unsupported_formats.length &&
    !report.unsupported_capabilities.length &&
    !report.incompatible_versions.length &&
    !report.security_violations.length;
  return report;
}
