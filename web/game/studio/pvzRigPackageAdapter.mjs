import { createCutoutRigDefinition } from "./cutoutPackageImporter.mjs";

const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const finite = (value, label, min, max) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new TypeError("Invalid PVZ rig " + label + ".");
  return number;
};

/**
 * Validates the supplied PVZ rig through the same safe declarative rig
 * validator used by monster packages. The original source-image coordinate
 * system is retained because the runtime crops preview.png before rendering.
 * Uploaded JavaScript is never evaluated or imported.
 */
export function normalizePvzRigPackage({ definition, rig, effects }) {
  if (rig == null) return { pvzRigProfile: null, pvzEffectsProfile: null };
  if (!isRecord(rig) || rig.version !== 1 || rig.rigType !== "cutout-procedural" ||
      !isRecord(rig.source) || !isRecord(rig.root) || !isRecord(rig.root.pivot) ||
      !Array.isArray(rig.parts) || rig.parts.length > 64) {
    throw new TypeError("Unsupported PVZ cutout rig format.");
  }
  const source = definition?.sourceImage;
  if (!isRecord(source) || rig.source.width !== source.width || rig.source.height !== source.height ||
      rig.source.coordinateSpace !== "original-image-pixels") {
    throw new TypeError("PVZ rig source dimensions do not match plant-def.json.");
  }
  const canvasWidth = finite(source.canvasWidth, "canvas width", 512, 512);
  const canvasHeight = finite(source.canvasHeight, "canvas height", 512, 512);
  const offsetX = finite(source.offsetX ?? 0, "source offsetX", 0, canvasWidth);
  const offsetY = finite(source.offsetY ?? 0, "source offsetY", 0, canvasHeight);
  if (offsetX + source.width > canvasWidth || offsetY + source.height > canvasHeight) {
    throw new TypeError("PVZ source image exceeds its preview canvas.");
  }
  const anchors = isRecord(rig.anchors) ? rig.anchors : {};
  if (Object.keys(anchors).length > 32) throw new TypeError("Invalid PVZ rig anchors.");
  for (const [id, point] of Object.entries(anchors)) {
    if (!/^[a-z0-9-]{1,48}$/.test(id) || !isRecord(point)) throw new TypeError("Invalid PVZ rig anchor.");
    finite(point.x, "anchor x", 0, source.width);
    finite(point.y, "anchor y", 0, source.height);
  }
  const idle = createCutoutRigDefinition(rig, "idle", { locomotion: { stridePx: 0 } });
  if (rig.animations?.attack && rig.animations.attack.loop !== false) {
    throw new TypeError("PVZ attack animation must be a one-shot clip with loop=false.");
  }
  const attack = rig.animations?.attack
    ? createCutoutRigDefinition(rig, "attack", { locomotion: { stridePx: 0 } })
    : null;
  const effectData = effects == null ? { version: 1, effects: {} } : effects;
  if (!isRecord(effectData) || effectData.version !== 1 || !isRecord(effectData.effects) ||
      Object.keys(effectData.effects).length > 16) {
    throw new TypeError("Invalid declarative pvz-effects.json.");
  }
  return {
    pvzRigProfile: {
      version: 1,
      rigType: "cutout-procedural",
      sourceImage: {
        width: source.width, height: source.height,
        canvasWidth, canvasHeight, offsetX, offsetY,
        fit: String(source.fit || "native-centered")
      },
      rig,
      anchors,
      animations: { idle, ...(attack ? { attack } : {}) }
    },
    pvzEffectsProfile: { version: 1, effects: effectData.effects }
  };
}
