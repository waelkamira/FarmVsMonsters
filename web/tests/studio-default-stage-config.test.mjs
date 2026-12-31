import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../app/api/studio/stage-encounters/route.js", import.meta.url), "utf8");

test("missing stage configuration fails closed instead of restoring legacy plant and monster rosters", () => {
  assert.match(route, /const DEFAULT_CONFIG=\{"version":1,"schemaVersion":"1\.0","stages":\{"1":\{"monsters":\[\],"plants":\[\],"background":"\/assets\/backgrounds\/farm-battlefield-clean\.svg","published":false,"monstersConfigured":true,"plantsConfigured":true\}\}\};/);
  assert.doesNotMatch(route, /"radish"|"electric-mushroom"/);
  assert.doesNotMatch(route, /"key":"monster-01-w[1-5]"/);
});
