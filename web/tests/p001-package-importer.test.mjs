import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { validatePlantPackage } from "../game/studio/plantPackageImporter.mjs";
import { validatePlantPackagePng } from "../game/studio/plantPackageZip.server.mjs";

function pngCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(pngCrc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}
function makeTransparentPng(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

const previewBytes = new Uint8Array(32);
const manifest = {
  packageVersion: 1, schemaVersion: 1, assetType: "plant", assetId: "P001",
  files: { preview: "preview.png", definition: "plant-def.json", rig: "pvz-rig.json", effects: "pvz-effects.json" }
};
const definition = {
  schemaVersion: 1, assetType: "plant", externalId: "P001", name: "Lightning Tree",
  sourceImage: { file: "preview.png", width: 292, height: 370, canvasWidth: 512, canvasHeight: 512, fit: "native-centered", offsetX: 110, offsetY: 71 },
  rig: "pvz-rig.json", effects: "pvz-effects.json",
  animations: { idle: "rig", attack: "needs-review", hit: "needs-review", death: "needs-review" }
};
const rig = {
  version: 1, rigType: "cutout-procedural",
  source: { width: 292, height: 370, coordinateSpace: "original-image-pixels", facing: "right" },
  pad: 8, root: { pivot: { x: 146, y: 363 } },
  anchors: { origin: { x: 146, y: 363 }, weapon: { x: 151.5, y: 128.7 }, impact: { x: 290, y: 128.7 } },
  parts: [{ id: "orb", type: "wheel", parent: "root", center: { x: 151.5, y: 128.7 }, geometry: { radiusX: 42, radiusY: 42, tilt: 0, rotationDirection: 1 } }],
  animations: {
    idle: { loop: true, durationMs: 4000, tracks: [{ target: "orb", property: "turnsPerCycle", curve: { fn: "const", value: 1 } }] },
    attack: { loop: false, durationMs: 900, tracks: [{ target: "orb", property: "turnsPerCycle", curve: { fn: "const", value: 3 } }] }
  }
};
const effects = { version: 1, effects: {} };
const projectile = {
  id: "p001-orb-projectile", path: "/assets/projectiles/plants/p001-orb-projectile-deadbeef.png",
  filename: "p001-orb-projectile.png", managed: false, frameCount: 8, rows: 2, columns: 4
};
const existing = {
  id: "p001", type: "plant", name: "الشجرة الصاعقة",
  combat: { mode: "melee", hp: 150, damage: 30, energyCost: 60, cooldownMs: 1800, range: 500, sizePercent: 200 }
};

test("projectile PNG validation decodes the complete image and rejects header-only files", () => {
  const valid = makeTransparentPng(448, 224);
  assert.doesNotThrow(() => validatePlantPackagePng(valid, "projectile.png", 448, 224));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(448, 0); header.writeUInt32BE(224, 4);
  header[8] = 8; header[9] = 6;
  const truncated = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header)]);
  assert.throws(() => validatePlantPackagePng(truncated, "projectile.png", 448, 224), /قابلة للفك/);
});

test("P001 package accepts uppercase external ID and keeps canonical lowercase identity", () => {
  const result = validatePlantPackage({ manifest, definition, previewBytes, rig, effects, projectileBytes: previewBytes }, [existing], projectile);
  assert.equal(result.id, "p001");
  assert.equal(result.combat.mode, "projectile");
  assert.equal(result.combat.projectile.id, "p001-orb-projectile");
  assert.equal(result.combat.projectile.frameCount, 8);
  assert.equal(result.combat.projectile.rows, 2);
  assert.equal(result.combat.projectile.columns, 4);
  assert.equal(result.combat.statusEffectId, "electric");
  assert.equal(result.combat.projectileEffectColor, "#9fe3ff");
  assert.equal(result.combat.damage, 30);
  assert.equal(result.combat.hp, 150);
  assert.equal(result.combat.sizePercent, 200);
});

test("P001 rig coordinates are converted from source-image to preview-canvas space", () => {
  const result = validatePlantPackage({ manifest, definition, previewBytes, rig, effects }, [existing], projectile);
  assert.deepEqual(result.pvzRigProfile.sourceImage, { width: 292, height: 370, canvasWidth: 512, canvasHeight: 512, offsetX: 110, offsetY: 71, fit: "native-centered" });
  assert.deepEqual(result.pvzRigProfile.animations.idle.root.pivot, [146, 363]);
  assert.deepEqual(result.pvzRigProfile.animations.idle.parts[0].c, [151.5, 128.7]);
  assert.equal(result.pvzRigProfile.animations.idle.parts[0].turns, 1);
  assert.equal(result.pvzRigProfile.animations.attack.parts[0].turns, 3);
  assert.deepEqual(result.pvzEffectsProfile, { version: 1, effects: {} });
});

test("P001 package rejects a rig whose source dimensions do not match plant-def", () => {
  assert.throws(() => validatePlantPackage({
    manifest, definition, previewBytes, rig: { ...rig, source: { ...rig.source, width: 300 } }, effects
  }, [existing], projectile), /source dimensions/);
});

test("existing projectile is retained when a replacement package omits a projectile", () => {
  const existingProjectile = {
    ...existing,
    combat: {
      ...existing.combat,
      mode: "projectile",
      projectile: { ...projectile, id: "legacy-orb", path: "/assets/projectiles/plants/legacy-orb.png", frameCount: 4, rows: 2, columns: 2 }
    }
  };
  const result = validatePlantPackage({ manifest, definition, previewBytes, rig, effects }, [existingProjectile]);
  assert.equal(result.combat.mode, "projectile");
  assert.equal(result.combat.projectile.id, "legacy-orb");
  assert.equal(result.combat.projectile.frameCount, 4);
  assert.equal(result.combat.projectile.rows * result.combat.projectile.columns, 4);
});

test("PVZ rig requires the fixed 512x512 preview canvas", () => {
  const invalidDefinition = { ...definition, sourceImage: { ...definition.sourceImage, canvasWidth: 1024, offsetX: 700 } };
  assert.throws(() => validatePlantPackage({ manifest, definition: invalidDefinition, previewBytes, rig, effects }, [existing], projectile), /canvas width/);
});

test("PVZ attack clip must be explicitly non-looping", () => {
  const loopingRig = { ...rig, animations: { ...rig.animations, attack: { ...rig.animations.attack, loop: true } } };
  assert.throws(() => validatePlantPackage({ manifest, definition, previewBytes, rig: loopingRig, effects }, [existing], projectile), /loop=false/);
});

test("P001 package rejects unsupported executable rig tracks", () => {
  const unsafe = { ...rig, animations: { ...rig.animations, idle: { ...rig.animations.idle, tracks: [{ target: "orb", property: "turnsPerCycle", curve: { fn: "eval", value: "x" } }] } } };
  assert.throws(() => validatePlantPackage({ manifest, definition, previewBytes, rig: unsafe, effects }, [existing], projectile), /Unsupported curve function/);
});

test("plant package rejects unknown nested fields with source-file and full-path context", () => {
  assert.throws(
    () => validatePlantPackage({
      manifest: { ...manifest, unexpected: true }, definition, previewBytes, rig, effects
    }, [existing], projectile),
    (error) => error.code === "UNKNOWN_FIELD" &&
      error.file === "manifest.json" &&
      error.path === "manifest.unexpected"
  );
  assert.throws(
    () => validatePlantPackage({
      manifest, definition: { ...definition, sourceImage: { ...definition.sourceImage, unexpected: true } },
      previewBytes, rig, effects
    }, [existing], projectile),
    (error) => error.code === "UNKNOWN_FIELD" &&
      error.file === "plant-def.json" &&
      error.path === "plant-def.sourceImage.unexpected"
  );
});
