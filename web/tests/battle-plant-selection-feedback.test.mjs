import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("battle seed cards respond to hover without showing a green pressed or selected frame", () => {
  assert.doesNotMatch(battle, /selectionFrame/);
  assert.match(battle, /panel\.on\("pointerover", \(\) => \{[\s\S]*?icon\.setScale\(baseIconScaleX \* 1\.08, baseIconScaleY \* 1\.08\)/);
  assert.match(battle, /panel\.on\("pointerout", \(\) => \{[\s\S]*?icon\.setScale\(baseIconScaleX, baseIconScaleY\)/);
  assert.match(battle, /cost\.setColor\("#d9ffbd"\)/);
  assert.match(battle, /cost\.setColor\("#ffffff"\)/);
  assert.match(battle, /selectionBadge = this\.add\.circle\(35, -45, 12/);
  assert.match(battle, /selectionCheck = this\.add\.text\(35, -45, "✓"/);
  assert.match(battle, /plantCard\.getData\("selectionBadge"\)\?\.setVisible\(selected\)/);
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
