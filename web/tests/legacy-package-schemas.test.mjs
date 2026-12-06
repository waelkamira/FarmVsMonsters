import assert from "node:assert/strict";
import test from "node:test";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import capabilities from "../game/studio/capabilities.json" with { type: "json" };
import {
  CUTOUT_CURVE_FUNCTIONS,
  CUTOUT_EASING_FUNCTIONS,
  CUTOUT_RIG_PART_TYPES
} from "../game/studio/cutoutPackageImporter.mjs";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..");
const CONTRACT_ROOT = path.join(WEB_ROOT, "contracts");
const EXAMPLES_ROOT = path.join(CONTRACT_ROOT, "examples");
const SCHEMA_NAMES = ["manifest", "plant-def", "monster-def", "pvz-rig", "pvz-effects"];
const sorted = (values) => [...values].sort();
const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true, strict: true });

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

const schemas = Object.fromEntries(await Promise.all(SCHEMA_NAMES.map(async (name) => [
  name,
  await readJson(path.join(CONTRACT_ROOT, name + ".schema.json"))
])));
const validators = Object.fromEntries(SCHEMA_NAMES.map((name) => [name, ajv.compile(schemas[name])]));

function packageCodeFor(errors) {
  if (errors.some((error) => error.keyword === "additionalProperties")) return "UNKNOWN_FIELD";
  if (errors.some((error) =>
    error.keyword === "propertyNames" && error.instancePath === "/effects" ||
    error.keyword === "enum" && (
      error.instancePath.endsWith("/curve/fn") ||
      error.instancePath.startsWith("/effects/")
    )
  )) return "UNKNOWN_CAPABILITY";
  return "INVALID_SCHEMA";
}

function assertValid(schemaName, value, label) {
  const validate = validators[schemaName];
  assert.ok(validate(value), label + ": " + ajv.errorsText(validate.errors, { separator: "; " }));
}

test("each valid producer example validates against its named contract", async () => {
  const files = (await readdir(path.join(EXAMPLES_ROOT, "valid"))).filter((name) => name.endsWith(".json")).sort();
  assert.deepEqual(files, sorted(SCHEMA_NAMES.map((name) => name + ".json")));

  for (const file of files) {
    const schemaName = path.basename(file, ".json");
    assertValid(schemaName, await readJson(path.join(EXAMPLES_ROOT, "valid", file)), file);
  }
});

test("each invalid producer example fails with its expected package diagnostic code", async () => {
  const files = (await readdir(path.join(EXAMPLES_ROOT, "invalid")))
    .filter((name) => name.endsWith(".invalid.json"))
    .sort();
  assert.deepEqual(files, sorted(SCHEMA_NAMES.map((name) => name + ".invalid.json")));

  for (const file of files) {
    const schemaName = file.slice(0, -".invalid.json".length);
    const value = await readJson(path.join(EXAMPLES_ROOT, "invalid", file));
    const expected = await readJson(path.join(EXAMPLES_ROOT, "invalid", schemaName + ".invalid.expected.json"));
    const valid = validators[schemaName](value);
    assert.equal(valid, false, file + " unexpectedly passed");
    assert.equal(packageCodeFor(validators[schemaName].errors || []), expected.expectedCode, file);
  }
});

test("P001 and M003 package JSON files conform to the producer-facing schemas", async () => {
  const fixtures = [
    { directory: path.join(REPO_ROOT, "files from claude", "P001"), definition: "plant-def", assetType: "plant" },
    { directory: path.join(REPO_ROOT, "files from claude"), definition: "monster-def", assetType: "monster" }
  ];

  for (const fixture of fixtures) {
    assertValid("manifest", await readJson(path.join(fixture.directory, "manifest.json")), fixture.assetType + " manifest");
    assertValid(fixture.definition, await readJson(path.join(fixture.directory, fixture.definition + ".json")), fixture.assetType + " definition");
    assertValid("pvz-rig", await readJson(path.join(fixture.directory, "pvz-rig.json")), fixture.assetType + " rig");
    assertValid("pvz-effects", await readJson(path.join(fixture.directory, "pvz-effects.json")), fixture.assetType + " effects");
  }
});

test("schema vocabularies remain aligned with runtime and capability registry sources", () => {
  const rigSchema = schemas["pvz-rig"];
  const effectSchema = schemas["pvz-effects"];
  const registryEffects = capabilities.capabilities
    .filter((capability) => capability.domain === "effect.definition")
    .map((capability) => capability.key);
  const registryTriggers = [...new Set(capabilities.capabilities
    .filter((capability) => capability.domain === "effect.definition")
    .map((capability) => capability.trigger))];
  const rigPartTypes = ["spritePart", "wheelPart", "helicalConePart"]
    .map((name) => rigSchema.$defs[name].properties.type.const);

  assert.deepEqual(sorted(rigSchema.$defs.curve.properties.fn.enum), sorted(CUTOUT_CURVE_FUNCTIONS));
  assert.deepEqual(sorted(rigSchema.$defs.curve.properties.easing.enum), sorted(CUTOUT_EASING_FUNCTIONS));
  assert.deepEqual(sorted(rigPartTypes), sorted(CUTOUT_RIG_PART_TYPES));
  assert.deepEqual(sorted(effectSchema.properties.effects.propertyNames.enum), sorted(registryEffects));
  assert.deepEqual(sorted(effectSchema.$defs.effect.properties.effectId.enum), sorted(registryEffects));
  assert.deepEqual(sorted(effectSchema.$defs.effect.properties.trigger.enum), sorted(registryTriggers));
});
