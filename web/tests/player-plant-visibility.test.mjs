import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(resolve(here, "../app/plants/page.js"), "utf8");

test("player-facing plant encyclopedia is driven only by the published Studio catalog", () => {
  assert.match(page, /fetch\("\/assets\/studio-plant-catalog\.json"/);
  assert.match(page, /setPlants\(Array\.isArray\(data\.plants\) \? data\.plants : \[\]\)/);
  assert.match(page, /plants\.map\(\(plant, index\) =>/);
  assert.doesNotMatch(page, /STAGE_ONE_PLANTS|implemented === true|plannedAssetPath/);
});

test("player encyclopedia tells players that Studio owns the published plant list", () => {
  assert.match(page, /published through Studio/);
  assert.match(page, /كتالوج النباتات المنشور في Studio/);
  assert.doesNotMatch(page, /IN DEVELOPMENT|VISIBLE · IN DEVELOPMENT|قيد التطوير تظهر|جميع النباتات ظاهرة الآن/);
});
