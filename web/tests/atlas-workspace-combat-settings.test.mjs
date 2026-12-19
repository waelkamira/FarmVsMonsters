import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeAtlasWorkspaceCombatSettings } from "../app/fx-studio/atlasWorkspaceCombatSettings.mjs";

const singleImagePage = readFileSync(new URL("../app/studio/single-image/page.jsx", import.meta.url), "utf8");
const atlasFolderImport = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");

test("Atlas import and saved monster editor use the same projectile-preserving workspace merge", () => {
  assert.match(singleImagePage, /mergeAtlasWorkspaceCombatSettings\(combatSettings, asset\.combat \|\| \{\}\)/);
  assert.match(atlasFolderImport, /mergeAtlasWorkspaceCombatSettings\(workspaceCombatSettings, selectedCharacter\.combat \|\| \{\}\)/);
});

test("saving Atlas base combat settings preserves every projectile trajectory control and linked asset", () => {
  const savedCombat = {
    projectile: { id: "shared-projectile" },
    projectileSpeed: 123,
    projectileHeight: 45,
    projectileSizePercent: 87,
    projectileCollisionRadius: 19,
    projectileRotation: 28,
    projectileRotationMode: "velocity",
    projectileRotationOffset: 11,
    projectileRotationSmoothing: 0.4,
    projectileRotationKeyframes: [{ frame: 2, angle: 30 }],
    projectileTrajectoryType: "custom",
    projectileEffectColor: "#aabbcc",
    projectilePathPoints: [{ x: 0.1, y: 0.2 }],
    projectileBaked: false,
    projectileCurveX: 17,
    projectileCurveY: -23,
    projectileLaunchOffsetX: 8,
    projectileLaunchOffsetY: -9,
    projectileTargetOffsetX: 14,
    projectileTargetOffsetY: -15
  };
  const baseSettings = { behavior: "melee", hp: 250, damage: 42 };
  const merged = mergeAtlasWorkspaceCombatSettings(baseSettings, savedCombat);

  for (const [key, value] of Object.entries(savedCombat)) {
    if (key === "projectile") continue;
    assert.deepEqual(merged[key], value, key + " must survive a base workspace save");
  }
  assert.equal(merged.projectileAssetId, "shared-projectile");
  assert.equal(merged.hp, 250);
  assert.equal(merged.damage, 42);
});

test("workspace merge removes stale projectile overrides when the saved character has no projectile settings", () => {
  const merged = mergeAtlasWorkspaceCombatSettings({
    behavior: "melee",
    projectileSpeed: 999,
    projectileAssetId: "stale-projectile"
  }, {});
  assert.equal(merged.behavior, "melee");
  assert.equal("projectileSpeed" in merged, false);
  assert.equal("projectileAssetId" in merged, false);
});
