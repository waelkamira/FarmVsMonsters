export function resolveWaveProgress({ wave, totalWaves, defeated, waveSize } = {}) {
  const safeTotal = Math.max(1, Math.floor(Number(totalWaves) || 1));
  const safeWave = Math.min(safeTotal, Math.max(1, Math.floor(Number(wave) || 1)));
  const safeSize = Math.max(0, Math.floor(Number(waveSize) || 0));
  const safeDefeated = Math.min(safeSize, Math.max(0, Math.floor(Number(defeated) || 0)));
  const withinWave = safeSize > 0 ? safeDefeated / safeSize : 0;
  return {
    wave: safeWave,
    totalWaves: safeTotal,
    defeated: safeDefeated,
    waveSize: safeSize,
    progress: Math.min(1, Math.max(0, ((safeWave - 1) + withinWave) / safeTotal))
  };
}
