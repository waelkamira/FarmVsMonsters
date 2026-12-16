import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/assets/[id]/page.js", import.meta.url), "utf8");
const lab = readFileSync(new URL("../app/studio/InteractionWorkbench.jsx", import.meta.url), "utf8");
const picker = readFileSync(new URL("../app/studio/EffectPicker.jsx", import.meta.url), "utf8");
const preview = readFileSync(new URL("../app/studio/PhaserInteractionPreview.jsx", import.meta.url), "utf8");
const scene = readFileSync(new URL("../game/studio/StudioInteractionScene.js", import.meta.url), "utf8");
const battle = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const impactAnchor = readFileSync(new URL("../game/studio/projectileImpactAnchor.mjs", import.meta.url), "utf8");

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
  assert.match(lab, /operation:\s*"set-projectile-impact-anchor"/);
  assert.match(lab, /DEFAULT_PROJECTILE_IMPACT_ANCHOR/);
  assert.match(lab, /showAnchorEditor=\{false\} triggerFilter="damaged"/);
  assert.match(lab, /set-effect-anchors/);
  assert.match(lab, /anchorTriggerFilter="fire"/);
  assert.match(lab, /triggerFilter="damaged"/);
  assert.match(lab, /showAnchorEditor/);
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
  assert.match(preview, /onProjectileImpactAnchorChange/);
  assert.match(preview, /onEffectAnchorChange/);
  assert.match(preview, /showEffectAnchor/);
  assert.match(preview, /studio-phaser-anchor-overlay/);
  assert.match(scene, /extends Scene/);
  assert.match(scene, /new EffectDirector\(this/);
  assert.match(scene, /playAssigned\(hitEffectIds, "hit"/);
  assert.match(scene, /playAssigned\(damagedEffectIds, "damaged"/);
  assert.match(scene, /playAssigned\(fireEffects, "fire"/);
  assert.match(scene, /getProjectileTrajectoryOffset/);
  assert.match(scene, /getProjectileLaunchPoint/);
  assert.match(scene, /resolveProjectileImpactPoint/);
  assert.match(scene, /stateAnimations/);
  assert.match(scene, /setProjectileImpactAnchor/);
  assert.match(scene, /setEffectAnchor/);
  assert.match(scene, /effectAnchorOverrides/);
  assert.match(scene, /frameDurationsMs/);
  assert.match(scene, /studio-projectile-/);
  assert.match(scene, /projectileSizePercent/);
  assert.match(scene, /defender\.asset\.effectAnchors/);
});

test("preview direction aligns the draggable hit point with the defender", () => {
  assert.match(scene, /plantAttacks \? 190 : 570/);
  assert.match(scene, /plantAttacks \? 570 : 190/);
  assert.match(preview, /TARGET\.monsterAttacks/);
  assert.match(preview, /TARGET\.plantAttacks/);
  assert.match(api, /set-projectile-impact-anchor/);
  assert.match(api, /validateProjectileImpactAnchor/);
  const catalogRecords = readFileSync(new URL("../game/studio/catalogRecords.mjs", import.meta.url), "utf8");
  assert.match(catalogRecords, /projectileImpactAnchor: asset\.projectileImpactAnchor \|\| null/);
  assert.match(api, /projectileImpactAnchor:check\.anchor/);
  assert.match(battle, /shot\.target\.studioMonster\?\.projectileImpactAnchor/);
  assert.match(battle, /resolveProjectileImpactPoint/);
  assert.match(impactAnchor, /validateProjectileImpactAnchor/);
});


test("interaction preview exposes a precise 1x-10x live scale control for the edited character", () => {
  assert.match(lab, /studio-character-preview-scale/);
  assert.match(lab, /min="1" max="10" step="0\.1"/);
  assert.match(lab, /scaleAssetId=\{asset\.id\}/);
  assert.match(preview, /setCharacterScale\(scaleAssetId, previewScale\)/);
  assert.match(preview, /targetScale = defender\?\.id === scaleAssetId/);
  assert.match(scene, /setCharacterScale\(assetId, scale = 1\)/);
  assert.match(scene, /116 \* factor/);
});


test("character scale is persisted in Studio data and applied to real plant and monster battle sizes", () => {
  assert.match(lab, /operation: "set-character-scale", scale: nextScale/);
  assert.match(lab, /scaleValue=\{Number\(asset\.combat\?\.sizePercent \?\? 100\) \/ 100\}/);
  assert.match(api, /set-character-scale/);
  assert.match(api, /sizePercent/);
  assert.match(api, /scale \* 100/);
  const catalogRecords = readFileSync(new URL("../game/studio/catalogRecords.mjs", import.meta.url), "utf8");
  assert.match(catalogRecords, /combat: asset\.combat/);
  assert.match(battle, /studioPlant\.combat\?\.sizePercent/);
  assert.match(battle, /resolveStudioMonsterRuntimeProfile\(baseProfile, studioMonster\.monsterProfile, studioMonster\.combat\)/);
  assert.match(battle, /const REFERENCE_CELL_SIZE = 160/);
  assert.match(battle, /const CHARACTER_CELL_OCCUPANCY = 0\.72/);
  assert.match(battle, /const characterFitSize = REFERENCE_CELL_SIZE \* CHARACTER_CELL_OCCUPANCY \* perspectiveScale \* sizeFactor/);
  assert.match(battle, /const height = characterFitSize/);
  assert.match(battle, /const maxWidth = characterFitSize/);
  assert.match(battle, /finalScaleX = profile\.widthScale/);
  assert.match(battle, /view\.setScale\(finalScaleX, finalScaleY\)/);
  assert.match(battle, /finalScaleY = profile\.heightScale/);
  assert.match(battle, /fitWidth: characterFitSize/);
  assert.match(battle, /fitHeight: characterFitSize/);
  assert.match(battle, /getLanePerspectiveScale\(this\.laneYs, row\)/);
  assert.doesNotMatch(battle, /monsterScale = PhaserMath\.Clamp\(laneGap/);
});
