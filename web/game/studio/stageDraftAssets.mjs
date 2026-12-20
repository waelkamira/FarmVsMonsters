import { canonicalPlantId } from "./plantIdentity.mjs";

/**
 * Resolve every enabled asset referenced by a stage that still needs local
 * testing preparation. Aliases map to the same plant, and duplicate monster
 * groups never trigger duplicate lifecycle requests.
 */
export function getStageDraftAssetsToPrepare(stageSettings, assets) {
  const staged = [
    ...(stageSettings?.farmerId ? [{ entry: { id: stageSettings.farmerId }, type: "farmer" }] : []),
    ...(Array.isArray(stageSettings?.plants) ? stageSettings.plants : [])
      .filter(entry => entry?.enabled !== false && entry?.visible !== false)
      .map(entry => ({ entry, type: "plant" })),
    ...(Array.isArray(stageSettings?.monsters) ? stageSettings.monsters : [])
      .filter(entry => entry?.enabled !== false)
      .map(entry => ({ entry, type: "monster" })),
  ];
  const pending = new Map();

  for (const { entry, type } of staged) {
    const asset = (Array.isArray(assets) ? assets : []).find(item =>
      item?.type === type && (
        item.id === entry.id ||
        (type === "plant" && canonicalPlantId(item.id) === canonicalPlantId(entry.id))
      )
    );
    if (asset?.status === "draft") pending.set(type + ":" + asset.id, asset);
  }

  return [...pending.values()];
}
