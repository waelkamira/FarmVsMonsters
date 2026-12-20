import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("battle scene reports a loaded stage background even when the fallback texture is absent", () => {
  assert.match(source, /this\.setMessage\(this\.farmBackground\s*\?/);
  assert.doesNotMatch(source, /this\.setMessage\(this\.textures\.exists\(["']farm-battlefield["']\)/);
});
