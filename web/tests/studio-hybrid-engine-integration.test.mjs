import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../app/api/studio/assets/route.js", import.meta.url), "utf8");
const studioPage = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const battleScene = readFileSync(new URL("../game/scenes/BattleScene.js", import.meta.url), "utf8");

test("Studio removes the Cutout Rig UI while the legacy runtime compatibility layer remains isolated", () => {
  assert.ok(route.includes('createSkeletalRigProfile(submittedRigProfile)'));
  assert.ok(battleScene.includes("createPhaserSkeletalRig"));
  assert.equal(studioPage.includes("RigEditor"), false);
  assert.equal(studioPage.includes("rigProfile:JSON.stringify"), false);
});

test("rigged projectile plants require and use the actual muzzle attachment", () => {
  assert.ok(route.includes('!rigProfile.attachments.some(item=>item.id==="muzzle")'));
  assert.ok(battleScene.includes('this.getStudioRigAttachmentWorld(skeletalRig, plant.view, "muzzle")'));
  assert.ok(battleScene.includes("const launchPoint = authoredAnchor || (muzzle"));
  assert.ok(battleScene.includes("const launchOffsetX = launchPoint.x - laneOrigin.x"));
  assert.ok(battleScene.includes("resolveSkeletalIdleClip(skeletalRig.profile)"));
  assert.ok(battleScene.includes("const launchOffsetY = launchPoint.y - laneOrigin.y"));
});

test("skeletal attack and hurt hitboxes participate in battle collision", () => {
  assert.ok(battleScene.includes("getStudioRigHitboxesWorld"));
  assert.ok(battleScene.includes("studioRigHitboxesOverlap"));
  assert.ok(battleScene.includes("studioProjectileHitsMonster"));
  assert.ok(battleScene.includes("circleIntersectsConvexPolygon"));
  assert.ok(battleScene.includes("convexPolygonsOverlap"));
});

test("Studio Sprite Sheet rendering remains the fallback when a rig cannot render", () => {
  assert.ok(battleScene.includes("if (!rigRendered && this.textures.exists(textureKey))"));
  assert.ok(battleScene.includes("const monster01Sprite = studioCutoutRig ? studioCutoutRig.sprite : studioRig ? null"));
  assert.ok(battleScene.includes("this.add.image(0, 0, customMonsterTexture)"));
  assert.ok(battleScene.includes("preserving Sprite Sheet fallback"));
});


test("cutout Phaser rig disposes its image and generated texture before Scene DisplayList shutdown",()=>{
  const rigSource=readFileSync(new URL("../game/studio/pvzRig.mjs",import.meta.url),"utf8");
  assert.match(rigSource,/scene\.events\.once\('shutdown',onSceneShutdown\)/);
  assert.match(rigSource,/const onSceneShutdown=\(\)=>R\.destroy\(\)/);
  assert.match(rigSource,/if\(sprite\.active\)sprite\.destroy\(\)/);
  assert.match(rigSource,/if\(scene\.textures\.exists\(key\)\)scene\.textures\.remove\(key\)/);
  assert.match(rigSource,/if\(disposed\)return/);
});
