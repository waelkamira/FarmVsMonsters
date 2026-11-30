import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STAGE_ONE_PLANTS } from "../game/data/stageOnePlants.mjs";

const page = readFileSync(new URL("../app/plants/page.js", import.meta.url), "utf8");

test("no built-in plant identities are exposed to players", () => {
  assert.deepEqual(STAGE_ONE_PLANTS, []);
  assert.match(page, /studio-plant-catalog\.json/);
  assert.match(page, /No plants are published yet/);
  assert.doesNotMatch(page, /STAGE_ONE_PLANTS|plannedAssetPath|pea-shooter|electric-mushroom/);
});

test("player encyclopedia explains that Studio is the only content source", () => {
  assert.match(page, /Only plants published from Studio appear/);
  assert.match(page, /Studio's published catalog is the sole source of plant identities and assets/);
});
