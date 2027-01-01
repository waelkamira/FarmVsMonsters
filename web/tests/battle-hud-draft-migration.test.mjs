import assert from "node:assert/strict";
import test from "node:test";
import { mergeBattleHudDraftLayouts } from "../game/studio/battleHudDraftMerge.mjs";

const layout = (x = 10, y = 20) => ({
  version: 1,
  stage: 1,
  background: "",
  elements: [{ id: "energy", x, y, width: 100, height: 40, visible: true }]
});

test("legacy draft without baseLayouts recovers its base from the captured head commit", () => {
  const base = layout();
  const local = layout(25, 20);
  const remote = layout(10, 35);
  const result = mergeBattleHudDraftLayouts({
    localLayouts: { "1": local },
    baseLayouts: {},
    historicalLayouts: { "1": base },
    remoteLayouts: { "1": remote }
  });

  assert.deepEqual(result.conflicts, []);
  assert.equal(result.layouts["1"].elements[0].x, 25);
  assert.equal(result.layouts["1"].elements[0].y, 35);
  assert.deepEqual(result.mergedStages, [1]);
});

test("partially migrated drafts use captured per-stage bases and recover only missing ones", () => {
  const firstBase = layout();
  const secondBase = { ...layout(), stage: 2 };
  const firstLocal = { ...layout(22, 20), stage: 1 };
  const secondLocal = { ...layout(10, 28), stage: 2 };
  const secondRemote = { ...secondBase, elements: [{ ...secondBase.elements[0], width: 130 }] };

  const result = mergeBattleHudDraftLayouts({
    localLayouts: { "1": firstLocal, "2": secondLocal },
    baseLayouts: { "1": firstBase },
    historicalLayouts: { "1": layout(4, 5), "2": secondBase },
    remoteLayouts: { "1": firstBase, "2": secondRemote }
  });

  assert.deepEqual(result.conflicts, []);
  assert.equal(result.layouts["1"].elements[0].x, 22);
  assert.equal(result.layouts["2"].elements[0].y, 28);
  assert.equal(result.layouts["2"].elements[0].width, 130);
});

test("legacy draft migration still rejects true overlapping edits with exact field paths", () => {
  const base = layout();
  const result = mergeBattleHudDraftLayouts({
    localLayouts: { "1": layout(25, 20) },
    baseLayouts: {},
    historicalLayouts: { "1": base },
    remoteLayouts: { "1": layout(35, 20) }
  });

  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].stage, 1);
  assert.deepEqual(result.conflicts[0].fields, ["elements[id=energy].x"]);
});

test("draft migration refuses to guess when both saved and historical bases are unavailable", () => {
  const result = mergeBattleHudDraftLayouts({
    localLayouts: { "1": layout(25, 20) },
    baseLayouts: {},
    historicalLayouts: null,
    remoteLayouts: { "1": layout() }
  });

  assert.deepEqual(result.conflicts, [{ stage: 1, fields: ["base snapshot unavailable"] }]);
  assert.deepEqual(result.layouts, {});
});
