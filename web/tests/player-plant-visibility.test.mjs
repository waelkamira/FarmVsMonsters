import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(resolve(here, "../app/plants/page.js"), "utf8");

test("player-facing plant encyclopedia loads only published battle-ready Studio assets", () => {
  assert.match(page, /fetch\("\/assets\/studio-plant-catalog\.json"/);
  assert.match(page, /data\?\.plants/);
  assert.match(page, /asset\.type !== "plant"/);
  assert.match(page, /!combat\?\.mode/);
  assert.match(page, /plants\.map\(\(plant, index\) =>/);
  assert.doesNotMatch(page, /STAGE_ONE_PLANTS|radish|electric-mushroom|PLANT_PACKETS/);
});

test("player encyclopedia describes Studio as the only source of published plant data", () => {
  assert.match(page, /published, battle-ready plants from Studio/i);
  assert.match(page, /PUBLISHED STUDIO PLANTS/);
  assert.doesNotMatch(page, /IN DEVELOPMENT|VISIBLE · IN DEVELOPMENT|قيد التطوير تظهر|جميع النباتات ظاهرة الآن/);
});
