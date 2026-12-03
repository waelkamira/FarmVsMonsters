import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const scene = fs.readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("successful plant placement triggers the shared magical arrival effect", () => {
  const plantSelected = scene.slice(
    scene.indexOf("  plantSelected(col, row, type, returnPosition = null) {"),
    scene.indexOf("  playPlantingArrivalEffect(", scene.indexOf("  plantSelected(col, row, type, returnPosition = null) {"))
  );
  assert.ok(plantSelected.includes("this.plants.push(plant);"));
  assert.ok(plantSelected.includes("this.playPlantingArrivalEffect(x, y, row, plant.view);"));
});

test("planting arrival effect is a temporary visual-only flourish", () => {
  const start = scene.indexOf("  playPlantingArrivalEffect(");
  const end = scene.indexOf("  addGroundContactShadow(", start);
  const effect = scene.slice(start, end);
  assert.ok(effect.includes("this.add.ellipse("), "ground glow and expanding rings");
  assert.ok(effect.includes("this.add.rectangle("), "descending light beam");
  assert.ok(effect.includes("this.add.star("), "sparkle accents");
  assert.ok(effect.includes("this.time.delayedCall(900"), "all effect objects are cleaned up");
  assert.ok(!effect.includes("plant.hp") && !effect.includes("this.energy"), "visual effect does not change gameplay state");
});
