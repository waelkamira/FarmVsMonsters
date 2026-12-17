import test from "node:test";
import assert from "node:assert/strict";
import { formatBattleMonsterTotal, formatBattleWaveProgress } from "../game/scenes/BattleHudProgress.mjs";

test("wave progress explicitly identifies the current wave and its own defeated count", () => {
  assert.equal(formatBattleWaveProgress(1, 0, 4), "WAVE 1 · 0/4");
  assert.equal(formatBattleWaveProgress(3, 2, 7), "WAVE 3 · 2/7");
});

test("wave progress is localized for Arabic battle sessions", () => {
  assert.equal(formatBattleWaveProgress(1, 4, 4, "ar"), "الموجة 1 · 4/4");
});

test("total monster counter remains distinct from current-wave progress", () => {
  assert.equal(formatBattleMonsterTotal(0, 20), "👾 TOTAL 0/20");
  assert.equal(formatBattleMonsterTotal(5, 20), "👾 TOTAL 5/20");
});

test("total counter label is localized for Arabic battle sessions", () => {\n  assert.equal(formatBattleMonsterTotal(0, 20, "ar"), "👾 الإجمالي 0/20");\n});\n\ntest("counter formatters clamp invalid and out-of-range values", () => {
  assert.equal(formatBattleWaveProgress(0, 99, 4), "WAVE 1 · 4/4");
  assert.equal(formatBattleMonsterTotal(-2, 20), "👾 TOTAL 0/20");
  assert.equal(formatBattleMonsterTotal(25, 20), "👾 TOTAL 20/20");
});
