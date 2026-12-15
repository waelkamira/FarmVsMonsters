import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateUniversalPackageManifest } from "../game/studio/universalPackageContract.mjs";
import { getUniversalAuthoringSchema } from "../game/studio/universalComponentRegistry.mjs";
import { resolveUniversalCapabilities } from "../game/studio/capabilityRuntime.mjs";
import { validateUniversalStagePackage } from "../game/studio/universalStagePackage.mjs";
import { extractUniversalPackageZip } from "../game/studio/universalPackageZip.server.mjs";
import { validateUniversalPackage } from "../game/studio/universalPackageValidator.mjs";
import { buildUniversalResourceWrites, validateUniversalResourceBytes } from "../game/studio/universalResourcePersistence.mjs";
import { hydrateUniversalMonsterBehavior, hydrateUniversalPlantCombat, IMPLEMENTED_CAPABILITY_ADAPTERS, UNIMPLEMENTED_CAPABILITY_ADAPTERS } from "../game/studio/capabilityRuntime.mjs";
import { validateField } from "../game/studio/universalPackageValidator.mjs";
import { isCompatiblePhaserVersion } from "../game/studio/phaserSemverCompatibility.mjs";
import { executeUniversalImportWorkflow } from "../game/studio/universalImportWorkflow.mjs";
import { updateStudioAuthoringProfile } from "../game/studio/authoringProfiles.mjs";
import { createStudioSession } from "../game/studio/signedSession.mjs";
import { NextRequest } from "next/server.js";
import { mkdtemp, rm, readFile, mkdir, writeFile, readdir } from "node:fs/promises";
import { atomicWriteFile } from "../game/studio/atomicFile.mjs";
import path from "node:path";
import os from "node:os";

const complexPackage = {
  packageFormat: "fvm-universal-package",
  packageVersion: 1,
  schemaVersion: "1.0",
  metadata: { packageId: "synthetic-mechanical-tower", name: "Synthetic Mechanical Tower", description: "Previously unseen test package" },
  assets: [{
    id: "synthetic-mechanical-tower",
    type: "monster",
    name: "Synthetic Mechanical Tower",
    previewResourceId: "tower-preview",
    componentIds: ["tower-rig", "tower-melee", "tower-ranged", "tower-projectile"]
  }],
  components: [
    { id: "tower-rig", type: "RigComponent", config: { rigId: "tower-rig", root: { x: 0, y: 0 }, parts: [{ id:"tower-body", type:"sprite-part", parentId:"root", point:{ x:0, y:0 } }] } },
    { id: "tower-melee", type: "MeleeComponent", config: { range: 180, damage: 35, cooldownMs: 1800 } },
    { id: "tower-ranged", type: "RangedAttackComponent", config: { projectileId: "tower-bolt", weaponAttachmentId: "crawler-muzzle", cooldownMs: 2200, damage: 24 } }
    ,{ id: "tower-projectile", type: "ProjectileComponent", config: { projectileId: "tower-bolt", resourceId: "tower-bolt-image", speed: 520, range: 700, collisionRadius: 22, trajectory: "straight" } }
  ],
  capabilities: [
    { id: "tower-melee-primary", type: "melee-attack", componentId: "tower-melee", config: { range: 180, cooldownMs: 1800, damageMultiplier: 1, attachmentId: "rider-hand" } },
    { id: "crawler-ranged-primary", type: "projectile-attack", componentId: "tower-ranged", config: { projectileAssetId: "tower-bolt", projectileResourceId: "tower-bolt-image", speed: 520, range: 700, cooldownMs: 2200, damageMultiplier: 0.8, attachmentId: "crawler-muzzle" } }
  ],
  relationships: [
    { type: "weapon-attached", parentId: "synthetic-mechanical-tower", childId: "tower-ranged", attachmentId: "crawler-muzzle" }
  ],
  resources: [
    { id: "tower-preview", path: "preview.png", type: "image", required: true, format: "png" },
    { id: "tower-bolt-image", path: "resources/tower-bolt.png", type: "image", required: true, format: "png" }
  ],
  dependencies: [],
  compatibility: { engine: "phaser", engineVersion: "3.90.0", minimumSchemaVersion: "1.0" },
  preview: { approximate: true }
};

test("universal package preview is authenticated, memory-only, and separate from import persistence", () => {
  const route = readFileSync(new URL("../app/api/studio/universal-package-preview/route.js", import.meta.url), "utf8");
  const workflow = readFileSync(new URL("../game/studio/universalImportWorkflow.mjs", import.meta.url), "utf8");
  const importer = readFileSync(new URL("../app/fx-studio/AtlasPackageImport.jsx", import.meta.url), "utf8");
  assert.match(route, /if \(!authorized\(request\)\).*401/);
  assert.match(route, /previewOnly: true/);
  assert.match(route, /storage: "memory"/);
  assert.match(route, /persistent: false/);
  assert.doesNotMatch(route, /writeLocalRegistryAtomically|atomicWriteFile|withFileRollback|mkdir\(/);
  assert.ok(workflow.indexOf("if (previewOnly)") < workflow.indexOf("const mutationPaths"));
  assert.match(importer, /api\/studio\/universal-package-preview/);
  assert.match(importer, /data-preview-storage="memory-only"/);
  assert.match(importer, /previewError\.validation\?\.errors/);
  assert.match(importer, /role="alert"/);
  for (const category of ["missing_resources","unsupported_formats","unsupported_capabilities","incompatible_versions","security_violations","correctable_errors"]) {
    assert.ok(importer.includes(category), `Atlas package preview must surface ${category}`);
  }
  assert.match(importer, /previewError\.conflicts\.map/);
});

test("universal package contract validates a complex mechanical enemy and schema-driven authoring", () => {
  const packageRecord = validateUniversalPackageManifest(complexPackage, ["manifest.json", "preview.png", "resources/tower-bolt.png"]);
  assert.equal(packageRecord.assets[0].id, "synthetic-mechanical-tower");
  assert.equal(packageRecord.components.length, 4);
  const asset = { universalPackage: { manifest: packageRecord } };
  const schemas = getUniversalAuthoringSchema(asset);
  assert.equal(schemas.find((entry) => entry.type === "RigComponent").title, "Rig Component");
  assert.equal(schemas.find((entry) => entry.type === "RigComponent").fields.root.type, "attachmentPoint");
});

test("generic capability runtime resolves melee and projectile capabilities without asset-name logic", () => {
  const packageRecord = validateUniversalPackageManifest(complexPackage, ["manifest.json", "preview.png", "resources/tower-bolt.png"]);
  const resolution = resolveUniversalCapabilities({ universalPackage: { manifest: packageRecord } });
  assert.equal(resolution.valid, true);
  assert.deepEqual(resolution.attacks.map((attack) => attack.kind), ["melee", "projectile"]);
  assert.deepEqual(resolution.unsupported, []);
  assert.deepEqual(resolution.executed, ["tower-melee-primary", "crawler-ranged-primary"]);
});

test("universal contract rejects unsupported capability and missing resource safely", () => {
  assert.throws(() => validateUniversalPackageManifest({
    ...complexPackage,
    capabilities: [{ id: "unsafe", type: "eval-javascript", config: {} }]
  }, ["manifest.json", "preview.png"]), /Unsupported capability/);
  assert.throws(() => validateUniversalPackageManifest({
    ...complexPackage,
    resources: complexPackage.resources.map((resource) => ({ ...resource, required: true }))
  }, ["manifest.json", "preview.png"]), /missing: resources\/tower-bolt\.png/);
});

test("universal stage package uses existing validated stage shape", () => {
  const stage = validateUniversalStagePackage({
    packageFormat: "fvm-universal-stage-package",
    packageVersion: 1,
    schemaVersion: "1.0",
    metadata: { id: "synthetic-stage", name: "Synthetic Stage" },
    stage: {
      version: 1,
      stages: {
        "1": {
          monsters: [],
          plants: [],
          background: "/assets/backgrounds/farm-battlefield-clean.svg",
          published: false,
          monstersConfigured: true,
          plantsConfigured: true
        }
      }
    }
  });
  assert.equal(stage.metadata.id, "synthetic-stage");
  assert.equal(stage.stage.version, 1);
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function dosTime() { return 0; }
function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, bytes] of entries) {
    const data = Buffer.from(bytes);
    const compressed = data;
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime(), 10);
    local.writeUInt16LE(dosTime(), 12);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const localEntry = Buffer.concat([local, nameBytes, compressed]);
    localParts.push(localEntry);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime(), 12);
    central.writeUInt16LE(dosTime(), 14);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(Buffer.concat([central, nameBytes]));
    offset += localEntry.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

test("ZIP discovery preserves unknown executable files without executing them", () => {
  const zip = makeZip([
    ["manifest.json", Buffer.from(JSON.stringify(complexPackage))],
    ["preview.png", Buffer.from([137, 80, 78, 71])],
    ["resources/tower-bolt.png", Buffer.from([137, 80, 78, 71])],
    ["electric-tree-fx.js", Buffer.from("globalThis.__executed = true")]
  ]);
  const extracted = extractUniversalPackageZip(zip);
  assert.deepEqual(extracted.unknownFiles, ["electric-tree-fx.js"]);
  assert.equal(extracted.fileNames.includes("resources/tower-bolt.png"), true);
  assert.equal(globalThis.__executed, undefined);
});

test("machine-readable validator reports missing, duplicate, unsafe and unsupported categories", () => {
  const missing = validateUniversalPackage({
    ...complexPackage,
    resources: complexPackage.resources.map((resource) => ({ ...resource, required: true }))
  }, ["manifest.json", "preview.png"], []);
  assert.equal(missing.valid, false);
  assert.ok(missing.missing_resources.length > 0);

  const duplicate = validateUniversalPackage({
    ...complexPackage,
    assets: [
      complexPackage.assets[0],
      { ...complexPackage.assets[0] }
    ]
  }, ["manifest.json", "preview.png", "resources/tower-bolt.png"], []);
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.correctable_errors.length > 0);

  const unsafe = validateUniversalPackage(complexPackage, ["manifest.json", "../preview.png"], ["evil.js"]);
  assert.equal(unsafe.valid, false);
  assert.ok(unsafe.security_violations.some((entry) => /evil\.js/.test(entry)));

  const unsupported = validateUniversalPackage({
    ...complexPackage,
    assets: [{...complexPackage.assets[0], componentIds:[...complexPackage.assets[0].componentIds,"tower-mount"]}],
    components: [...complexPackage.components,{id:"tower-mount",type:"MountComponent",config:{mountId:"crawler",riderAttachmentId:"rider-seat",passengers:1}}],
    capabilities: [
      ...complexPackage.capabilities,
      { id: "crawler-mount", type: "mount", componentId: "tower-mount", config: { riderAttachmentId: "rider-seat" } }
    ]
  }, ["manifest.json", "preview.png", "resources/tower-bolt.png"], []);
  assert.equal(unsupported.valid, false);
  assert.ok(unsupported.unsupported_capabilities.some((entry) => entry.includes("mount")));
});

test("all declared resources persist with immutable hashes and actual format signatures", () => {
  const manifest = validateUniversalPackageManifest(complexPackage, ["manifest.json", "preview.png", "resources/tower-bolt.png"]);
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const files = new Map([
    ["preview.png", png],
    ["resources/tower-bolt.png", png]
  ]);
  const writes = buildUniversalResourceWrites("synthetic-mechanical-tower", manifest.resources, files);
  assert.equal(writes.length, 2);
  assert.ok(writes.every((write) => write.path.startsWith("/assets/universal/")));
  assert.ok(writes.every((write) => /^[a-f0-9]{64}$/.test(write.sha256)));
  assert.equal(validateUniversalResourceBytes({ id: "bad", type: "image", format: "png", path: "bad.png" }, new Uint8Array([1, 2, 3])).valid, false);
});

test("ZIP traversal is rejected before extraction", () => {
  const zip = makeZip([
    ["../../manifest.json", Buffer.from(JSON.stringify(complexPackage))],
    ["preview.png", Buffer.from([137, 80, 78, 71])]
  ]);
  assert.throws(() => extractUniversalPackageZip(zip), /Unsafe ZIP entry path/);
});

test("universal monster and plant runtime hydration stays in existing attack systems", () => {
  const manifest = validateUniversalPackageManifest(complexPackage, ["manifest.json", "preview.png", "resources/tower-bolt.png"]);
  const monster = {
    id: "synthetic-mechanical-tower",
    type: "monster",
    universalPackage: {
      manifest,
      resourcePaths: { "tower-bolt-image": "/assets/universal/images/synthetic-mechanical-tower/tower-bolt.png" }
    },
    monsterBehavior: { version: 2, attacks: [], events: {} }
  };
  const behavior = hydrateUniversalMonsterBehavior(monster, monster.monsterBehavior);
  assert.equal(behavior.attacks.length, 2);
  assert.ok(behavior.attacks.some((attack) => attack.kind === "melee"));
  assert.ok(behavior.attacks.some((attack) => attack.kind === "projectile"));

  const plant = {
    id: "synthetic-structural-plant",
    type: "plant",
    universalPackage: {
      manifest: {
        ...manifest,
        assets: [{ ...manifest.assets[0], id: "synthetic-structural-plant", type: "plant" }]
      },
      resourcePaths: { "tower-bolt-image": "/assets/universal/images/synthetic-structural-plant/tower-bolt.png" }
    }
  };
  const combat = hydrateUniversalPlantCombat(plant, { hp: 150, damage: 30 });
  assert.equal(combat.mode, "projectile");
  assert.equal(combat.projectile.path, "/assets/universal/images/synthetic-structural-plant/tower-bolt.png");
});

test("legacy plant combat hydration safely preserves records without a universal package", () => {
  const existingCombat = { mode: "projectile", damage: 42, hp: 180, projectile: { path: "/assets/legacy-seed.png" } };
  const legacyPlant = { id: "legacy-sunflower", type: "plant" };

  const resolution = resolveUniversalCapabilities(legacyPlant);
  assert.equal(resolution.valid, true);
  assert.deepEqual(resolution.effects, []);

  const combat = hydrateUniversalPlantCombat(legacyPlant, existingCombat);
  assert.deepEqual(combat, existingCombat);
});

test("unimplemented mount vehicle movement attachments are explicitly isolated", () => {
  assert.equal(typeof UNIMPLEMENTED_CAPABILITY_ADAPTERS.mount, "string");
  assert.equal(typeof UNIMPLEMENTED_CAPABILITY_ADAPTERS.vehicle, "string");
  assert.equal(typeof UNIMPLEMENTED_CAPABILITY_ADAPTERS.movement, "string");
  assert.equal(typeof IMPLEMENTED_CAPABILITY_ADAPTERS["melee-attack"], "string");
  assert.equal(typeof IMPLEMENTED_CAPABILITY_ADAPTERS["projectile-attack"], "string");
});

test("FX Studio universal components save through the narrow revision API and atomic import snapshots the registry", () => {
  const authoring = readFileSync(new URL("../app/fx-studio/TypeSpecificAuthoring.jsx", import.meta.url), "utf8");
  const assetApi = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
  const universalRoute = readFileSync(new URL("../app/api/studio/universal-package-import/route.js", import.meta.url), "utf8");
  const authoringProfile = readFileSync(new URL("../game/studio/authoringProfiles.mjs", import.meta.url), "utf8");
  assert.match(authoring, /UniversalComponentEditor/);
  assert.match(authoring, /profileType="universalComponents"/);
  assert.match(authoring, /<UniversalComponentField/);
  assert.match(assetApi, /operation==="set-authoring-profile"/);
  assert.match(authoringProfile, /case "universalComponents"/);
  assert.match(universalRoute, /withFileRollback/);
  assert.match(universalRoute, /registryTarget/);
  assert.match(universalRoute, /validationReport/);
});

test("optional image audio and effect resources are persisted only when present", () => {
  const resources = [
    { id:"preview", path:"preview.png", type:"image", required:true, format:"png" },
    { id:"optional-cover", path:"resources/cover.webp", type:"image", required:false, format:"webp" },
    { id:"optional-sfx", path:"resources/hit.wav", type:"audio", required:false, format:"wav" },
    { id:"optional-effect", path:"resources/hit-effect.json", type:"effect", required:false, format:"json" }
  ];
  const png = new Uint8Array([137,80,78,71,13,10,26,10]);
  const wav = new Uint8Array([82,73,70,70,0,0,0,0,87,65,86,69]);
  const effect = new TextEncoder().encode(JSON.stringify({ layers: [] }));
  const absent = buildUniversalResourceWrites("optional-package", resources, new Map([["preview.png",png]]));
  assert.equal(absent.length, 1);
  const present = buildUniversalResourceWrites("optional-package", resources, new Map([
    ["preview.png",png],
    ["resources/cover.webp",new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80])],
    ["resources/hit.wav",wav],
    ["resources/hit-effect.json",effect]
  ]));
  assert.equal(present.length, 4);
});

test("schema field validation covers required ranges enums nested objects arrays and references", () => {
  const errors = [];
  validateField({ type:"number", required:true, min:24, max:1200 }, 1201, "speed", errors);
  validateField({ type:"enum", required:true, allowed:["straight","arc"] }, "bezier", "trajectory", errors);
  validateField({ type:"object", required:true, properties:{ point:{ type:"attachmentPoint", required:true } } }, { point:{x:1} }, "nested", errors);
  validateField({ type:"array", required:true, minItems:1, items:{type:"string",required:true,pattern:"^[a-z]+$"} }, ["ok","bad space"], "items", errors);
  validateField({ type:"string", required:true, pattern:"^[a-z]+$" }, undefined, "missing", errors);
  assert.ok(errors.some((error) => /<= 1200/.test(error)));
  assert.ok(errors.some((error) => /one of/.test(error)));
  assert.ok(errors.some((error) => /y coordinates/.test(error)));
  assert.ok(errors.some((error) => /pattern/.test(error)));
  assert.ok(errors.some((error) => /required/.test(error)));
});

test("component validator rejects missing fields out of range enums malformed arrays and unknown fields", () => {
  const base = JSON.parse(JSON.stringify(complexPackage));
  const missing = validateUniversalPackage({
    ...base,
    components: base.components.map((component) => component.id === "tower-ranged"
      ? { ...component, config: { ...component.config, cooldownMs: undefined } }
      : component)
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.equal(missing.valid, false);
  assert.ok(missing.correctable_errors.some((error) => /cooldownMs.*required/.test(error)));

  const outOfRange = validateUniversalPackage({
    ...base,
    components: base.components.map((component) => component.id === "tower-ranged"
      ? { ...component, config: { ...component.config, damage: 99999 } }
      : component)
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(outOfRange.correctable_errors.some((error) => /damage.*<=/.test(error)));

  const invalidEnum = validateUniversalPackage({
    ...base,
    components: base.components.map((component) => component.id === "tower-projectile"
      ? { ...component, config: { ...component.config, trajectory:"teleport" } }
      : component)
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(invalidEnum.correctable_errors.some((error) => /trajectory.*one of/.test(error)));

  const unknown = validateUniversalPackage({
    ...base,
    components: base.components.map((component) => component.id === "tower-melee"
      ? { ...component, config: { ...component.config, packageSpecificHack:true } }
      : component)
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(unknown.correctable_errors.some((error) => /unknown config field/.test(error)));

  const valid = validateUniversalPackage(base, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.equal(valid.correctable_errors.length, 0, JSON.stringify(valid));
});

test("Phaser compatibility uses explicit SemVer policy", () => {
  assert.equal(isCompatiblePhaserVersion("3.90.0").compatible, true);
  assert.equal(isCompatiblePhaserVersion("3.90.12").compatible, true);
  assert.equal(isCompatiblePhaserVersion("3.91.0").compatible, true);
  assert.equal(isCompatiblePhaserVersion("4.0.0").compatible, false);
  assert.equal(isCompatiblePhaserVersion("3.89.9").compatible, false);
  assert.equal(isCompatiblePhaserVersion("three").compatible, false);
  assert.equal(isCompatiblePhaserVersion(undefined).compatible, false);
});

test("package contract accepts exact and compatible Phaser SemVer declarations but rejects incompatible or missing declarations", () => {
  for (const version of ["3.90.0","3.90.12","3.91.0"]) {
    assert.doesNotThrow(() => validateUniversalPackageManifest({
      ...complexPackage,
      compatibility:{engine:"phaser",engineVersion:version,minimumSchemaVersion:"1.0"}
    }, ["manifest.json","preview.png","resources/tower-bolt.png"]));
  }
  for (const version of ["4.0.0","3.89.9","invalid",undefined]) {
    assert.throws(() => validateUniversalPackageManifest({
      ...complexPackage,
      compatibility:{engine:"phaser",engineVersion:version,minimumSchemaVersion:"1.0"}
    }, ["manifest.json","preview.png","resources/tower-bolt.png"]));
  }
});

test("late registry write failure restores resources and registry after real resource writes", async () => {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "fvm-late-rollback-"));
  const registryPath = path.join(tempRoot, "registry.json");
  await mkdir(path.dirname(registryPath), { recursive:true });
  await mkdir(path.join(tempRoot, "public/assets"), { recursive:true });

  const existingAsset = {
    id:"synthetic-mechanical-tower",
    type:"monster",
    name:"Existing Mechanical Tower",
    path:"/assets/monsters/existing.png",
    revision:3,
    status:"draft",
    combat:{mode:"melee",hp:150,damage:30},
    universalPackage:{preserve:"existing-settings"},
    fieldMeta:{
      version:1,
      owners:{type:"producer",name:"shared",path:"shared",universalPackage:"shared",combat:"studio"},
      producerBaseline:{
        type:"monster",
        name:"Existing Mechanical Tower",
        path:"/assets/monsters/existing.png",
        universalPackage:{preserve:"existing-settings"}
      }
    }
  };
  const originalRegistryBytes = Buffer.from(JSON.stringify({
    version:1,
    assets:[existingAsset],
    deletedAssetIds:[]
  },null,2)+"\n");
  await writeFile(registryPath, originalRegistryBytes);

  const png = new Uint8Array([137,80,78,71,13,10,26,10]);
  const bolt = new Uint8Array([137,80,78,71,13,10,26,10,1,2,3]);
  const effect = new TextEncoder().encode(JSON.stringify({layers:[{type:"glow"}]}));
  const manifest = {
    ...JSON.parse(JSON.stringify(complexPackage)),
    metadata:{...complexPackage.metadata,packageId:"synthetic-mechanical-tower",name:"Synthetic Mechanical Tower"},
    resources:[
      ...complexPackage.resources,
      {id:"tower-effect",path:"resources/tower-effect.json",type:"effect",required:false,format:"json"}
    ]
  };
  const files = new Map([
    ["manifest.json",new TextEncoder().encode(JSON.stringify(manifest))],
    ["preview.png",png],
    ["resources/tower-bolt.png",bolt],
    ["resources/tower-effect.json",effect]
  ]);
  const writes = buildUniversalResourceWrites(manifest.metadata.packageId, manifest.resources, files);
  const previewWrite = writes.find((write)=>write.resource.id==="tower-preview");
  const boltWrite = writes.find((write)=>write.resource.id==="tower-bolt-image");
  const effectWrite = writes.find((write)=>write.resource.id==="tower-effect");
  assert.ok(previewWrite && boltWrite && effectWrite);

  const previewTarget = path.join(tempRoot, "public/assets", previewWrite.relative);
  const boltTarget = path.join(tempRoot, "public/assets", boltWrite.relative);
  await mkdir(path.dirname(previewTarget), { recursive:true });
  await mkdir(path.dirname(boltTarget), { recursive:true });
  const originalPreviewBytes = Buffer.from("pre-existing-preview");
  const originalBoltBytes = Buffer.from("pre-existing-bolt");
  await writeFile(previewTarget, originalPreviewBytes);
  await writeFile(boltTarget, originalBoltBytes);

  const registry = JSON.parse(originalRegistryBytes.toString("utf8"));
  const failed = await executeUniversalImportWorkflow({
    manifest,
    files,
    unknownFiles:[],
    existingAsset,
    replaceExisting:true,
    existingAssets:[existingAsset],
    registry,
    projectRoot:tempRoot,
    registryPath,
    writeRegistry:async()=>{throw new Error("late registry write failure");},
    writeResource:async(target,bytes)=>atomicWriteFile(target,bytes)
  });

  assert.equal(failed.ok,false);
  assert.equal(failed.rolledBack,true, JSON.stringify(failed));
  assert.equal(failed.error,"late registry write failure");
  assert.deepEqual(await readFile(registryPath), originalRegistryBytes);
  assert.deepEqual(await readFile(previewTarget), originalPreviewBytes);
  assert.deepEqual(await readFile(boltTarget), originalBoltBytes);
  const effectTarget = path.join(tempRoot,"public/assets",effectWrite.relative);
  const effectAfter = await readFile(effectTarget).catch((error)=>error.code==="ENOENT"?null:error);
  assert.equal(effectAfter,null);

  const remainingRegistry = JSON.parse(await readFile(registryPath,"utf8"));
  assert.equal(remainingRegistry.assets.length,1);
  assert.deepEqual(remainingRegistry.assets[0],existingAsset);
  await rm(tempRoot,{recursive:true,force:true});
});

test("universal package preview builds a temporary in-memory registry without writing registry or public assets", async () => {
  const originalCwd = process.cwd();
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "fvm-universal-preview-"));
  await mkdir(path.join(tempRoot, "game/data"), { recursive:true });
  const registryPath = path.join(tempRoot, "game/data/studioAssetRegistry.json");
  const originalRegistry = Buffer.from(JSON.stringify({ version:1, assets:[], deletedAssetIds:[] }, null, 2) + "\n");
  await writeFile(registryPath, originalRegistry);
  process.env.STUDIO_SESSION_SECRET = "universal-preview-secret";
  process.env.NODE_ENV = "test";
  process.chdir(tempRoot);
  try {
    const { POST: previewPOST } = await import("../app/api/studio/universal-package-preview/route.js");
    const session = createStudioSession(process.env.STUDIO_SESSION_SECRET);
    const cookie = "fvm_studio_session=" + session;
    const png = new Uint8Array([137,80,78,71,13,10,26,10]);
    const previewManifest = {
      ...JSON.parse(JSON.stringify(complexPackage)),
      metadata:{...complexPackage.metadata,packageId:"memory-preview-tower",name:"Memory Preview Tower"},
      assets:[{...complexPackage.assets[0],id:"memory-preview-tower",name:"Memory Preview Tower",previewResourceId:"tower-preview"}],
      relationships:complexPackage.relationships.map((relationship)=>({...relationship,parentId:"memory-preview-tower"}))
    };
    const zip = makeZip([
      ["manifest.json",Buffer.from(JSON.stringify(previewManifest))],
      ["preview.png",Buffer.from(png)],
      ["resources/tower-bolt.png",Buffer.from(png)]
    ]);
    const form = new FormData();
    form.set("packageZip",new Blob([zip],{type:"application/zip"}),"preview.zip");
    const response = await previewPOST(new NextRequest("http://localhost/api/studio/universal-package-preview",{method:"POST",headers:{cookie},body:form}));
    const data = await response.json();
    assert.equal(response.status,200,JSON.stringify(data));
    assert.equal(data.success,true);
    assert.equal(data.previewOnly,true);
    assert.equal(data.temporaryRegistry.storage,"memory");
    assert.equal(data.temporaryRegistry.persistent,false);
    assert.equal(data.temporaryRegistry.assets.length,1);
    assert.equal(data.temporaryRegistry.assets[0].id,"m001");
    assert.equal(data.temporaryRegistry.assets[0].externalId,"memory-preview-tower");
    assert.ok(data.temporaryRegistry.assets[0].path.startsWith("memory://"));
    assert.match(data.preview.dataUrl,/^data:image\/png;base64,/);
    assert.ok(data.resources.some((resource)=>resource.id==="tower-bolt-image"&&resource.storage==="memory-metadata"));
    assert.ok(Object.values(data.temporaryRegistry.assets[0].universalPackage.resourcePaths).every((value)=>value.startsWith("memory://")));
    assert.equal(data.validation.valid,true);
    assert.deepEqual(await readFile(registryPath),originalRegistry);
    const publicAssets = await readdir(path.join(tempRoot,"public/assets")).catch((error)=>error.code==="ENOENT"?null:Promise.reject(error));
    assert.equal(publicAssets,null);
  } finally {
    process.chdir(originalCwd);
    delete process.env.STUDIO_SESSION_SECRET;
    delete process.env.NODE_ENV;
    await rm(tempRoot,{recursive:true,force:true});
  }
});

test("real API import, Studio save, disk reload and runtime integration including route rollback", async () => {
  const originalCwd = process.cwd();
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "fvm-api-universal-"));
  await mkdir(path.join(tempRoot, "game/data"), { recursive:true });
  await mkdir(path.join(tempRoot, "public/assets"), { recursive:true });
  const registryPath = path.join(tempRoot, "game/data/studioAssetRegistry.json");
  await writeFile(registryPath, JSON.stringify({version:1,assets:[{
    id:"existing-valid",type:"monster",name:"Existing",revision:1,status:"draft",path:"/assets/monsters/existing.png",combat:{hp:150,mode:"melee"}
  }],deletedAssetIds:[{id:"m001",type:"monster",deletedAt:"2026-12-15T00:00:00.000Z"}]},null,2)+"\n");

  process.env.STUDIO_SESSION_SECRET = "universal-api-integration-secret";
  process.env.NODE_ENV = "test";
  process.chdir(tempRoot);
  try {
    const { POST: importPOST } = await import("../app/api/studio/universal-package-import/route.js");
    const { GET: assetsGET, PATCH: assetsPATCH } = await import("../app/api/studio/assets/route.js");
    const session = createStudioSession(process.env.STUDIO_SESSION_SECRET);
    const cookie = "fvm_studio_session=" + session;
    const png = new Uint8Array([137,80,78,71,13,10,26,10]);
    const importedManifest = {
      ...JSON.parse(JSON.stringify(complexPackage)),
      metadata:{...complexPackage.metadata,packageId:"api-mechanical-tower",name:"API Mechanical Tower"},
      assets:[{...complexPackage.assets[0],id:"api-mechanical-tower",name:"API Mechanical Tower",previewResourceId:"tower-preview"}],
      relationships:[{type:"weapon-attached",parentId:"api-mechanical-tower",childId:"tower-ranged",attachmentId:"crawler-muzzle"}],
      compatibility:{engine:"phaser",engineVersion:"3.90.12",minimumSchemaVersion:"1.0"}
    };
    const zip = makeZip([
      ["manifest.json",Buffer.from(JSON.stringify(importedManifest))],
      ["preview.png",Buffer.from(png)],
      ["resources/tower-bolt.png",Buffer.from(png)]
    ]);
    const form = new FormData();
    form.set("packageZip", new Blob([zip],{type:"application/zip"}), "package.zip");
    form.set("replace","false");
    const importRequest = new NextRequest("http://localhost/api/studio/universal-package-import",{method:"POST",headers:{cookie},body:form});
    const importResponse = await importPOST(importRequest);
    const importData = await importResponse.json();
    assert.equal(importResponse.status,201,JSON.stringify(importData));
    assert.equal(importData.asset.id,"m002");
    const registryWithTombstone = JSON.parse(await readFile(registryPath,"utf8"));
    assert.equal(registryWithTombstone.deletedAssetIds.some((entry)=>entry.id==="m001"),true);
    assert.equal(importData.asset.externalId,"api-mechanical-tower");
    assert.equal(importData.validation.valid,true);
    assert.ok(importData.resourcePaths["tower-preview"]);
    assert.ok(importData.resourcePaths["tower-bolt-image"]);
    const previewDiskPath = path.join(tempRoot,"public/assets",importData.resourcePaths["tower-preview"].replace(/^\/assets\//,""));
    const boltDiskPath = path.join(tempRoot,"public/assets",importData.resourcePaths["tower-bolt-image"].replace(/^\/assets\//,""));
    assert.deepEqual(await readFile(previewDiskPath),Buffer.from(png));
    assert.deepEqual(await readFile(boltDiskPath),Buffer.from(png));

    const loadedRequest = new NextRequest("http://localhost/api/studio/assets",{headers:{cookie}});
    const loadedResponse = await assetsGET(loadedRequest);
    const loadedData = await loadedResponse.json();
    assert.equal(loadedResponse.status,200);
    const loaded = (loadedData.assets || []).find((asset)=>asset.externalId==="api-mechanical-tower");
    assert.ok(loaded);

    const editedComponents = loaded.universalPackage.manifest.components.map((component)=>component.id==="tower-melee"
      ? {...component,config:{...component.config,range:210}}
      : component);
    const patchRequest = new NextRequest("http://localhost/api/studio/assets",{
      method:"PATCH",
      headers:{cookie,"content-type":"application/json"},
      body:JSON.stringify({
        id:importData.asset.id,
        operation:"set-authoring-profile",
        profileType:"universalComponents",
        profile:editedComponents,
        expectedRevision:loaded.revision||1
      })
    });

    const patchResponse = await assetsPATCH(patchRequest);
    const patchData = await patchResponse.json();
    assert.equal(patchResponse.status,200);
    assert.equal(patchData.asset.universalPackage.manifest.components.find((component)=>component.id==="tower-melee").config.range,210);

    const reloadedRequest = new NextRequest("http://localhost/api/studio/assets",{headers:{cookie}});
    const reloadedResponse = await assetsGET(reloadedRequest);
    const reloadedData = await reloadedResponse.json();
    const reloaded = (reloadedData.assets || []).find((asset)=>asset.externalId==="api-mechanical-tower");
    assert.equal(reloaded.universalPackage.manifest.components.find((component)=>component.id==="tower-melee").config.range,210);
    const hydrated = hydrateUniversalMonsterBehavior(reloaded,reloaded.monsterBehavior);
    assert.equal(hydrated.attacks.length,2);
    assert.ok(hydrated.attacks.some((attack)=>attack.kind==="melee"));
    assert.ok(hydrated.attacks.some((attack)=>attack.kind==="projectile"));

    const producerUpdate = {
      ...importedManifest,
      components: importedManifest.components.map((component) => component.id === "tower-melee"
        ? { ...component, config: { ...component.config, range: 240 } }
        : component)
    };
    const conflictZip = makeZip([
      ["manifest.json", Buffer.from(JSON.stringify(producerUpdate))],
      ["preview.png", Buffer.from(png)],
      ["resources/tower-bolt.png", Buffer.from(png)]
    ]);
    const conflictForm = new FormData();
    conflictForm.set("packageZip", new Blob([conflictZip], { type: "application/zip" }), "updated-package.zip");
    conflictForm.set("replace", "true");
    const conflictResponse = await importPOST(new NextRequest("http://localhost/api/studio/universal-package-import", {
      method: "POST", headers: { cookie }, body: conflictForm
    }));
    const conflictData = await conflictResponse.json();
    assert.equal(conflictResponse.status, 409);
    assert.equal(conflictData.code, "STUDIO_WRITE_CONFLICT");
    assert.ok(conflictData.conflicts.some((item) => item.field === "universalPackage.manifest.components"));
    assert.match(conflictData.conflictFingerprint, /^[a-f0-9]{64}$/);

    const registryDiskPath = path.join(tempRoot, "game/data/studioAssetRegistry.json");
    const registryAfterConflict = JSON.parse(await readFile(registryDiskPath, "utf8"));
    const recordAfterConflict = registryAfterConflict.assets.find((asset) => asset.externalId === "api-mechanical-tower");
    recordAfterConflict.combat = { mode: "melee", damage: 99 };
    await writeFile(registryDiskPath, JSON.stringify(registryAfterConflict, null, 2) + "\n");

    const staleForm = new FormData();
    staleForm.set("packageZip", new Blob([conflictZip], { type: "application/zip" }), "updated-package.zip");
    staleForm.set("replace", "true");
    staleForm.set("conflictResolutions", JSON.stringify({ "universalPackage.manifest.components": "producer" }));
    staleForm.set("expectedConflictFingerprint", conflictData.conflictFingerprint);
    const staleResponse = await importPOST(new NextRequest("http://localhost/api/studio/universal-package-import", {
      method: "POST", headers: { cookie }, body: staleForm
    }));
    const staleData = await staleResponse.json();
    assert.equal(staleResponse.status, 409);
    assert.equal(staleData.code, "STUDIO_CONFLICT_STALE");

    const refreshedConflictForm = new FormData();
    refreshedConflictForm.set("packageZip", new Blob([conflictZip], { type: "application/zip" }), "updated-package.zip");
    refreshedConflictForm.set("replace", "true");
    const refreshedConflictResponse = await importPOST(new NextRequest("http://localhost/api/studio/universal-package-import", {
      method: "POST", headers: { cookie }, body: refreshedConflictForm
    }));
    const refreshedConflictData = await refreshedConflictResponse.json();
    assert.equal(refreshedConflictResponse.status, 409);
    assert.equal(refreshedConflictData.code, "STUDIO_WRITE_CONFLICT");

    const resolvedForm = new FormData();
    resolvedForm.set("packageZip", new Blob([conflictZip], { type: "application/zip" }), "updated-package.zip");
    resolvedForm.set("replace", "true");
    resolvedForm.set("conflictResolutions", JSON.stringify({ "universalPackage.manifest.components": "producer" }));
    resolvedForm.set("expectedConflictFingerprint", refreshedConflictData.conflictFingerprint);
    const resolvedResponse = await importPOST(new NextRequest("http://localhost/api/studio/universal-package-import", {
      method: "POST", headers: { cookie }, body: resolvedForm
    }));
    const resolvedData = await resolvedResponse.json();
    assert.equal(resolvedResponse.status, 200, JSON.stringify(resolvedData));
    assert.equal(resolvedData.asset.universalPackage.manifest.components.find((component) => component.id === "tower-melee").config.range, 240);
    assert.equal(resolvedData.asset.combat.damage, 99);
  } finally {
    process.chdir(originalCwd);
    delete process.env.STUDIO_SESSION_SECRET;
    delete process.env.NODE_ENV;
    await rm(tempRoot,{recursive:true,force:true});
  }
});

test("nested rig part schema rejects missing fields invalid types unknown keys dangling parents and cycles", () => {
  const makeRigPackage = (parts) => ({
    ...complexPackage,
    components: complexPackage.components.map((component) => component.type === "RigComponent"
      ? {...component,config:{rigId:"tower-rig",root:{x:0,y:0},parts}}
      : component)
  });
  const missing = validateUniversalPackage(makeRigPackage([{id:"body",type:"sprite-part"}]), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.equal(missing.valid,false);
  const invalidType = validateUniversalPackage(makeRigPackage([{id:"body",type:"unknown-rig-part",parentId:"root",point:{x:0,y:0}}]), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(invalidType.correctable_errors.some((error)=>/one of|type/.test(error)));
  const unknownKey = validateUniversalPackage(makeRigPackage([{id:"body",type:"sprite-part",parentId:"root",point:{x:0,y:0},unexpected:true}]), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(unknownKey.correctable_errors.some((error)=>/unknown nested field|unexpected/.test(error)));
  const dangling = validateUniversalPackage(makeRigPackage([{id:"body",type:"sprite-part",parentId:"missing",point:{x:0,y:0}}]), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(dangling.correctable_errors.some((error)=>/missing parent/.test(error)));
  const cycle = validateUniversalPackage(makeRigPackage([
    {id:"a",type:"sprite-part",parentId:"b",point:{x:0,y:0}},
    {id:"b",type:"wheel",parentId:"a",point:{x:1,y:1}}
  ]), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(cycle.correctable_errors.some((error)=>/circular/.test(error)));
});

test("nested animation state schema rejects malformed states frames timing resources and unknown keys", () => {
  const withAnimation = (states) => ({
    ...complexPackage,
    components:[...complexPackage.components,{id:"tower-animation",type:"AnimationComponent",config:{states,rigId:"tower-rig"}}]
  });
  const missing = validateUniversalPackage(withAnimation({idle:{loop:true}}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(missing.correctable_errors.some((error)=>/frameCount/.test(error)&&/required|missing/.test(error)));
  const badRange = validateUniversalPackage(withAnimation({idle:{frameCount:4,startFrame:3,endFrame:4,loop:true}}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(badRange.correctable_errors.some((error)=>/invalid frame range/.test(error)));
  const missingResource = validateUniversalPackage(withAnimation({idle:{frameCount:4,startFrame:0,endFrame:3,loop:true,resourceId:"missing-animation"}}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(missingResource.correctable_errors.some((error)=>/missing resource missing-animation/.test(error)));
  const unknown = validateUniversalPackage(withAnimation({idle:{frameCount:4,startFrame:0,endFrame:3,loop:true,unknownKey:"bad"}}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(unknown.correctable_errors.some((error)=>/unknown nested field|unknownKey/.test(error)), JSON.stringify(unknown.correctable_errors));
  const valid = validateUniversalPackage(withAnimation({idle:{frameCount:4,startFrame:0,endFrame:3,fps:12,durationMs:500,loop:true,resourceId:"tower-bolt-image",rigId:"tower-rig"}}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.equal(valid.correctable_errors.length,0);
});

test("sprite sheet schema rejects malformed dimensions inconsistent frames and unknown fields", () => {
  const withSheet = (spriteSheet) => ({
    ...complexPackage,
    components:[...complexPackage.components,{id:"tower-animation",type:"AnimationComponent",config:{states:{idle:{frameCount:4,startFrame:0,endFrame:3,loop:true}},rigId:"tower-rig",spriteSheet}}]
  });
  const inconsistent = validateUniversalPackage(withSheet({rows:2,columns:2,frameCount:5}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(inconsistent.correctable_errors.some((error)=>/rows × columns/.test(error)));
  const missing = validateUniversalPackage(withSheet({rows:2,columns:2}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(missing.correctable_errors.some((error)=>/frameCount/.test(error)&&/required|missing/.test(error)));
  const unknown = validateUniversalPackage(withSheet({rows:2,columns:2,frameCount:4,cropAngle:45}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(unknown.correctable_errors.some((error)=>/unknown nested field|cropAngle/.test(error)));
  const valid = validateUniversalPackage(withSheet({rows:2,columns:2,frameCount:4,frameWidth:64,frameHeight:64,loop:true,fps:12}), ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.equal(valid.correctable_errors.length,0);
});

test("cross-component references reject dangling resources rig ids attachments and relationships", () => {
  const danglingResource = validateUniversalPackage({
    ...complexPackage,
    components:complexPackage.components.map((component)=>component.type==="ProjectileComponent"?{...component,config:{...component.config,resourceId:"missing-resource"}}:component)
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(danglingResource.correctable_errors.some((error)=>/missing resource missing-resource/.test(error)));
  const danglingRig = validateUniversalPackage({
    ...complexPackage,
    components:[...complexPackage.components,{id:"tower-animation",type:"AnimationComponent",config:{states:{idle:{frameCount:4,startFrame:0,endFrame:3,loop:true}},rigId:"missing-rig"}}]
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(danglingRig.correctable_errors.some((error)=>/missing rig missing-rig/.test(error)));
  const danglingRelationship = validateUniversalPackage({
    ...complexPackage,
    relationships:[{type:"weapon-attached",parentId:"missing-parent",childId:"tower-ranged",attachmentId:"missing-attachment"}]
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(danglingRelationship.correctable_errors.some((error)=>/missing parent|missing attachment/.test(error)));
  const danglingPreview = validateUniversalPackage({
    ...complexPackage,
    assets:[{...complexPackage.assets[0],previewResourceId:"missing-preview"}]
  }, ["manifest.json","preview.png","resources/tower-bolt.png"], []);
  assert.ok(danglingPreview.correctable_errors.some((error)=>/missing preview resource/.test(error)));
});

test("new universal character imports allocate a Studio identity and preserve the package identity externally", async () => {
  const png = new Uint8Array([137,80,78,71,13,10,26,10]);
  const files = new Map([
    ["manifest.json", new TextEncoder().encode(JSON.stringify(complexPackage))],
    ["preview.png", png],
    ["resources/tower-bolt.png", png]
  ]);
  const result = await executeUniversalImportWorkflow({
    manifest: complexPackage,
    files,
    existingAssets: [{ id: "m004", type: "monster", status: "archived" }],
    additionalIds: [{ id: "m009", type: "monster", status: "published" }],
    registry: { version: 1, assets: [{ id: "m004", type: "monster", status: "archived" }], deletedAssetIds: [{ id: "m006" }] },
    previewOnly: true
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.record.id, "m010");
  assert.equal(result.record.externalId, "synthetic-mechanical-tower");
  assert.equal(result.record.filename, "m010.png");
  assert.equal(result.record.universalPackage.packageId, "synthetic-mechanical-tower");
  assert.ok(Object.values(result.record.universalPackage.resourcePaths).every((value) => value.includes("/m010/")));
});
