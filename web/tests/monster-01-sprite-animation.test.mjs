import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const battle = read("../game/scenes/BattleScene.js");
const catalog = JSON.parse(read("../public/assets/studio-monster-catalog.json"));
const registry = JSON.parse(read("../game/data/studioAssetRegistry.json"));

test("Monster 01 is removed and Studio owns all monster animation assets", () => {
  assert.deepEqual(catalog.monsters, []);
  assert.equal(registry.assets.some((asset) => asset.type === "monster" && asset.id === "01"), false);
  assert.doesNotMatch(battle, /this\.load\.image\("monster-01"/);
  assert.match(battle, /createStudioAnimationProfile/);
  assert.match(battle, /queueStudioCharacterTexture\(entry, monsterTextureKey\)/);
  assert.match(battle, /this\.load\.image\(textureKey, sourcePath\)/);
  assert.match(battle, /this\.load\.atlas\(textureKey, sourcePath, metadataPath\)/);
});

test("generic monster rendering uses the uploaded Studio facing configuration", () => {
  assert.match(battle, /studioMonster\.flipX \? -1 : 1/);
  assert.match(battle, /monster01Sprite\.setFlipX\(Boolean\(studioMonster\.flipX\)\)/);
  assert.doesNotMatch(battle, /monster01Sprite\.setFlipX\(!studioMonster\.flipX\)/);
});
