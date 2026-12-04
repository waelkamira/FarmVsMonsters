const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const finite = (value, label, min, max) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new TypeError("Invalid PVZ rig " + label + ".");
  return number;
};

function normalizeAnimation(rig, name, offsetX, offsetY, partIds) {
  const clip = rig.animations?.[name];
  if (!isRecord(clip)) return null;
  const durationMs = finite(clip.durationMs, name + " duration", 100, 30000);
  if (!Array.isArray(clip.tracks) || clip.tracks.length > 32) throw new TypeError("Invalid PVZ rig " + name + " tracks.");
  const turnsByPart = new Map();
  for (const track of clip.tracks) {
    if (!isRecord(track) || !partIds.has(track.target) || track.property !== "turnsPerCycle" ||
        track.curve?.fn !== "const") {
      throw new TypeError("Unsupported PVZ rig animation track.");
    }
    const value = finite(track.curve.value, name + " turnsPerCycle", -8, 8);
    turnsByPart.set(track.target, value);
  }
  return {
    stateId: name,
    loop: clip.loop === true,
    freq: 1000 / durationMs,
    durationMs,
    root: { pivot: [rig.root.pivot.x + offsetX, rig.root.pivot.y + offsetY] },
    pad: finite(rig.pad ?? 8, "pad", 0, 64),
    parts: rig.parts.map(part => ({
      id: part.id,
      type: "wheel",
      parent: part.parent || "root",
      c: [part.center.x + offsetX, part.center.y + offsetY],
      rx: finite(part.geometry.radiusX, "wheel radiusX", 1, 200),
      ry: finite(part.geometry.radiusY, "wheel radiusY", 1, 200),
      tilt: finite(part.geometry.tilt ?? 0, "wheel tilt", -180, 180),
      turns: turnsByPart.get(part.id) ?? 0
    }))
  };
}

/**
 * Validates the declarative PVZ cutout rig and converts its source-image
 * coordinates into the 512px preview canvas used by the Studio asset.
 * No uploaded JavaScript is evaluated or imported.
 */
export function normalizePvzRigPackage({ definition, rig, effects }) {
  if (rig == null) return { pvzRigProfile: null, pvzEffectsProfile: null };
  if (!isRecord(rig) || rig.version !== 1 || rig.rigType !== "cutout-procedural" ||
      !isRecord(rig.source) || !isRecord(rig.root) || !isRecord(rig.root.pivot) ||
      !Array.isArray(rig.parts) || rig.parts.length < 1 || rig.parts.length > 16) {
    throw new TypeError("Unsupported PVZ cutout rig format.");
  }
  const source = definition?.sourceImage;
  if (!isRecord(source) || rig.source.width !== source.width || rig.source.height !== source.height ||
      rig.source.coordinateSpace !== "original-image-pixels") {
    throw new TypeError("PVZ rig source dimensions do not match plant-def.json.");
  }
  const canvasWidth = finite(source.canvasWidth, "canvas width", 1, 2048);
  const canvasHeight = finite(source.canvasHeight, "canvas height", 1, 2048);
  const offsetX = finite(source.offsetX ?? 0, "source offsetX", 0, canvasWidth);
  const offsetY = finite(source.offsetY ?? 0, "source offsetY", 0, canvasHeight);
  if (offsetX + source.width > canvasWidth || offsetY + source.height > canvasHeight) {
    throw new TypeError("PVZ source image exceeds its preview canvas.");
  }
  finite(rig.root.pivot.x, "root pivot x", 0, source.width);
  finite(rig.root.pivot.y, "root pivot y", 0, source.height);
  const partIds = new Set();
  for (const part of rig.parts) {
    if (!isRecord(part) || typeof part.id !== "string" || !/^[a-z0-9-]{1,48}$/.test(part.id) ||
        partIds.has(part.id) || part.type !== "wheel" || (part.parent && part.parent !== "root") ||
        !isRecord(part.center) || !isRecord(part.geometry)) {
      throw new TypeError("Unsupported or duplicate PVZ rig part.");
    }
    partIds.add(part.id);
    finite(part.center.x, "part center x", 0, source.width);
    finite(part.center.y, "part center y", 0, source.height);
    finite(part.geometry.radiusX, "wheel radiusX", 1, 200);
    finite(part.geometry.radiusY, "wheel radiusY", 1, 200);
  }
  const idle = normalizeAnimation(rig, "idle", offsetX, offsetY, partIds);
  const attack = normalizeAnimation(rig, "attack", offsetX, offsetY, partIds);
  if (!idle) throw new TypeError("PVZ rig requires an idle animation.");
  const effectData = effects == null ? { version: 1, effects: {} } : effects;
  if (!isRecord(effectData) || effectData.version !== 1 || !isRecord(effectData.effects) ||
      Object.keys(effectData.effects).length > 16) {
    throw new TypeError("Invalid declarative pvz-effects.json.");
  }
  return {
    pvzRigProfile: {
      version: 1,
      rigType: "phaser-cutout-wheel",
      sourceCanvas: { width: canvasWidth, height: canvasHeight },
      sourceRect: { x: offsetX, y: offsetY, width: source.width, height: source.height },
      anchors: Object.fromEntries(Object.entries(rig.anchors || {}).map(([id, point]) => {
        if (!/^[a-z0-9-]{1,48}$/.test(id) || !isRecord(point)) throw new TypeError("Invalid PVZ rig anchor.");
        return [id, {
          x: finite(point.x, "anchor x", 0, source.width) + offsetX,
          y: finite(point.y, "anchor y", 0, source.height) + offsetY
        }];
      })),
      animations: { idle, ...(attack ? { attack } : {}) }
    },
    pvzEffectsProfile: { version: 1, effects: effectData.effects }
  };
}
