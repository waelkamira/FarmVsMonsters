import capabilityRegistry from "./capabilities.json" with { type: "json" };

const objectShape = (fields) => ({ fields });
const arrayShape = (item) => ({ item });
const dynamicShape = (value) => ({ dynamic: value });
const scalar = true;

const point = objectShape({ x: scalar, y: scalar });
const sourceImage = objectShape({
  file: scalar, width: scalar, height: scalar, canvasWidth: scalar, canvasHeight: scalar,
  fit: scalar, offsetX: scalar, offsetY: scalar
});
const curve = objectShape({
  fn: scalar, value: scalar, a: scalar, f: scalar, p: scalar, o: scalar, easing: scalar,
  points: arrayShape(objectShape({ t: scalar, v: scalar }))
});
curve.fields.terms = arrayShape(curve);
const rig = objectShape({
  version: scalar,
  rigType: scalar,
  source: objectShape({ width: scalar, height: scalar, coordinateSpace: scalar, facing: scalar }),
  pad: scalar,
  root: objectShape({ pivot: point }),
  anchors: dynamicShape(point),
  parts: arrayShape(objectShape({
    id: scalar, type: scalar, parent: scalar, center: point, pivot: point, cutFromBody: scalar,
    mask: objectShape({ polygon: arrayShape(arrayShape(scalar)) }),
    axis: objectShape({ start: point, end: point }),
    geometry: objectShape({
      radiusX: scalar, radiusY: scalar, tilt: scalar, rotationDirection: scalar,
      knots: arrayShape(scalar), profile: arrayShape(arrayShape(scalar)), window: arrayShape(arrayShape(scalar))
    })
  })),
  animations: dynamicShape(objectShape({
    loop: scalar, durationMs: scalar,
    tracks: arrayShape(objectShape({ target: scalar, property: scalar, curve }))
  }))
});
const effects = objectShape({
  version: scalar,
  effects: dynamicShape(objectShape({
    trigger: scalar, effectId: scalar, intensity: scalar, durationMs: scalar,
    offsetX: scalar, offsetY: scalar, scale: scalar, color: scalar
  }))
});
const manifest = objectShape({
  packageVersion: scalar, schemaVersion: scalar, engine: scalar, engineVersion: scalar,
  assetType: scalar, assetId: scalar,
  files: objectShape({ preview: scalar, definition: scalar, effects: scalar, rig: scalar, projectile: scalar }),
  sprites: arrayShape(objectShape({
    id: scalar, key: scalar, url: scalar, type: scalar, width: scalar, height: scalar,
    frameWidth: scalar, frameHeight: scalar, frameCount: scalar
  }))
});
const animationMap = dynamicShape(scalar);
const spriteSheets = arrayShape(objectShape({
  id: scalar, name: scalar, file: scalar, rows: scalar, columns: scalar,
  frameWidth: scalar, frameHeight: scalar, frameCount: scalar
}));
const plantDefinition = objectShape({
  schemaVersion: scalar, assetType: scalar, externalId: scalar, id: scalar, name: scalar,
  sourceImage, rig: scalar, effects: scalar, spriteSheets,
  locomotion: objectShape({ stridePx: scalar, strideSpace: scalar }),
  animations: animationMap,
  rows: scalar, columns: scalar, frameCount: scalar,
  combat: objectShape({
    mode: scalar, behavior: scalar, projectileAssetId: scalar,
    projectile: objectShape({ id: scalar, path: scalar, filename: scalar, managed: scalar, frameCount: scalar, rows: scalar, columns: scalar }),
    statusEffectId: scalar, energyCost: scalar, hp: scalar, cooldownMs: scalar, damage: scalar, range: scalar,
    projectileSpeed: scalar, projectileHeight: scalar, projectileEffectColor: scalar, projectileRotation: scalar,
    projectileRotationMode: scalar, projectileRotationOffset: scalar, projectileRotationSmoothing: scalar,
    projectileRotationKeyframes: arrayShape(objectShape({ progress: scalar, angle: scalar })),
    projectileTrajectoryType: scalar,
    projectilePathPoints: arrayShape(objectShape({ progress: scalar, t: scalar, x: scalar, y: scalar, id: scalar })),
    projectileCurveX: scalar,
    projectileCurveY: scalar, projectileLaunchOffsetX: scalar, projectileLaunchOffsetY: scalar,
    projectileTargetOffsetX: scalar, projectileTargetOffsetY: scalar, projectileCollisionRadius: scalar,
    projectileSizePercent: scalar, energyAmount: scalar, energyIntervalMs: scalar, sizePercent: scalar
  }),
  animationProfile: objectShape(dynamicShape(objectShape({
    startFrame: scalar, endFrame: scalar, fps: scalar, loop: scalar, frameDurationsMs: arrayShape(scalar)
  })))
});
const monsterDefinition = objectShape({
  schemaVersion: scalar, assetType: scalar, externalId: scalar, name: scalar, sourceImage,
  rig: scalar, effects: scalar, spriteSheets, locomotion: objectShape({ stridePx: scalar, strideSpace: scalar }),
  animations: animationMap
});

function fail(path, file) {
  const error = new TypeError("Unknown field at " + path + ".");
  error.code = "UNKNOWN_FIELD";
  error.path = path;
  error.file = file;
  throw error;
}

function failCapability(path, file, capability) {
  const message = capability.startsWith("curve function: ") || capability.startsWith("keyframe easing: ")
    ? "Unsupported " + capability + " at " + path + "."
    : "Unsupported capability " + capability + " at " + path + ".";
  const error = new TypeError(message);
  error.code = "UNKNOWN_CAPABILITY";
  error.path = path;
  error.file = file;
  error.capability = capability;
  throw error;
}

export function assertDeclaredCapability(domain, key, path, file) {
  const found = capabilityRegistry.capabilities.some((capability) =>
    capability.domain === domain && capability.key === key
  );
  if (!found) {
    const label = domain === "cutout.curve" ? "curve function: " + key
      : domain === "cutout.easing" ? "keyframe easing: " + key
        : domain + ":" + key;
    failCapability(path, file, label);
  }
}

function assertShape(value, schema, path, file) {
  if (schema === scalar || value == null) return;
  if (schema.item) {
    if (Array.isArray(value)) value.forEach((item, index) => assertShape(item, schema.item, path + "[" + index + "]", file));
    return;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  if (schema.dynamic) {
    for (const [key, nested] of Object.entries(value)) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(key)) fail(path + "." + key, file);
      assertShape(nested, schema.dynamic, path + "." + key, file);
    }
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    if (!Object.hasOwn(schema.fields, key)) fail(path + "." + key, file);
    assertShape(nested, schema.fields[key], path + "." + key, file);
  }
}

function assertPackageParts(packageFiles, definitionSchema) {
  assertShape(packageFiles.manifest, manifest, "manifest", "manifest.json");
  assertShape(packageFiles.definition, definitionSchema, definitionSchema === plantDefinition ? "plant-def" : "monster-def",
    definitionSchema === plantDefinition ? "plant-def.json" : "monster-def.json");
  if (packageFiles.rig != null) assertShape(packageFiles.rig, rig, "rig", "pvz-rig.json");
  if (packageFiles.effects != null) {
    assertShape(packageFiles.effects, effects, "effects", "pvz-effects.json");
    for (const id of Object.keys(packageFiles.effects.effects || {})) {
      assertDeclaredCapability("effect.definition", id, "effects.effects." + id, "pvz-effects.json");
    }
  }
}

export function assertPlantPackageFields(packageFiles) {
  assertPackageParts(packageFiles, plantDefinition);
}

export function assertCutoutPackageFields(packageFiles) {
  assertPackageParts(packageFiles, monsterDefinition);
}
