import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UNIVERSAL_ASSET_TYPES,
  UNIVERSAL_CAPABILITY_TYPES,
  UNIVERSAL_COMPONENT_TYPES,
  CAPABILITY_CONFIG_FIELDS,
  validateUniversalPackage
} from "../game/studio/universalPackageContract.mjs";
import { UNIVERSAL_COMPONENT_SCHEMAS } from "../game/studio/universalComponentRegistry.mjs";
import {
  MONSTER_FIELDS,
  PLANT_FIELDS,
  STAGE_FIELDS
} from "../game/studio/stageEncounterConfig.mjs";
import { validateUniversalStagePackage } from "../game/studio/universalStagePackage.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = async (relativePath) => JSON.parse(await readFile(path.join(ROOT, relativePath), "utf8"));
const sorted = (values) => [...values].sort();

function resolvePointer(root, pointer) {
  if (!pointer.startsWith("#/")) throw new Error("External JSON Schema references are not allowed: " + pointer);
  return pointer.slice(2).split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce((value, part) => value?.[part], root);
}

function inspectSchema(node, root, location = "$", visited = new Set()) {
  if (!node || typeof node !== "object") return;
  if (visited.has(node)) return;
  visited.add(node);
  if (typeof node.$ref === "string") {
    assert.ok(resolvePointer(root, node.$ref), location + " has an unresolved reference " + node.$ref);
  }
  if (node.type === "object") {
    assert.ok(Object.prototype.hasOwnProperty.call(node, "additionalProperties"), location + " must explicitly close or define additional properties.");
    assert.notEqual(node.additionalProperties, true, location + " must not allow arbitrary additional properties.");
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "properties" || key === "patternProperties" || key === "$defs") {
      for (const [name, child] of Object.entries(value || {})) inspectSchema(child, root, location + "." + key + "." + name, visited);
    } else if (key === "additionalProperties" && value && typeof value === "object") {
      inspectSchema(value, root, location + ".additionalProperties", visited);
    } else if (key === "items" && value && typeof value === "object") {
      inspectSchema(value, root, location + ".items", visited);
    } else if (["oneOf", "anyOf", "allOf", "not", "if", "then", "else"].includes(key)) {
      if (Array.isArray(value)) value.forEach((child, index) => inspectSchema(child, root, location + "." + key + "[" + index + "]", visited));
      else inspectSchema(value, root, location + "." + key, visited);
    }
  }
}

function assertSchemaVocabulary(schema) {
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.deepEqual(sorted(schema.$defs.asset.properties.type.enum), sorted(UNIVERSAL_ASSET_TYPES));
  const componentVariants = schema.$defs.component.oneOf;
  const componentTypes = componentVariants.map((variant) => variant.properties.type.const);
  assert.deepEqual(sorted(componentTypes), sorted(UNIVERSAL_COMPONENT_TYPES));
  for (const type of UNIVERSAL_COMPONENT_TYPES) {
    const variant = componentVariants.find((entry) => entry.properties.type.const === type);
    assert.equal(variant.properties.config.$ref, "#/$defs/componentConfig/" + type);
    const config = schema.$defs.componentConfig[type];
    const runtimeFields = UNIVERSAL_COMPONENT_SCHEMAS[type].fields;
    assert.deepEqual(sorted(Object.keys(config.properties)), sorted(Object.keys(runtimeFields)), type + " config fields drifted.");
    const runtimeRequired = Object.entries(runtimeFields).filter(([, descriptor]) => descriptor.required).map(([field]) => field);
    assert.deepEqual(sorted(config.required || []), sorted(runtimeRequired), type + " required fields drifted.");
  }

  const capabilityVariants = schema.$defs.capability.oneOf;
  const capabilityTypes = capabilityVariants.map((variant) => variant.properties.type.const);
  assert.deepEqual(sorted(capabilityTypes), sorted(UNIVERSAL_CAPABILITY_TYPES));
  for (const type of UNIVERSAL_CAPABILITY_TYPES) {
    const variant = capabilityVariants.find((entry) => entry.properties.type.const === type);
    assert.equal(variant.properties.config.$ref, "#/$defs/capabilityConfig/" + type);
    assert.deepEqual(sorted(Object.keys(schema.$defs.capabilityConfig[type].properties)), sorted(CAPABILITY_CONFIG_FIELDS[type]), type + " capability config fields drifted.");
  }
}

function assertStageVocabulary(schema) {
  const stageMap = schema.properties.stage.properties.stages;
  const stageOne = stageMap.properties["1"];
  const otherStages = Object.values(stageMap.patternProperties)[0];
  assert.deepEqual(sorted(Object.keys(stageOne.properties)), sorted(STAGE_FIELDS));
  assert.deepEqual(sorted(Object.keys(stageOne.properties.monsters.items.properties)), sorted(MONSTER_FIELDS));
  assert.deepEqual(sorted(Object.keys(stageOne.properties.plants.items.properties)), sorted(PLANT_FIELDS));
  assert.equal(stageOne.properties.monsters.items.properties.wave.maximum, 5);
  assert.equal(otherStages.properties.monsters.items.properties.wave.maximum, 10);
}

const universalSchema = await readJson("schemas/universal-package.schema.json");
const stageSchema = await readJson("schemas/universal-stage-package.schema.json");
inspectSchema(universalSchema, universalSchema);
inspectSchema(stageSchema, stageSchema);
assertSchemaVocabulary(universalSchema);
assertStageVocabulary(stageSchema);

const universalValid = await readJson("schemas/examples/universal-package.valid.json");
const universalInvalidField = await readJson("schemas/examples/universal-package.invalid-unknown-field.json");
const universalInvalidCapability = await readJson("schemas/examples/universal-package.invalid-unknown-capability.json");
const availableFiles = ["manifest.json", ...universalValid.resources.map((resource) => resource.path)];
const validReport = validateUniversalPackage(universalValid, availableFiles, []);
assert.equal(validReport.valid, true, JSON.stringify(validReport.errors));
const invalidFieldReport = validateUniversalPackage(universalInvalidField, availableFiles, []);
assert.ok(invalidFieldReport.errors.some((error) => error.code === "UNKNOWN_FIELD" && error.path === "manifest.unreviewedFeature"));
const invalidCapabilityReport = validateUniversalPackage(universalInvalidCapability, availableFiles, []);
assert.ok(invalidCapabilityReport.errors.some((error) => error.code === "UNKNOWN_CAPABILITY"));

const stageValid = await readJson("schemas/examples/universal-stage-package.valid.json");
const stageInvalid = await readJson("schemas/examples/universal-stage-package.invalid-unknown-field.json");
assert.doesNotThrow(() => validateUniversalStagePackage(stageValid));
assert.throws(
  () => validateUniversalStagePackage(stageInvalid),
  (error) => error.code === "UNKNOWN_FIELD" && /bossWave/.test(error.path)
);

process.stdout.write("Package JSON Schemas, runtime vocabularies, and valid/invalid examples are in sync.\n");
