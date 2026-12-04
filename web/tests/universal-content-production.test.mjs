import test from "node:test";
import assert from "node:assert/strict";
import { validateUniversalPackageManifest } from "../game/studio/universalPackageContract.mjs";
import { getUniversalAuthoringSchema } from "../game/studio/universalComponentRegistry.mjs";
import { resolveUniversalCapabilities } from "../game/studio/capabilityRuntime.mjs";
import { validateUniversalStagePackage } from "../game/studio/universalStagePackage.mjs";
import { extractUniversalPackageZip } from "../game/studio/universalPackageZip.server.mjs";

const complexPackage = {
  packageFormat: "fvm-universal-package",
  packageVersion: 1,
  schemaVersion: "1.0",
  metadata: { packageId: "synthetic-mounted-tower", name: "Synthetic Mounted Tower", description: "Previously unseen test package" },
  assets: [{
    id: "synthetic-mounted-tower",
    type: "monster",
    name: "Synthetic Mounted Tower",
    previewResourceId: "tower-preview",
    componentIds: ["tower-rig", "tower-mount", "tower-melee", "tower-ranged"]
  }],
  components: [
    { id: "tower-rig", type: "RigComponent", config: { rigId: "tower-rig", root: { x: 0, y: 0 }, parts: ["tower-body"] } },
    { id: "tower-mount", type: "MountComponent", config: { mountId: "crawler", riderAttachmentId: "rider-seat", passengers: 1 } },
    { id: "tower-melee", type: "MeleeComponent", config: { range: 180, damage: 35, cooldownMs: 1800 } },
    { id: "tower-ranged", type: "RangedAttackComponent", config: { projectileId: "tower-bolt", weaponAttachmentId: "crawler-muzzle", cooldownMs: 2200, damage: 24 } }
  ],
  capabilities: [
    { id: "tower-melee-primary", type: "melee-attack", componentId: "tower-melee", config: { range: 180, cooldownMs: 1800, damageMultiplier: 1, attachmentId: "rider-hand" } },
    { id: "crawler-ranged-primary", type: "projectile-attack", componentId: "tower-ranged", config: { projectileAssetId: "tower-bolt", speed: 520, range: 700, cooldownMs: 2200, damageMultiplier: 0.8, attachmentId: "crawler-muzzle" } },
    { id: "crawler-mount", type: "mount", componentId: "tower-mount", config: { riderAttachmentId: "rider-seat", passengers: 1 } },
    { id: "crawler-vehicle", type: "vehicle", config: { weaponAttachmentIds: ["crawler-muzzle"], movementId: "crawler-movement" } },
    { id: "crawler-movement", type: "movement", config: { mode: "ground", speed: 55 } }
  ],
  relationships: [
    { type: "mounts", parentId: "synthetic-mounted-tower", childId: "crawler", attachmentId: "rider-seat" },
    { type: "weapon-attached", parentId: "crawler", childId: "crawler-cannon", attachmentId: "crawler-muzzle" }
  ],
  resources: [
    { id: "tower-preview", path: "preview.png", type: "image", required: true, format: "png" },
    { id: "tower-bolt-image", path: "resources/tower-bolt.png", type: "image", required: false, format: "png" }
  ],
  dependencies: [],
  compatibility: { engine: "phaser", engineVersion: "3.90.0", minimumSchemaVersion: "1.0" },
  preview: { approximate: true }
};

test("universal package contract validates a complex mounted enemy and schema-driven authoring", () => {
  const packageRecord = validateUniversalPackageManifest(complexPackage, ["manifest.json", "preview.png", "resources/tower-bolt.png"]);
  assert.equal(packageRecord.assets[0].id, "synthetic-mounted-tower");
  assert.equal(packageRecord.components.length, 4);
  const asset = { universalPackage: { manifest: packageRecord } };
  const schemas = getUniversalAuthoringSchema(asset);
  assert.equal(schemas.find((entry) => entry.type === "RigComponent").title, "Rig Component");
  assert.equal(schemas.find((entry) => entry.type === "MountComponent").fields.passengers, "number");
});

test("generic capability runtime resolves melee projectile mount vehicle and movement without asset-name logic", () => {
  const packageRecord = validateUniversalPackageManifest(complexPackage, ["manifest.json", "preview.png", "resources/tower-bolt.png"]);
  const resolution = resolveUniversalCapabilities({ universalPackage: { manifest: packageRecord } });
  assert.equal(resolution.valid, true);
  assert.deepEqual(resolution.attacks.map((attack) => attack.kind), ["melee", "projectile"]);
  assert.equal(resolution.mount.mountId, "crawler-mount");
  assert.equal(resolution.vehicle.vehicleId, "crawler-vehicle");
  assert.equal(resolution.movement[0].mode, "ground");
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
