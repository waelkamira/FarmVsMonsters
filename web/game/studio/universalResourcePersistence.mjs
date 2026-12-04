import { createHash } from "node:crypto";

export const UNIVERSAL_RESOURCE_FORMATS = Object.freeze({
  image: Object.freeze(["png", "webp", "jpeg", "jpg", "gif"]),
  audio: Object.freeze(["mp3", "wav", "ogg", "m4a"]),
  animation: Object.freeze(["json"]),
  data: Object.freeze(["json"]),
  rig: Object.freeze(["json"]),
  effect: Object.freeze(["json"])
});

export function sha256Bytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function resourceFormat(resource, bytes) {
  const path = String(resource?.path || "").toLowerCase();
  const dot = path.lastIndexOf(".");
  const extension = dot >= 0 ? path.slice(dot + 1) : "";
  if (resource?.format) return String(resource.format).toLowerCase();
  return extension;
}

export function validateUniversalResourceBytes(resource, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return { valid: false, reason: "Resource is empty: " + resource.id };
  const format = resourceFormat(resource, bytes);
  if (!UNIVERSAL_RESOURCE_FORMATS[resource.type]?.includes(format)) return { valid: false, reason: "Unsupported format " + format + " for " + resource.id };
  if (resource.type === "image") {
    const png = bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10;
    const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const gif = bytes.length >= 6 && String.fromCharCode(...bytes.subarray(0, 6)).startsWith("GIF");
    const webp = bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
    const valid = format === "png" ? png : format === "jpg" || format === "jpeg" ? jpeg : format === "gif" ? gif : format === "webp" ? webp : false;
    if (!valid) return { valid: false, reason: "Image signature does not match " + format + ": " + resource.id };
  }
  if (resource.type === "audio") {
    const mp3 = bytes.length >= 3 && (String.fromCharCode(...bytes.subarray(0, 3)) === "ID3" || (bytes[0] === 255 && (bytes[1] & 224) === 224));
    const wav = bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WAVE";
    const ogg = bytes.length >= 4 && String.fromCharCode(...bytes.subarray(0, 4)) === "OggS";
    const m4a = bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp";
    const valid = format === "mp3" ? mp3 : format === "wav" ? wav : format === "ogg" ? ogg : format === "m4a" ? m4a : false;
    if (!valid) return { valid: false, reason: "Audio signature does not match " + format + ": " + resource.id };
  }
  if (["animation", "data", "rig", "effect"].includes(resource.type)) {
    try { JSON.parse(Buffer.from(bytes).toString("utf8")); }
    catch { return { valid: false, reason: "JSON resource is malformed: " + resource.id }; }
  }
  return { valid: true, reason: null, format };
}

export function buildUniversalResourceWrites(packageId, manifestResources, files) {
  const writes = [];
  for (const resource of manifestResources) {
    const bytes = files.get(resource.path);
    if (!bytes) {
      if (resource.required) throw new TypeError("Required resource is missing: " + resource.id);
      continue;
    }
    const check = validateUniversalResourceBytes(resource, bytes);
    if (!check.valid) throw new TypeError(check.reason);
    const format = check.format || resourceFormat(resource, bytes);
    const digest = sha256Bytes(bytes);
    const safeId = String(resource.id).replace(/[^a-z0-9-]/gi, "-").toLowerCase().replace(/-+/g, "-").slice(0, 64) || "resource";
    const folder = resource.type === "audio" ? "universal/audio" :
      resource.type === "effect" ? "universal/effects" :
      resource.type === "rig" ? "universal/rigs" :
      resource.type === "animation" ? "universal/animations" :
      resource.type === "data" ? "universal/data" : "universal/images";
    const relative = `${folder}/${packageId}/${safeId}-${digest}.${format}`;
    writes.push({
      resource,
      bytes,
      relative,
      path: "/assets/" + relative,
      sha256: digest
    });
  }
  return writes;
}
