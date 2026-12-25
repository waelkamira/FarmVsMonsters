import { sortStudioAssetsByLibraryOrder } from "./studioAssetOrdering.mjs";

const asObject = (value) => value && typeof value === "object" && !Array.isArray(value);
const timestamp = (value) => {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : 0;
};
const tombstoneId = (entry) => typeof entry === "string" ? entry : entry?.id;
const tombstoneTime = (entry) => typeof entry === "string" ? Number.POSITIVE_INFINITY : (timestamp(entry?.deletedAt) || Number.POSITIVE_INFINITY);

/**
 * Production receives the exact stage records authored on studio/assets.
 * Production-only stage keys are retained, while a shared key is owned by Studio.
 */
export function mergeStudioReleaseStageConfig({ production, studio }) {
  if (!asObject(production) || !asObject(production.stages) ||
      !asObject(studio) || !asObject(studio.stages)) {
    throw new TypeError("Invalid production or Studio stage encounter config.");
  }
  return {
    ...production,
    ...studio,
    version: 1,
    stages: { ...production.stages, ...studio.stages }
  };
}

/**
 * Merge registry records without dropping production-only records that were
 * created after the Studio branch split. Studio owns matching IDs; explicit
 * tombstones from either side remove records unless a newer re-import exists.
 */
export function mergeStudioReleaseRegistry({ production, studio }) {
  for (const [label, value] of [["production", production], ["Studio", studio]]) {
    if (!asObject(value) || !Array.isArray(value.assets) ||
        (value.deletedAssetIds != null && !Array.isArray(value.deletedAssetIds))) {
      throw new TypeError("Invalid " + label + " Studio asset registry.");
    }
  }

  const assets = new Map();
  for (const asset of studio.assets) {
    if (!asset || typeof asset.id !== "string" || !asset.id) {
      throw new TypeError("Studio registry contains an asset without a stable ID.");
    }
    assets.set(asset.id, asset);
  }
  for (const asset of production.assets) {
    if (asset && typeof asset.id === "string" && asset.id && !assets.has(asset.id)) assets.set(asset.id, asset);
  }

  const tombstones = new Map();
  for (const entry of [...(production.deletedAssetIds || []), ...(studio.deletedAssetIds || [])]) {
    const id = tombstoneId(entry);
    if (typeof id !== "string" || !id) continue;
    const previous = tombstones.get(id);
    if (!previous || tombstoneTime(entry) >= tombstoneTime(previous)) tombstones.set(id, entry);
  }

  for (const [id, tombstone] of tombstones) {
    const asset = assets.get(id);
    if (!asset) continue;
    const assetTime = Math.max(timestamp(asset.updatedAt), timestamp(asset.createdAt));
    if (tombstoneTime(tombstone) >= assetTime) assets.delete(id);
    else tombstones.delete(id);
  }

  return {
    ...production,
    ...studio,
    version: 1,
    assets: sortStudioAssetsByLibraryOrder([...assets.values()]),
    deletedAssetIds: [...tombstones.values()]
  };
}
