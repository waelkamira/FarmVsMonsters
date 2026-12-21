export function formatBattleWaveProgress(wave, defeated, waveSize, locale = "en") {
  const safeWave = Math.max(1, Math.floor(Number(wave) || 1));
  const safeSize = Math.max(0, Math.floor(Number(waveSize) || 0));
  const safeDefeated = Math.min(safeSize, Math.max(0, Math.floor(Number(defeated) || 0)));
  return locale === "ar"
    ? "الموجة " + safeWave + " · المهزومون " + safeDefeated + " من " + safeSize
    : "WAVE " + safeWave + " · DEFEATED " + safeDefeated + "/" + safeSize;
}

export function formatBattleMonsterTotal(defeated, total, locale = "en") {
  const safeTotal = Math.max(0, Math.floor(Number(total) || 0));
  const safeDefeated = Math.min(safeTotal, Math.max(0, Math.floor(Number(defeated) || 0)));
  return locale === "ar"
    ? "الوحوش المهزومة " + safeDefeated + " من " + safeTotal
    : "MONSTERS DEFEATED " + safeDefeated + "/" + safeTotal;
}
