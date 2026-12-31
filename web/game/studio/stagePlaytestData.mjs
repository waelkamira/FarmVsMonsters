export async function loadStageEncounterData({ search = "", fetchImpl = fetch } = {}) {
  const params = new URLSearchParams(search);
  const stageParam = params.get("stage");
  const [config, assets] = await Promise.all([
    fetchImpl("/api/studio/stage-encounters", { cache: "no-store" }).then((response) => response.ok ? response.json() : null),
    fetchImpl("/assets/studio-plant-catalog.json", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null)
  ]);
  let localPlants = [];
  if (config?.localPlaytest === true) {
    const response = await fetchImpl("/api/studio/assets?catalog=testing", { cache: "no-store" }).catch(() => null);
    if (response?.ok) {
      const localCatalog = await response.json().catch(() => null);
      localPlants = Array.isArray(localCatalog?.plants) ? localCatalog.plants : [];
    }
  }
  return {
    stageEncounter: config?.stages?.[String(stageParam === null ? 1 : Number(stageParam))] || null,
    stageAssetRecords: [...new Map([
      ...(Array.isArray(assets?.plants) ? assets.plants : []),
      ...localPlants
    ].map((asset) => [asset.id, asset])).values()]
  };
}

export function readSavedStageSelection({
  studioPlaytestRequested,
  stageRosterConfigured,
  stageEncounterReady,
  stageParam,
  storage,
  normalize
}) {
  if (studioPlaytestRequested || !stageRosterConfigured || !stageEncounterReady) return null;
  const key = "farmVsMonsters.selectedPlants.stage." + (stageParam === null ? 1 : Number(stageParam));
  const saved = storage.getItem(key);
  return saved ? normalize(JSON.parse(saved)) : null;
}
