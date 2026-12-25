import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("battle seed cards expose a persistent selected frame and check badge", () => {
  assert.match(battle, /selectionFrame = this\.add\.rectangle\(0, 0, 88, 112/);
  assert.match(battle, /selectionBadge = this\.add\.circle\(35, -45, 12/);
  assert.match(battle, /selectionCheck = this\.add\.text\(35, -45, "✓"/);
  assert.match(battle, /refreshPlantCardSelection\(\)/);
  assert.match(battle, /plantCard\.getData\("selectionFrame"\)\?\.setVisible\(selected\)/);
  assert.match(battle, /plantCard\.getData\("selectionCheck"\)\?\.setVisible\(selected\)/);
});

test("selected plant previews a tinted ghost and green/red cell validity", () => {
  assert.match(battle, /plantPlacementGhost = this\.add\.sprite/);
  assert.match(battle, /setTint\(canPlant \? 0xbaff9a : 0xff8e82\)/);
  assert.match(battle, /const fill = hasSelection \? \(canPlant \? 0x78ed63 : 0xe45b4f\)/);
  assert.match(battle, /this\.plantPlacementGhost\?\.setVisible\(false\)/);
});

test("successful planting clears selection and its preview", () => {
  assert.match(battle, /this\.selectedPlant = null;\s*this\.refreshPlantCardSelection\(\);\s*this\.playPlantingArrivalEffect/);
});
