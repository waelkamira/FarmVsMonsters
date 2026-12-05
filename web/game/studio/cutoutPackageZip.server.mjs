import { readSafeZipEntries } from "./safeZipReader.server.mjs";

const REQUIRED = new Set(["manifest.json", "preview.png", "monster-def.json", "pvz-rig.json", "pvz-effects.json"]);

export function extractCutoutPackageFiles(output) {
  if (!(output instanceof Map)) throw new TypeError("Cutout package files must be a Map.");
  if (output.size > 32 || (output.entryCount ?? output.size) > 32) throw new TypeError("Cutout package contains too many entries.");
  if (output.size !== REQUIRED.size || [...REQUIRED].some((name) => !output.has(name))) {
    throw new TypeError("Package is missing one or more required files.");
  }
  const png = output.get("preview.png");
  if (png.length < 26 || png.toString("hex", 0, 8) !== "89504e470d0a1a0a" || png.readUInt32BE(16) !== 512 || png.readUInt32BE(20) !== 512 || ![4, 6].includes(png[25])) {
    throw new TypeError("preview.png must be a valid 512×512 PNG.");
  }
  const parse = (name) => {
    try { return JSON.parse(output.get(name).toString("utf8")); }
    catch { throw new TypeError(name + " is not valid UTF-8 JSON."); }
  };
  return {
    manifest: parse("manifest.json"),
    definition: parse("monster-def.json"),
    rig: parse("pvz-rig.json"),
    effects: parse("pvz-effects.json"),
    previewBytes: new Uint8Array(png)
  };
}

export function extractCutoutPackageZip(input) {
  const output = readSafeZipEntries(input, { maxEntries: 32, rootMode: "single", allowedFiles: REQUIRED });
  return extractCutoutPackageFiles(output);
}
