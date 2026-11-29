import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/assets/[id]/page.js", import.meta.url), "utf8");
const lab = readFileSync(new URL("../app/studio/InteractionWorkbench.jsx", import.meta.url), "utf8");
const picker = readFileSync(new URL("../app/studio/EffectPicker.jsx", import.meta.url), "utf8");
const preview = readFileSync(new URL("../app/studio/PhaserInteractionPreview.jsx", import.meta.url), "utf8");
const scene = readFileSync(new URL("../game/studio/StudioInteractionScene.js", import.meta.url), "utf8");

test("asset details mount the interaction lab for plants and monsters", () => {
  assert.match(page, /InteractionWorkbench key=/);
  assert.match(page, /assets=\{assets\}/);
  assert.match(lab, /data-testid="interaction-workbench"/);
  assert.match(lab, /النبتة تضرب الوحش/);
  assert.match(lab, /الوحش يضرب النبتة/);
  assert.match(lab, /studio-opponent-library/);
  assert.match(lab, /PhaserInteractionPreview/);
  assert.match(lab, /EffectPicker key=/);
  assert.match(lab, /onAssetUpdated/);
  assert.match(lab, /operation:\s*"set-effect-anchors"/);
  assert.match(lab, /affectedIds/);
  assert.match(lab, /new Set\(affectedIds/);
  assert.match(lab, /getEffect\(id\)\?\.trigger === "hit"/);
  assert.match(lab, /getEffect\(id\)\?\.trigger === "damaged"/);
  assert.match(lab, /showAnchorEditor=\{false\}/);
  assert.match(picker, /showAnchorEditor = true/);
  assert.match(picker, /triggerFilter = null/);
  assert.match(picker, /anchorTriggerFilter = null/);
  assert.match(lab, /anchorTriggerFilter="fire"/);
  assert.match(lab, /triggerFilter="damaged"/);
  assert.match(lab, /إعادة الضبط/);
});

test("Studio preview boots a real Phaser scene and keeps pointer anchor edits live", () => {
  assert.match(preview, /import\("phaser"\)/);
  assert.match(preview, /StudioInteractionScene/);
  assert.match(preview, /onImpactAnchorChange/);
  assert.match(preview, /studio-phaser-anchor-overlay/);
  assert.match(scene, /extends Scene/);
  assert.match(scene, /new EffectDirector\(this/);
  assert.match(scene, /playAssigned\(hitEffectIds, "hit"/);
  assert.match(scene, /playAssigned\(damagedEffectIds, "damaged"/);
  assert.match(scene, /playAssigned\(fireEffects, "fire"/);
  assert.match(scene, /getProjectileTrajectoryOffset/);
  assert.match(scene, /getProjectileLaunchPoint/);
  assert.match(scene, /resolveEffectAnchorPoint/);
  assert.match(scene, /stateAnimations/);
  assert.match(scene, /setImpactAnchor/);
  assert.match(scene, /frameDurationsMs/);
  assert.match(scene, /studio-projectile-/);
  assert.match(scene, /projectileSizePercent/);
});

test("preview direction aligns the draggable hit point with the defender", () => {
  assert.match(scene, /plantAttacks \? 190 : 570/);
  assert.match(scene, /plantAttacks \? 570 : 190/);
  assert.match(preview, /TARGET\.monsterAttacks/);
  assert.match(preview, /TARGET\.plantAttacks/);
});
