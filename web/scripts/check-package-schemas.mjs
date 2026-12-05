import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UNIVERSAL_ASSET_TYPES,
  UNIVERSAL_CAPABILITY_TYPES,
  UNIVERSAL_COMPONENT_TYPES,
  CAPABILITY_CONFIG_FIELDS
} from "../game/studio/universalPackageContract.mjs";
import { validateUniversalPackage } from "../game/studio/universalPackageValidator.mjs";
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
    if (Array.isArray(value)) {
      value.forEach((child, index) => {
        if (child && typeof child === "object") inspectSchema(child, root, location + "." + key + "[" + index + "]", visited);
      });
    } else if (value && typeof value === "object") {
      inspectSchema(value, root, location + "." + key, visited);
    }
  }
}

function assertSchemaVocabulary(schema) {
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.deepEqual(sorted(schema.$defs.asset.properties.type.enum), sorted(UNIVERSAL_ASSET_TYPES));
  const resourcePathPattern = new RegExp(schema.$defs.resource.properties.path.pattern);
  assert.ok(resourcePathPattern.test("resources/preview.png"));
  assert.ok(resourcePathPattern.test("resources\\preview.png"));
  assert.equal(resourcePathPattern.test("resources/../preview.png"), false);
  assert.equal(resourcePathPattern.test("resources//preview.png"), false);
  assert.equal(resourcePathPattern.test("C:/preview.png"), false);
  assert.equal(resourcePathPattern.test("\\\\server\\share"), false);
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
  const animationStateDescriptor = UNIVERSAL_COMPONENT_SCHEMAS.AnimationComponent.fields.states.additionalProperties;
  assert.deepEqual(sorted(Object.keys(schema.$defs.animationState.properties)), sorted(Object.keys(animationStateDescriptor.properties)));
  assert.deepEqual(sorted(schema.$defs.animationState.required), sorted(Object.entries(animationStateDescriptor.properties).filter(([, descriptor]) => descriptor.required).map(([field]) => field)));
  assert.deepEqual(sorted(Object.keys(schema.$defs.movementState.properties)), sorted(Object.keys(schema.$defs.animationState.properties)));
  const rigPartDescriptor = UNIVERSAL_COMPONENT_SCHEMAS.RigComponent.fields.parts.items;
  assert.deepEqual(sorted(Object.keys(schema.$defs.rigPart.properties)), sorted(Object.keys(rigPartDescriptor.properties)));
  assert.deepEqual(sorted(schema.$defs.rigPart.required), sorted(Object.entries(rigPartDescriptor.properties).filter(([, descriptor]) => descriptor.required).map(([field]) => field)));
  assert.deepEqual(sorted(schema.$defs.rigPart.properties.type.enum), sorted(rigPartDescriptor.properties.type.allowed));
  const spriteSheetDescriptor = UNIVERSAL_COMPONENT_SCHEMAS.AnimationComponent.fields.spriteSheet;
  assert.deepEqual(sorted(Object.keys(schema.$defs.spriteSheet.properties)), sorted(Object.keys(spriteSheetDescriptor.properties)));
  assert.deepEqual(sorted(schema.$defs.spriteSheet.required), sorted(Object.entries(spriteSheetDescriptor.properties).filter(([, descriptor]) => descriptor.required).map(([field]) => field)));

  const capabilityVariants = schema.$defs.capability.oneOf;
  const capabilityTypes = capabilityVariants.map((variant) => variant.properties.type.const);
  assert.deepEqual(sorted(capabilityTypes), sorted(UNIVERSAL_CAPABILITY_TYPES));
  for (const type of UNIVERSAL_CAPABILITY_TYPES) {
    const variant = capabilityVariants.find((entry) => entry.properties.type.const === type);
    assert.equal(variant.properties.config.$ref, "#/$defs/capabilityConfig/" + type);
    assert.deepEqual(sorted(Object.keys(schema.$defs.capabilityConfig[type].properties)), sorted(CAPABILITY_CONFIG_FIELDS[type]), type + " capability config fields drifted.");
  }
  for (const type of ["attachment", "weapon"]) {
    const attachments = schema.$defs.capabilityConfig[type].properties.attachments;
    assert.equal(attachments.type, "array");
    assert.deepEqual(sorted(Object.keys(attachments.items.properties)), ["id", "parentPartId", "x", "y"]);
    assert.equal(attachments.items.additionalProperties, false);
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
  const stageIdPattern = new RegExp(Object.keys(stageMap.patternProperties)[0]);
  assert.ok(stageIdPattern.test("2") && stageIdPattern.test("100"));
  assert.equal(stageIdPattern.test("101"), false);
}

const universalSchema = await readJson("schemas/universal-package.schema.json");
const stageSchema = await readJson("schemas/universal-stage-package.schema.json");
inspectSchema(universalSchema, universalSchema);
inspectSchema(stageSchema, stageSchema);
assert.equal(stageSchema.$schema, "https://json-schema.org/draft/2020-12/schema");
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
const stageBackgroundPattern = new RegExp(stageSchema.properties.stage.properties.stages.properties["1"].properties.background.pattern);
assert.ok(stageBackgroundPattern.test(stageValid.stage.stages["1"].background));
assert.ok(stageBackgroundPattern.test("/assets/backgrounds/field.SVG"));
assert.throws(
  () => validateUniversalStagePackage(stageInvalid),
  (error) => error.code === "UNKNOWN_FIELD" && /bossWave/.test(error.path)
);

process.stdout.write("Package JSON Schemas, runtime vocabularies, and valid/invalid examples are in sync.\n");
