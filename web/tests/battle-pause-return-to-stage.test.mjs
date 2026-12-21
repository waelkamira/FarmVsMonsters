import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pauseScene = readFileSync(new URL("../game/scenes/PauseScene.js", import.meta.url), "utf8");
const localeProvider = readFileSync(new URL("../app/LocaleProvider.jsx", import.meta.url), "utf8");

test("pause menu exposes a return-to-stage action alongside resume and main menu", () => {
  assert.match(pauseScene, /addMenuButton\(375, "BACK TO STAGE"/);
  assert.match(pauseScene, /returnToStage\(\)/);
  assert.match(localeProvider, /"BACK TO STAGE": "العودة إلى المرحلة"/);
});

test("return-to-stage navigation preserves the active stage and Studio playtest context", () => {
  assert.match(pauseScene, /battle\?\.stageNumber/);
  assert.match(pauseScene, /destination\.searchParams\.set\("stage", String\(stageNumber\)\)/);
  assert.match(pauseScene, /destination\.searchParams\.set\("studioPlaytest", "1"\)/);
  assert.match(pauseScene, /window\.location\.assign\(destination\.toString\(\)\)/);
});
