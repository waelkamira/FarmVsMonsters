import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createStudioPlantCombatProfile } from "../game/studio/plantProfiles.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("projectile display size is a bounded percentage with a backward-compatible default", () => {
  const projectile = { id: "seed", path: "/assets/seed.png" };
  assert.equal(createStudioPlantCombatProfile({ behavior: "projectile", projectile }).projectileSizePercent, 100);
  assert.equal(createStudioPlantCombatProfile({ behavior: "projectile", projectile, projectileSizePercent: 175 }).projectileSizePercent, 175);
  assert.equal(createStudioPlantCombatProfile({ behavior: "projectile", projectile, projectileBaked: true }).projectileBaked, true);
  assert.equal(createStudioPlantCombatProfile({ behavior: "projectile", projectile }).projectileBaked, false);
  assert.throws(() => createStudioPlantCombatProfile({ behavior: "projectile", projectile, projectileSizePercent: 24 }), /projectileSizePercent/);
  assert.throws(() => createStudioPlantCombatProfile({ behavior: "projectile", projectile, projectileSizePercent: 201 }), /projectileSizePercent/);
});

test("Studio saves, reloads, previews, and preserves projectile size", async () => {
  const [page, editor, api, workbench, combatForm] = await Promise.all([
    read("../app/studio/page.js"),
    read("../app/fx-studio/ProjectileTrajectoryEditor.jsx"),
    read("../app/api/studio/assets/route.js"),
    read("../app/studio/CharacterStateWorkbench.jsx"),
    read("../app/fx-studio/assetFormData.js")
  ]);
  assert.match(page, /projectileSizePercent,setProjectileSizePercent/);
  assert.match(page, /setProjectileSizePercent\(asset\.combat\?\.projectileSizePercent\?\?100\)/);
  assert.match(page, /projectileSizePercent:String\(projectileSizePercent\)/);
  assert.match(page, /projectileSizePercent=\{projectileSizePercent\} setProjectileSizePercent=\{setProjectileSizePercent\}/);
  assert.match(editor, /حجم القذيفة \(%\)/);
  assert.match(editor, /projectilePreviewSize=48\*projectileScale/);
  assert.match(api, /projectileSizePercent:form\.get\("projectileSizePercent"\)\?\?previous\?\.projectileSizePercent\?\?100/);
  assert.match(workbench, /appendExistingCombat\(form, asset\)/);
  assert.match(combatForm, /projectileSizePercent: String\(combat\.projectileSizePercent \?\? 100\)/);
});

test("Phaser scales projectile artwork without changing collision radius", async () => {
  const battle = await read("../game/scenes/BattleScene.js");
  assert.match(battle, /Number\(profile\.projectileSizePercent \?\? 100\) \/ 100/);
  assert.match(battle, /sprite\.setDisplaySize\(width \* projectileScale, 28 \* projectileScale\)/);
  assert.match(battle, /11 \* projectileScale/);
  assert.match(battle, /collisionRadius: profile\.projectileCollisionRadius/);
  assert.match(battle, /sprite\.setVisible\(!profile\.projectileBaked\)/);
  assert.match(battle, /setVisible\(!projectileConfig\.projectileBaked\)/);
});
