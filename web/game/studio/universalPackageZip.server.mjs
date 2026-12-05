import { readSafeZipEntries } from "./safeZipReader.server.mjs";

export function extractUniversalPackageFiles(files) {
  if (!(files instanceof Map)) throw new TypeError("Universal package files must be a Map.");
  if (files.size > 64 || (files.entryCount ?? files.size) > 64) throw new TypeError("Universal package contains too many entries.");
  if (!files.has("manifest.json")) throw new TypeError("Universal package requires manifest.json.");
  let manifest;
  try { manifest = JSON.parse(Buffer.from(files.get("manifest.json")).toString("utf8")); }
  catch { throw new TypeError("manifest.json is not valid UTF-8 JSON."); }
  const unknownFiles = [];
  const declaredResourcePaths = new Set(
    Array.isArray(manifest.resources)
      ? manifest.resources.map((resource) => typeof resource?.path === "string" ? resource.path.replace(/\\/g, "/") : null).filter(Boolean)
      : []
  );
  for (const name of files.keys()) {
    if (name === "manifest.json") continue;
    if (declaredResourcePaths.has(name)) continue;
    const lower = name.toLowerCase();
    if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs") || lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".jsx") ||
        lower.endsWith(".sh") || lower.endsWith(".py") || lower.endsWith(".exe") || lower.endsWith(".dll") || lower.endsWith(".ps1") ||
        /(?:^|\/)(?:scripts?|bin)\//.test(lower)) {
      unknownFiles.push(name);
      continue;
    }
    const knownPrefix = /^(?:assets\/|resources\/|components\/|data\/|animations\/|rigs\/|effects\/|audio\/)/.test(lower);
    if (!knownPrefix && name !== "preview.png") unknownFiles.push(name);
  }
  unknownFiles.sort();
  return { manifest, files, fileNames: [...files.keys()].sort(), unknownFiles };
}

export function extractUniversalPackageZip(input) {
  const files = readSafeZipEntries(input, { maxEntries: 64, rootMode: "single" });
  return extractUniversalPackageFiles(files);
}
