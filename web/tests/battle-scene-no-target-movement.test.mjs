import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { advanceUnifiedCombat, createUnifiedCombatState } from "../game/rules/unifiedCombatEngine.mjs";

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
    /if\s*\(!isCharmed\s*&&\s*!target\s*&&\s*!monster\.testArenaSuppressAttacks\s*&&\s*monster\.localX\s*<=\s*this\.homeLocalX\s*\+\s*this\.cellWidth\s*\*\s*0\.5\)\s*\{\s*this\.endGame\(false\);/
  );
});


test("unified combat engine resumes forward movement after a locked target is lost", () => {
  const profile = {
    id: "movement-regression-monster",
    kind: "monster",
    targeting: {},
    collision: { widthPct: 80, offsetXPct: 0 },
    movement: {
      canMove: true,
      stopWhenAttacking: true,
      onNoTarget: "advance",
      onOutOfRange: "advance",
      onAllOnCooldown: "advance",
      resumeAfterTargetLost: true
    },
    clips: {
      fps: 12,
      states: {
        idle_or_walk: { startFrame: 1, endFrame: 2 },
        hurt: { startFrame: 3, endFrame: 4 },
        death: { startFrame: 5, endFrame: 6 }
      }
    },
    attacks: []
  };
  const state = createUnifiedCombatState();
  state.holdAfterTargetLoss = true;

  const result = advanceUnifiedCombat(state, {
    profile,
    deltaMs: 1,
    target: null,
    distance: Infinity
  });

  assert.equal(result.phase, "idle");
  assert.equal(result.movement, "advance");
  assert.equal(state.holdAfterTargetLoss, false);
});


test("normal monsters can cross the final grid edge and reach the farmhouse breach boundary", () => {
  assert.match(
    source,
    /Math\.max\(this\.homeLocalX\s*-\s*this\.cellWidth\s*\*\s*0\.7,\s*monster\.localX\s*-\s*moveLocal\)/
  );
  assert.doesNotMatch(
    source,
    /Math\.max\(-GRID_WIDTH\s*\/\s*2,\s*monster\.localX\s*-\s*moveLocal\)/
  );
  assert.match(source, /monster\.localX\s*<=\s*HOME_LOCAL_X\s*\+\s*34/);
});
