import { access } from "node:fs/promises";
import path from "node:path";
import { buildAssetDependencyReport } from "./assetDependencies.mjs";
import { enumerateRecordFiles } from "./assetRecordFiles.mjs";
import { safeAssetPath } from "./assetReadiness.mjs";

/**
 * A version may be restored only while every file it owns still exists and
 * every declared asset dependency still resolves. This deliberately does not
 * recreate files or revive deleted/tombstoned identities.
 */
export async function validateStudioAssetRevisionAvailability({
  asset,
  assets = [],
  versionNumber,
  publicRoot = path.resolve(process.cwd(), "public"),
  checkFile = access
} = {}) {
  const target = (Array.isArray(asset?.versions) ? asset.versions : [])
    .find((version) => version?.versionNumber === Number(versionNumber));
  if (!target) return { versionExists: false, unavailableFiles: [], unresolvedDependencies: [] };

  const revision = { ...asset, ...target, versions: [] };
  const registry = [
    ...(Array.isArray(assets) ? assets : []).filter((item) => item?.id !== asset?.id),
    revision
  ];
  const dependencyReport = buildAssetDependencyReport(registry, asset.id);
  const unresolvedDependencies = dependencyReport?.unresolved || [];
  const unavailableFiles = [];
  const assetsRoot = path.resolve(publicRoot, "assets") + path.sep;

  const ownedPaths = [...new Set(enumerateRecordFiles({ ...target, versions: [] })
    .filter((entry) => entry.ownedByRecord)
    .map((entry) => entry.path))];

  for (const assetPath of ownedPaths) {
    if (!safeAssetPath(assetPath)) {
      unavailableFiles.push(assetPath);
      continue;
    }
    let decoded;
    try {
      decoded = decodeURIComponent(assetPath);
    } catch {
      unavailableFiles.push(assetPath);
      continue;
    }
    const absolute = path.resolve(publicRoot, decoded.slice(1));
    if (!absolute.startsWith(assetsRoot)) {
      unavailableFiles.push(assetPath);
      continue;
    }
    try {
      await checkFile(absolute);
    } catch {
      unavailableFiles.push(assetPath);
    }
  }

  return {
    versionExists: true,
    unavailableFiles: [...new Set(unavailableFiles)],
    unresolvedDependencies
  };
}
