const LIBRARY_ORDER = Object.freeze(["plants", "monsters", "farmers", "projectiles"]);
const LIBRARY_BY_TYPE = Object.freeze({
  plant: "plants",
  monster: "monsters",
  farmer: "farmers",
  projectile: "projectiles",
  plantProjectile: "projectiles",
  monsterProjectile: "projectiles"
});

export function getStudioAssetLibraryKey(type) {
  return LIBRARY_BY_TYPE[type] || null;
}

/**
 * Adds stable, independent numeric order values to the four Studio libraries.
 * Existing valid values are preserved; legacy records receive values in their
 * current registry order. Archived records remain part of the sequence.
 */
export function ensureStudioLibrarySortOrders(assets) {
  const source = Array.isArray(assets) ? assets : [];
  const reserved = new Map();
  const maximum = new Map();

  for (const asset of source) {
    const key = getStudioAssetLibraryKey(asset?.type);
    const order = Number(asset?.sortOrder);
    if (!key || !Number.isSafeInteger(order) || order < 1) continue;
    if (!reserved.has(key)) reserved.set(key, new Set());
    if (reserved.get(key).has(order)) continue;
    reserved.get(key).add(order);
    maximum.set(key, Math.max(maximum.get(key) || 0, order));
  }

  const seen = new Map();
  return source.map((asset) => {
    const key = getStudioAssetLibraryKey(asset?.type);
    if (!key) return asset;
    if (!seen.has(key)) seen.set(key, new Set());
    const seenOrders = seen.get(key);
    const order = Number(asset?.sortOrder);
    if (Number.isSafeInteger(order) && order > 0 && !seenOrders.has(order)) {
      seenOrders.add(order);
      return asset.sortOrder === order ? asset : { ...asset, sortOrder: order };
    }

    let next = (maximum.get(key) || 0) + 1;
    const reservedOrders = reserved.get(key) || new Set();
    while (reservedOrders.has(next) || seenOrders.has(next)) next += 1;
    seenOrders.add(next);
    reservedOrders.add(next);
    reserved.set(key, reservedOrders);
    maximum.set(key, next);
    return { ...asset, sortOrder: next };
  });
}

export function nextStudioAssetSortOrder(type, assets) {
  const key = getStudioAssetLibraryKey(type);
  if (!key) return null;
  const ordered = ensureStudioLibrarySortOrders(assets);
  let maximum = 0;
  for (const asset of ordered) {
    if (getStudioAssetLibraryKey(asset?.type) !== key) continue;
    const order = Number(asset.sortOrder);
    if (Number.isSafeInteger(order) && order > maximum) maximum = order;
  }
  return maximum + 1;
}

export function sortStudioAssetsByLibraryOrder(assets) {
  const ordered = ensureStudioLibrarySortOrders(assets);
  const rank = new Map(LIBRARY_ORDER.map((key, index) => [key, index]));
  const originalIndex = new Map(ordered.map((asset, index) => [asset, index]));
  return [...ordered].sort((left, right) => {
    const leftKey = getStudioAssetLibraryKey(left?.type);
    const rightKey = getStudioAssetLibraryKey(right?.type);
    const leftRank = leftKey == null ? LIBRARY_ORDER.length : rank.get(leftKey);
    const rightRank = rightKey == null ? LIBRARY_ORDER.length : rank.get(rightKey);
    if (leftRank !== rightRank) return leftRank - rightRank;
    if (leftKey && rightKey && leftKey === rightKey) {
      const difference = Number(left.sortOrder) - Number(right.sortOrder);
      if (difference) return difference;
    }
    return originalIndex.get(left) - originalIndex.get(right);
  });
}
