import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("normal monsters resume advancing when their locked plant target dies", () => {
  const start = source.indexOf("const effectiveProfile = isCharmed");
  const end = source.indexOf("const canAttack =", start);
  assert.ok(start >= 0 && end > start, "unified monster runtime profile must exist");
  const profile = source.slice(start, end);

  assert.match(profile, /movement:\s*\{[\s\S]*?onNoTarget:\s*["']advance["']/);
  assert.match(profile, /resumeAfterTargetLost:\s*true/);
  assert.match(profile, /movement:\s*\{\s*\.\.\.rangeProfile\.movement,\s*onNoTarget:\s*["']hold["']/);
});

test("same-cell targeting ignores destroyed plants so zero-distance dead blockers cannot stall movement", () => {
  const start = source.indexOf("const sameCellTarget = laneOnly");
  const end = source.indexOf("const target =", start);
  assert.ok(start >= 0 && end > start, "same-cell target selection must exist");
  const selection = source.slice(start, end);
  assert.match(selection, /candidate\.alive\s*&&\s*candidate\.row\s*===\s*monster\.row/);
  assert.match(selection, /candidate\.view\?\.active/);
});

test("monster breach handling remains active after the lane becomes empty", () => {
  assert.match(
    source,
    /if\s*\(!isCharmed\s*&&\s*!target\s*&&\s*!monster\.testArenaSuppressAttacks\s*&&\s*monster\.localX\s*<=\s*HOME_LOCAL_X\s*\+\s*34\)\s*\{\s*this\.endGame\(false\);/
  );
});
