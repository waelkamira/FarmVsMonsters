import test from "node:test";
import assert from "node:assert/strict";
import { resolveWaveProgress } from "../game/scenes/WaveProgressBar.mjs";

test("wave progress starts at the beginning of the configured wave", () => {
  assert.equal(resolveWaveProgress({ wave: 1, totalWaves: 5, defeated: 0, waveSize: 4 }).progress, 0);
});

test("wave progress advances within the current wave and across wave boundaries", () => {
  assert.equal(resolveWaveProgress({ wave: 3, totalWaves: 5, defeated: 2, waveSize: 4 }).progress, 0.5);
  assert.equal(resolveWaveProgress({ wave: 4, totalWaves: 5, defeated: 0, waveSize: 4 }).progress, 0.6);
});

test("wave progress reaches one only when the final configured wave is cleared", () => {
  assert.equal(resolveWaveProgress({ wave: 5, totalWaves: 5, defeated: 4, waveSize: 4 }).progress, 1);
});

test("wave progress safely clamps invalid counts and empty waves", () => {
  assert.deepEqual(
    resolveWaveProgress({ wave: 99, totalWaves: 5, defeated: 9, waveSize: 0 }),
    { wave: 5, totalWaves: 5, defeated: 0, waveSize: 0, progress: 0.8 }
  );
});
