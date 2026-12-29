import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const battle = read("../game/scenes/BattleScene.js");
const catalog = JSON.parse(read("../public/assets/studio-monster-catalog.json"));
const registry = JSON.parse(read("../game/data/studioAssetRegistry.json"));

test("Monster 01 is restored as a testing Studio asset; player catalog stays unpublished", () => {
  assert.deepEqual(catalog.monsters, []);
  const monster01 = registry.assets.find((asset) => asset.type === "monster" && asset.id === "01");
  assert.ok(monster01);
  assert.equal(monster01.status, "testing");
  assert.equal(monster01.monsterProfile.baseArchetype, "standard");
  assert.doesNotMatch(battle, /this\.load\.image\("monster-01"/);
  assert.match(battle, /createStudioAnimationProfile/);
  assert.match(battle, /queueStudioCharacterTexture\(entry, monsterTextureKey\)/);
  assert.match(battle, /this\.load\.image\(textureKey, sourcePath\)/);
});

test("generic monster rendering uses the uploaded Studio facing configuration", () => {
  assert.match(battle, /studioMonster\.flipX \? -1 : 1/);
  assert.match(battle, /monster01Sprite\.setFlipX\(Boolean\(studioMonster\.flipX\)\)/);
  assert.doesNotMatch(battle, /monster01Sprite\.setFlipX\(!studioMonster\.flipX\)/);
});
