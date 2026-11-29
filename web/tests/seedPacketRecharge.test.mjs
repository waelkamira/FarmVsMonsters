import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canonicalPlantId } from "../game/studio/plantIdentity.mjs";

const registry = JSON.parse(readFileSync(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
const plants = registry.assets.filter(asset => asset.type === "plant" && asset.status !== "archived" && asset.tombstoned !== true);
const byId = new Map(plants.map(plant => [canonicalPlantId(plant.id), plant]));

test("every active Studio plant defines a positive seed packet recharge", () => {
  assert.ok(plants.length > 0);
  for (const plant of plants) {
    assert.ok(Number.isInteger(plant.combat?.cooldownMs), plant.id);
    assert.ok(plant.combat.cooldownMs > 0, plant.id);
  }
});

test("durable blockers and special projectiles can tune recharge in Studio", () => {
  assert.ok(byId.get("pumpkin").combat.cooldownMs > byId.get("mushroom").combat.cooldownMs);
  assert.ok(byId.get("snow-thrower").combat.cooldownMs > byId.get("mushroom").combat.cooldownMs);
});

test("recharge values are read from registry profiles, not a hardcoded Stage 1 roster", () => {
  const scene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(scene, /seedPacketRechargeMs: studioPlant\.combat\.cooldownMs/);
  assert.doesNotMatch(scene, /PHASE_ONE_PLANTS|MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG/);
});
