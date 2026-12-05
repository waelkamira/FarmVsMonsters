import { validateUniversalPackageManifest } from "./universalPackageContract.mjs";
import { IMPLEMENTED_CAPABILITY_ADAPTERS, UNIMPLEMENTED_CAPABILITY_ADAPTERS } from "./capabilityRuntime.mjs";
import { UNIVERSAL_COMPONENT_SCHEMAS } from "./universalComponentRegistry.mjs";

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EXECUTABLE_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".wasm", ".exe", ".dll", ".sh", ".bat", ".ps1", ".py"]);
export const ANIMATION_STATE_FIELDS = Object.freeze(["resourceId", "rigId", "frameCount", "startFrame", "endFrame", "fps", "durationMs", "loop"]);
const ANIMATION_STATE_FIELD_SET = new Set(ANIMATION_STATE_FIELDS);

const emptyReport = () => ({
  valid: false,
  validContract: false,
  correctable_errors: [],
  missing_resources: [],
  unsupported_formats: [],
  unsupported_capabilities: [],
  incompatible_versions: [],
  security_violations: [],
  errors: [],
  resolved: null
});

function isObject(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }

function finiteIn(value, min, max) {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max;
}

function inferUnknownFieldPath(message) {
  const nested = message.match(/^Component (.+) has unknown nested field: ([^.]+)\.?$/);
  if (nested) {
    const [componentId, ...segments] = nested[1].split(".");
    return "components[" + componentId + "].config." + [...segments, nested[2]].join(".");
  }
  const manifest = message.match(/^Unknown manifest field: (.+)$/);
  if (manifest) return "manifest." + manifest[1];
  return null;
}

function populateStructuredErrors(report) {
  const categories = [
    ["correctable_errors", "INVALID_PACKAGE"],
    ["missing_resources", "MISSING_RESOURCE"],
    ["unsupported_formats", "UNSUPPORTED_FORMAT"],
    ["unsupported_capabilities", "UNSUPPORTED_CAPABILITY"],
    ["incompatible_versions", "INCOMPATIBLE_VERSION"],
    ["security_violations", "SECURITY_VIOLATION"]
  ];
  for (const [category, fallbackCode] of categories) {
    for (const message of report[category]) {
      if (report.errors.some((entry) => entry.message === message)) continue;
      const code = /unknown (?:manifest |nested |config )?field/i.test(message) ? "UNKNOWN_FIELD" : fallbackCode;
      report.errors.push({ code, path: code === "UNKNOWN_FIELD" ? inferUnknownFieldPath(message) : null, category, message });
    }
  }
}

export function validateField(type, value, label, errors = []) {
  const descriptor = typeof type === "object" ? type : (
    String(type).startsWith("enum:")
      ? { type:"enum", required:true, allowed:String(type).slice(5).split("|") }
      : { type:String(type).replace(/^optional/, "").replace(/^optionalNumber$/, "number"), required:!String(type).startsWith("optional") }
  );
  if (value === undefined) {
    if (descriptor.required) errors.push(label + " is required.");
    return;
  }
  switch (descriptor.type) {
    case "string":
      if (typeof value !== "string") { errors.push(label + " must be a string."); break; }
      if (descriptor.pattern) { try { if (!new RegExp(descriptor.pattern).test(value)) errors.push(label + " does not match pattern " + descriptor.pattern); } catch { errors.push(label + " has an invalid declared pattern."); } }
      if (typeof descriptor.minLength === "number" && value.length < descriptor.minLength) errors.push(label + " is shorter than " + descriptor.minLength);
      if (typeof descriptor.maxLength === "number" && value.length > descriptor.maxLength) errors.push(label + " is longer than " + descriptor.maxLength);
      break;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) { errors.push(label + " must be a finite number."); break; }
      if (typeof descriptor.min === "number" && value < descriptor.min) errors.push(label + " must be >= " + descriptor.min);
      if (typeof descriptor.max === "number" && value > descriptor.max) errors.push(label + " must be <= " + descriptor.max);
      break;
    case "enum":
      if (!Array.isArray(descriptor.allowed) || !descriptor.allowed.includes(value)) errors.push(label + " must be one of " + (descriptor.allowed || []).join(", "));
      break;
    case "boolean":
      if (typeof value !== "boolean") errors.push(label + " must be a boolean.");
      break;
    case "attachmentPoint":
      if (!isObject(value) || !finiteIn(value.x, -4096, 4096) || !finiteIn(value.y, -4096, 4096)) errors.push(label + " must be an attachment point with x/y coordinates.");
      else for (const key of Object.keys(value)) if (!["x","y"].includes(key)) errors.push(label + " has unknown nested field: " + key);
      break;
    case "stringList":
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !ID_PATTERN.test(item))) errors.push(label + " must be an array of lowercase IDs.");
      break;
    case "animationStates":
      if (!isObject(value)) errors.push(label + " must be an animation state object.");
      else for (const [stateId, state] of Object.entries(value)) {
        if (!ID_PATTERN.test(stateId)) errors.push(label + " has invalid state ID: " + stateId);
        if (!isObject(state)) errors.push(label + "." + stateId + " must be an object.");
        else for (const key of Object.keys(state)) {
          if (!ANIMATION_STATE_FIELD_SET.has(key)) {
            errors.push(label + "." + stateId + " has unknown nested field: " + key);
          }
        }
      }
      break;
    case "rigParts":
      if (!Array.isArray(value) || value.length > 64) { errors.push(label + " must be an array of at most 64 rig part objects."); break; }
      value.forEach((item, index) => {
        if (!isObject(item)) { errors.push(label + "[" + index + "] must be an object."); return; }
        for (const key of Object.keys(item)) {
          if (!["id", "parentId", "type", "point", "pivot", "width", "height", "resourceId"].includes(key)) {
            errors.push(label + "[" + index + "] has unknown nested field: " + key);
          }
        }
        if (typeof item.id !== "string" || !ID_PATTERN.test(item.id)) errors.push(label + "[" + index + "].id must be a lowercase ID.");
        if (item.parentId != null && (typeof item.parentId !== "string" || !ID_PATTERN.test(item.parentId))) errors.push(label + "[" + index + "].parentId must be a lowercase ID.");
        if (item.point != null) validateField({ type:"attachmentPoint", required:true }, item.point, label + "[" + index + "].point", errors);
      });
      break;
    case "optionalSpriteSheet":
      if (!isObject(value)) errors.push(label + " must be a sprite sheet object.");
      else {
        for (const key of Object.keys(value)) {
          if (!["rows", "columns", "frameCount", "frameWidth", "frameHeight", "loop", "fps"].includes(key)) {
            errors.push(label + " has unknown nested field: " + key);
          }
        }
        if (value.rows != null && (!Number.isInteger(value.rows) || value.rows < 1 || value.rows > 100)) errors.push(label + ".rows must be an integer from 1 to 100.");
        if (value.columns != null && (!Number.isInteger(value.columns) || value.columns < 1 || value.columns > 100)) errors.push(label + ".columns must be an integer from 1 to 100.");
      }
      break;
    case "array":
      if (!Array.isArray(value)) { errors.push(label + " must be an array."); break; }
      if (typeof descriptor.minItems === "number" && value.length < descriptor.minItems) errors.push(label + " needs at least " + descriptor.minItems + " items.");
      if (typeof descriptor.maxItems === "number" && value.length > descriptor.maxItems) errors.push(label + " exceeds " + descriptor.maxItems + " items.");
      if (descriptor.items) value.forEach((item, index) => validateField(descriptor.items, item, label + "[" + index + "]", errors));
      break;
    case "object":
      if (!isObject(value)) { errors.push(label + " must be an object."); break; }
      if (descriptor.properties) for (const [key, nested] of Object.entries(descriptor.properties)) validateField(nested, value[key], label + "." + key, errors);
      for (const key of Object.keys(value)) {
        if (descriptor.properties && !Object.hasOwn(descriptor.properties, key)) {
          if (descriptor.additionalProperties && typeof descriptor.additionalProperties === "object") {
            validateField(descriptor.additionalProperties, value[key], label + "." + key, errors);
          } else if (descriptor.additionalProperties !== true) {
            errors.push(label + " has unknown nested field: " + key);
          }
        }
      }
      break;
  }
}

function validateComponentConfig(component, report, manifest) {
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
      const message = "Component " + component.id + " has unknown config field: " + key;
      report.correctable_errors.push(message);
      report.errors.push({
        code: "UNKNOWN_FIELD",
        path: "components[" + component.id + "].config." + key,
        category: "correctable_errors",
        message
      });
    }

    if (component.type === "RigComponent") {
      const rig = component.config;
      const parts = Array.isArray(rig.parts) ? rig.parts : [];
      const ids = new Set();
      for (const part of parts) {
        if (!isObject(part)) continue;
        if (typeof part.id === "string") {
          if (ids.has(part.id)) report.correctable_errors.push("RigComponent " + component.id + " contains duplicate rig part ID " + part.id + ".");
          ids.add(part.id);
        }
      }
      for (const part of parts) {
        if (!isObject(part)) continue;
        if (part.parentId != null && part.parentId !== "root" && !ids.has(part.parentId)) {
          report.correctable_errors.push("RigComponent " + component.id + " part " + String(part.id) + " references missing parent " + part.parentId + ".");
        }
        if (typeof part.resourceId === "string") {
          const resources = new Set((manifest?.resources || []).map((resource) => resource.id));
          if (!resources.has(part.resourceId)) report.correctable_errors.push("RigComponent " + component.id + " part " + String(part.id) + " references missing resource " + part.resourceId + ".");
        }
      }
      const children = new Map(parts.filter(isObject).map((part) => [part.id, part.parentId || "root"]));
      for (const id of ids) {
        const visited = new Set([id]);
        let parent = children.get(id);
        while (parent && parent !== "root") {
          if (visited.has(parent)) {
            report.correctable_errors.push("RigComponent " + component.id + " contains a circular parent relationship at " + parent + ".");
            break;
          }
          visited.add(parent);
          parent = children.get(parent);
        }
      }
    }

    if (component.type === "AnimationComponent") {
      const states = component.config.states;
      if (isObject(states)) {
        for (const [stateId, state] of Object.entries(states)) {
          if (!ID_PATTERN.test(stateId)) report.correctable_errors.push("AnimationComponent " + component.id + " has invalid state ID " + stateId + ".");
          if (!isObject(state)) continue;
          for (const key of Object.keys(state)) if (!ANIMATION_STATE_FIELD_SET.has(key)) report.correctable_errors.push("AnimationComponent " + component.id + " state " + stateId + " has unknown nested field " + key + ".");
          if (!Object.hasOwn(state, "frameCount")) report.correctable_errors.push("AnimationComponent " + component.id + " state " + stateId + " is missing required frameCount.");
          if (Object.hasOwn(state, "startFrame") && Object.hasOwn(state, "endFrame") &&
              (state.startFrame > state.endFrame || state.endFrame >= state.frameCount)) {
            report.correctable_errors.push("AnimationComponent " + component.id + " state " + stateId + " has invalid frame range.");
          }
          if (typeof state.resourceId === "string") {
            const resources = new Set((manifest?.resources || []).map((resource) => resource.id));
            if (!resources.has(state.resourceId)) report.correctable_errors.push("AnimationComponent " + component.id + " state " + stateId + " references missing resource " + state.resourceId + ".");
          }
          if (typeof state.rigId === "string") {
            const rigs = new Set((manifest?.components || []).filter((item) => item.type === "RigComponent").map((item) => item.config?.rigId));
            if (!rigs.has(state.rigId)) report.correctable_errors.push("AnimationComponent " + component.id + " state " + stateId + " references missing rig " + state.rigId + ".");
          }
        }
      }
    }

    if (component.type === "AnimationComponent" && isObject(component.config.spriteSheet)) {
      const sheet = component.config.spriteSheet;
      const rows = sheet.rows, columns = sheet.columns, frameCount = sheet.frameCount;
      if (Number.isInteger(rows) && Number.isInteger(columns) && Number.isInteger(frameCount) && rows * columns !== frameCount) {
        report.correctable_errors.push("AnimationComponent " + component.id + " sprite sheet frameCount must equal rows × columns.");
      }
    }
    const resourceIds = new Set((manifest?.resources || []).map((resource) => resource.id));
    for (const field of ["resourceId", "visualEffectId"]) {
      if (typeof component.config[field] === "string" && !resourceIds.has(component.config[field])) {
        report.correctable_errors.push("Component " + component.id + " references missing resource " + component.config[field] + ".");
      }
    }
    if (typeof component.config.projectileId === "string") {
      const projectileResource = (manifest?.components || []).find((item) => item.type === "ProjectileComponent" && item.config?.projectileId === component.config.projectileId);
      if (!projectileResource) report.correctable_errors.push("Component " + component.id + " references unresolved projectile " + component.config.projectileId + ".");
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
    const message = "Manifest must be a JSON object.";
    report.correctable_errors.push(message);
    report.errors.push({ code: "INVALID_PACKAGE", path: "manifest", category: "correctable_errors", message });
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
    let category = "correctable_errors";
    if (error.code === "UNKNOWN_CAPABILITY") {
      category = "unsupported_capabilities";
      report.unsupported_capabilities.push(message);
    } else if (error.code === "UNKNOWN_FIELD") {
      report.correctable_errors.push(message);
    } else if (/missing/i.test(message)) {
      category = "missing_resources";
      report.missing_resources.push(message);
    } else if (/version|engine|incompatible/i.test(message)) {
      category = "incompatible_versions";
      report.incompatible_versions.push(message);
    } else if (/unsafe|traversal|script|javascript|executable/i.test(message)) {
      category = "security_violations";
      report.security_violations.push(message);
    } else {
      report.correctable_errors.push(message);
    }
    report.errors.push({
      code: error.code || "INVALID_PACKAGE",
      path: error.path || null,
      category,
      message
    });
    populateStructuredErrors(report);
    return report;
  }

  for (const component of manifest.components) validateComponentConfig(component, report, manifest);

  const assetIds = new Set(manifest.assets.map((asset) => asset.id));
  const componentIds = new Set(manifest.components.map((component) => component.id));
  const capabilityIds = new Set(manifest.capabilities.map((capability) => capability.id));
  const resourceIds = new Set(manifest.resources.map((resource) => resource.id));
  if (resourceIds.size !== manifest.resources.length) report.correctable_errors.push("Duplicate resource ID detected.");

  for (const asset of manifest.assets) {
    if (asset.previewResourceId && !resourceIds.has(asset.previewResourceId)) {
      report.correctable_errors.push("Asset " + asset.id + " references missing preview resource " + asset.previewResourceId + ".");
    }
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

  const rigIds = new Set(manifest.components.filter((component) => component.type === "RigComponent").map((component) => component.config?.rigId));
  for (const component of manifest.components) {
    if (component.type !== "AnimationComponent") continue;
    if (typeof component.config?.rigId === "string" && !rigIds.has(component.config.rigId)) {
      report.correctable_errors.push("AnimationComponent " + component.id + " references missing rig " + component.config.rigId + ".");
    }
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
  populateStructuredErrors(report);
  return report;
}
