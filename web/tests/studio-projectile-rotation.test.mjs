import test from "node:test";
import assert from "node:assert/strict";
import { getProjectileTrajectoryAngle } from "../game/studio/projectileTrajectory.mjs";
import { createStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";
import { readFileSync } from "node:fs";

test("automatic projectile rotation follows a straight horizontal path", () => {
  assert.ok(Math.abs(getProjectileTrajectoryAngle({ mode: "auto", progress: 0.4, startX: 0, startY: 0, endX: 300, endY: 0 })) < 0.01);
});

test("automatic projectile rotation follows the tangent of an upward curve", () => {
  const angle = getProjectileTrajectoryAngle({
    mode: "auto", progress: 0.25, startX: 0, startY: 0, endX: 300, endY: 0,
    trajectory: { type: "arc", height: 100 }
  });
  assert.ok(angle < -1, "an upward-moving projectile should rotate upward in Phaser screen coordinates");
});

test("fixed rotation ignores trajectory tangent and keeps the authored angle", () => {
  assert.equal(getProjectileTrajectoryAngle({ mode: "fixed", progress: 0.5, fixedAngle: -37, startX: 0, startY: 0, endX: 300, endY: 0, trajectory: { type: "arc", height: 120 } }), -37);
});

test("keyframed rotation interpolates using the shortest angular direction", () => {
  const angle = getProjectileTrajectoryAngle({ mode: "keyframed", progress: 0.5, keyframes: [{ progress: 0, angle: 170 }, { progress: 1, angle: -170 }] });
  assert.ok(Math.abs(Math.abs(angle) - 180) < 0.001);
});

test("plant combat profile persists and validates rotation settings", () => {
  const profile = createStudioPlantCombatProfile({
    behavior: "projectile",
    projectile: { id: "seed", path: "/assets/seed.png", frameCount: 1, rows: 1, columns: 1 },
    projectileRotationMode: "keyframed",
    projectileRotationOffset: 90,
    projectileRotationSmoothing: 60,
    projectileRotationKeyframes: [{ progress: 0, angle: 0 }, { progress: 0.4, angle: -45 }, { progress: 1, angle: 90 }]
  });
  assert.equal(profile.projectileRotationMode, "keyframed");
  assert.equal(profile.projectileRotationOffset, 90);
  assert.equal(profile.projectileRotationSmoothing, 60);
  assert.deepEqual(profile.projectileRotationKeyframes, [{ progress: 0, angle: 0 }, { progress: 0.4, angle: -45 }, { progress: 1, angle: 90 }]);
  assert.throws(() => createStudioPlantCombatProfile({
    behavior: "projectile",
    projectile: { id: "seed", path: "/assets/seed.png" },
    projectileRotationMode: "unknown"
  }), /rotation mode/);
  assert.throws(() => createStudioPlantCombatProfile({
    behavior: "projectile",
    projectile: { id: "seed", path: "/assets/seed.png" },
    projectileRotationKeyframes: [{ progress: 0.2, angle: 0 }, { progress: 1, angle: 90 }]
  }), /span 0 to 1/);
});

test("Studio saves rotation settings and Phaser consumes them per projectile", () => {
  const workbench = readFileSync(new URL("../app/studio/CharacterStateWorkbench.jsx", import.meta.url), "utf8");
  const api = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
  const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(workbench, /projectileRotationMode/);
  assert.match(workbench, /saveProjectileRotation/);
  assert.match(api, /projectileRotationKeyframes/);
  assert.match(battle, /getProjectileTrajectoryAngle/);
  assert.ok(battle.includes("shot.view.setRotation"));
});


test("automatic rotation includes the same endpoint correction used by the visible projectile path", () => {
  const angle = getProjectileTrajectoryAngle({
    mode: "auto", progress: 0.5, startX: 0, startY: 0, endX: 100, endY: 0,
    correctionX: 0, correctionY: 100
  });
  assert.ok(Math.abs(angle - 45) < 0.1, "the rendered path rises toward its corrected endpoint");
});

test("Studio preview and Phaser runtime both use the shared world-space trajectory resolver", () => {
  const editor = readFileSync(new URL("../app/fx-studio/ProjectileTrajectoryEditor.jsx", import.meta.url), "utf8");
  const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  assert.match(editor, /getProjectileTrajectoryPoint/);
  assert.match(editor, /correctionX:headCorrection\.x,correctionY:headCorrection\.y/);
  assert.match(battle, /getProjectileTrajectoryPoint/);
  assert.match(battle, /studioPathStart/);
  assert.match(battle, /studioCorrection/);
});


test("Studio-authored projectiles use one authored trajectory without plant-specific second arcs", () => {
  const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
  const update = battle.slice(battle.indexOf("  updateProjectiles(dt) {"), battle.indexOf("  incomingMonsterDamageMultiplier(monster) {"));
  assert.match(update, /getProjectileTrajectoryPoint/);
  assert.match(update, /studioImpactTarget && studioImpactTarget\.progress >= 1/);
  assert.doesNotMatch(update, /pineapple|hazelnut|mango|snow-thrower|pineappleTarget|dropPhase/);
});
