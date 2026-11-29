import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const registry = JSON.parse(readFileSync(resolve(here, "../game/data/studioAssetRegistry.json"), "utf8"));

test("every battle-ready Studio plant defines a positive seed packet recharge", () => {
  const plants = registry.assets.filter(asset => asset.type === "plant" && asset.status !== "archived" && asset.combat?.mode);
  assert.ok(plants.length > 0);
  for (const plant of plants) {
    assert.ok(Number.isInteger(plant.combat.cooldownMs), plant.id + " cooldown must be authored in Studio");
    assert.ok(plant.combat.cooldownMs > 0, plant.id + " cooldown must be positive");
  }
});

test("Studio plant combat profiles are the only source of seed packet recharge values", () => {
  const contract = readFileSync(resolve(here, "../game/rules/phaseOneCombatContract.mjs"), "utf8");
  const rules = readFileSync(resolve(here, "../game/rules/phaseOneRules.mjs"), "utf8");
  assert.doesNotMatch(contract, /PHASE_ONE_PLANTS|seedPacketRechargeMs/);
  assert.doesNotMatch(rules, /MUSHROOM_CONFIG|PUMPKIN_CONFIG|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG/);
});
