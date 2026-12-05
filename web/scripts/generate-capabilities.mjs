import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { validateCapabilityEvidence } from "../game/studio/capabilityEvidence.mjs";
import { STUDIO_PLANT_BEHAVIORS } from "../game/studio/plantProfiles.mjs";
import { EFFECT_LIBRARY, EFFECT_SHAPES, EFFECT_TRIGGERS } from "../game/vfx/effects/effectLibrary.mjs";
import { MONSTER_EVENT_IDS, MONSTER_MOTION_STATES, MONSTER_STEP_KINDS } from "../game/studio/monsterEventRuntime.mjs";
import { MONSTER_STATUS_EFFECT_DEFINITIONS } from "../game/studio/monsterStatusEffects.mjs";
import { CUTOUT_CURVE_FUNCTIONS, CUTOUT_EASING_FUNCTIONS, CUTOUT_RIG_PART_TYPES } from "../game/studio/cutoutPackageImporter.mjs";
import { CHARACTER_STATUS_STATES, SINGLE_IMAGE_ONLY_STATE_IDS } from "../game/studio/characterStateAnimations.mjs";
import { UNIVERSAL_ASSET_TYPES, UNIVERSAL_CAPABILITY_TYPES, UNIVERSAL_COMPONENT_TYPES } from "../game/studio/universalPackageContract.mjs";
import { PHASER_COMPATIBILITY_POLICY } from "../game/studio/phaserSemverCompatibility.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = resolve(ROOT, "game/studio/capabilities.json");
const STATUS = "declared";

function entries(prefix, values, source, symbol, metadata = () => ({})) {
  return values.map((value) => {
    const item = typeof value === "string" ? { id: value } : value;
    return {
      id: prefix + "." + String(item.id).replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase(),
      key: item.id,
      domain: prefix,
      status: STATUS,
      source: { path: source, export: symbol },
      ...metadata(item)
    };
  });
}

export function buildCapabilities() {
  const capabilities = [
    ...entries("plant.behavior", Object.keys(STUDIO_PLANT_BEHAVIORS), "game/studio/plantProfiles.mjs", "STUDIO_PLANT_BEHAVIORS"),
    ...entries("effect.trigger", Object.keys(EFFECT_TRIGGERS), "game/vfx/effects/effectLibrary.mjs", "EFFECT_TRIGGERS"),
    ...entries("effect.definition", EFFECT_LIBRARY, "game/vfx/effects/effectLibrary.mjs", "EFFECT_LIBRARY", (item) => ({
      trigger: item.trigger,
      appliesTo: [...item.appliesTo]
    })),
    ...entries("effect.shape", Object.keys(EFFECT_SHAPES), "game/vfx/effects/effectLibrary.mjs", "EFFECT_SHAPES"),
    ...entries("monster.event", MONSTER_EVENT_IDS, "game/studio/monsterEventRuntime.mjs", "MONSTER_EVENT_IDS"),
    ...entries("monster.step-kind", MONSTER_STEP_KINDS, "game/studio/monsterEventRuntime.mjs", "MONSTER_STEP_KINDS"),
    ...entries("monster.motion-state", MONSTER_MOTION_STATES, "game/studio/monsterEventRuntime.mjs", "MONSTER_MOTION_STATES"),
    ...entries("status-effect", MONSTER_STATUS_EFFECT_DEFINITIONS, "game/studio/monsterStatusEffects.mjs", "MONSTER_STATUS_EFFECT_DEFINITIONS", (item) => ({
      visualEffectId: item.visualEffectId,
      stateId: item.stateId
    })),
    ...entries("cutout.curve", CUTOUT_CURVE_FUNCTIONS, "game/studio/cutoutPackageImporter.mjs", "CUTOUT_CURVE_FUNCTIONS"),
    ...entries("cutout.easing", CUTOUT_EASING_FUNCTIONS, "game/studio/cutoutPackageImporter.mjs", "CUTOUT_EASING_FUNCTIONS"),
    ...entries("cutout.rig-part", CUTOUT_RIG_PART_TYPES, "game/studio/cutoutPackageImporter.mjs", "CUTOUT_RIG_PART_TYPES"),
    ...entries("character.status-state", CHARACTER_STATUS_STATES, "game/studio/characterStateAnimations.mjs", "CHARACTER_STATUS_STATES"),
    ...entries("character.single-image-state", SINGLE_IMAGE_ONLY_STATE_IDS, "game/studio/characterStateAnimations.mjs", "SINGLE_IMAGE_ONLY_STATE_IDS"),
    ...entries("universal.asset-type", UNIVERSAL_ASSET_TYPES, "game/studio/universalPackageContract.mjs", "UNIVERSAL_ASSET_TYPES"),
    ...entries("universal.component-type", UNIVERSAL_COMPONENT_TYPES, "game/studio/universalPackageContract.mjs", "UNIVERSAL_COMPONENT_TYPES"),
    ...entries("universal.capability-type", UNIVERSAL_CAPABILITY_TYPES, "game/studio/universalPackageContract.mjs", "UNIVERSAL_CAPABILITY_TYPES"),
    {
      id: "engine.phaser-compatibility",
      key: "phaser-compatibility",
      domain: "engine",
      status: STATUS,
      source: { path: "game/studio/phaserSemverCompatibility.mjs", export: "PHASER_COMPATIBILITY_POLICY" },
      policy: { ...PHASER_COMPATIBILITY_POLICY }
    }
  ];
  capabilities.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const ids = new Set();
  for (const capability of capabilities) {
    if (ids.has(capability.id)) throw new Error("Duplicate capability id: " + capability.id);
    ids.add(capability.id);
    if (capability.status !== STATUS || !capability.source?.path || !capability.source?.export) {
      throw new Error("Capability is missing declared status or source evidence: " + capability.id);
    }
  }
  return {
    format: "farmvsmonsters-capabilities",
    version: 1,
    policy: {
      initialStatus: "declared",
      productionRequires: "verified",
      statusOrder: ["declared", "validated", "implemented", "verified"]
    },
    generatedFrom: [
      "game/studio/plantProfiles.mjs",
      "game/vfx/effects/effectLibrary.mjs",
      "game/studio/monsterEventRuntime.mjs",
      "game/studio/monsterStatusEffects.mjs",
      "game/studio/cutoutPackageImporter.mjs",
      "game/studio/characterStateAnimations.mjs",
      "game/studio/universalPackageContract.mjs",
      "game/studio/phaserSemverCompatibility.mjs"
    ],
    capabilities
  };
}

export function renderCapabilities() {
  return JSON.stringify(buildCapabilities(), null, 2) + "\n";
}

export function normalizeGeneratedText(text) {
  return String(text).replace(/\r\n/g, "\n");
}

async function main() {
  const expected = renderCapabilities();
  const registry = buildCapabilities();
  const evidence = validateCapabilityEvidence(registry, {
    fileExists: (relative) => existsSync(resolve(ROOT, relative))
  });
  if (!evidence.ok) {
    throw new Error("Invalid capability evidence promotion:\n" + evidence.problems.map((problem) =>
      (problem.id ? problem.id + ": " : "") + problem.code + ": " + problem.message
    ).join("\n"));
  }
  if (process.argv.includes("--check")) {
    let actual;
    try { actual = await readFile(OUTPUT, "utf8"); }
    catch { throw new Error("capabilities.json is missing; run npm run capabilities:build."); }
    if (normalizeGeneratedText(actual) !== normalizeGeneratedText(expected)) throw new Error("capabilities.json is stale; run npm run capabilities:build and commit the generated file.");
    process.stdout.write("Capability registry is up to date.\n");
    return;
  }
  await writeFile(OUTPUT, expected, "utf8");
  process.stdout.write("Generated " + OUTPUT + "\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { process.stderr.write(error.stack + "\n"); process.exitCode = 1; });
}
