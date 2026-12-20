import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("battle scene reports a loaded stage background even when the fallback texture is absent", () => {
  assert.match(source, /this\.setMessage\(this\.farmBackground\s*\?/);
  assert.doesNotMatch(source, /this\.setMessage\(this\.textures\.exists\(["']farm-battlefield["']\)/);
});

test("battle scene prefers the stage artwork and keeps the fallback available", () => {
  assert.match(
    source,
    /const backgroundKey = this\.textures\.exists\(["']stage-background["']\) \? ["']stage-background["'] : ["']farm-battlefield["'];/
  );
  assert.match(source, /this\.farmBackground = this\.add\.image\(560, 340, backgroundKey\)/);
});

test("environment artwork stays behind the gameplay grid and entities", () => {
  const createIndex = source.indexOf("this.createFarmBackground();");
  const gridIndex = source.indexOf("this.drawPlantingGrid();", createIndex);
  const backgroundMethodIndex = source.indexOf("createFarmBackground() {");
  const backgroundMethodEnd = source.indexOf("\n  }", backgroundMethodIndex);
  const backgroundMethod = source.slice(backgroundMethodIndex, backgroundMethodEnd);

  assert.ok(createIndex >= 0 && gridIndex > createIndex, "the planting grid must be drawn after the background");
  assert.match(backgroundMethod, /\.setDepth\(-5\)/);
  assert.match(source, /drawField\(\)\s*\{[\s\S]*?\.setDepth\(-10\)/);
});
