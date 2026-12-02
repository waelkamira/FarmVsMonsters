import test from "node:test";
import assert from "node:assert/strict";
import { createSingleImageMonsterProfile } from "../game/studio/singleImageMonsterProfile.mjs";
import { validateCharacterStateAnimation } from "../game/studio/characterStateAnimations.mjs";

test("single-image profiles preserve safe custom state toggles", () => {
  const profile = createSingleImageMonsterProfile({ states: { "acid-burn": false, "bad state": false } });
  assert.equal(profile.states["acid-burn"], false);
  assert.equal(profile.states["bad state"], undefined);
  assert.equal(profile.states.burn, true);
});

test("single-image motion overrides are bounded and retained", () => {
  const profile = createSingleImageMonsterProfile({ motionOverrides: { attack: { duration: 9000, windup: 0.2 }, invalid: { duration: 500 } } });
  assert.equal(profile.motionOverrides.attack.duration, 3000);
  assert.equal(profile.motionOverrides.attack.windup, 0.2);
  assert.equal(profile.motionOverrides.invalid, undefined);
});

test("custom state IDs are accepted only for single-image uploads", () => {
  const input = { stateId: "acid-burn", path: "/assets/monsters/states/acid.png", rows: 1, columns: 1, frameCount: 1, fps: 1, loop: false };
  assert.equal(validateCharacterStateAnimation(input, { allowSingleImage: true }).valid, true);
  assert.equal(validateCharacterStateAnimation(input).valid, false);
});

test("single-image profiles retain per-state intensity and jump enable settings",()=>{
 const profile=createSingleImageMonsterProfile({jump:false,motionOverrides:{attack:{intensity:9},hurt:{intensity:1.4}}});
 assert.equal(profile.jump,false);
 assert.equal(profile.motionOverrides.attack.intensity,2.5);
 assert.equal(profile.motionOverrides.hurt.intensity,1.4);
});


test("single-image motion controls default to zero and retain zero duration values", () => {
  const profile = createSingleImageMonsterProfile();
  assert.equal(profile.intensity, 0);\n  assert.equal(profile.speed, 0);
  assert.equal(profile.stateMotionOverrides.attack, undefined);
  const tuned = createSingleImageMonsterProfile({ stateMotionOverrides: { attack: { duration: 0, lean: 0, squashX: 0 } } });
  assert.equal(tuned.stateMotionOverrides.attack.duration, 0);
  assert.equal(tuned.stateMotionOverrides.attack.lean, 0);
  assert.equal(tuned.stateMotionOverrides.attack.squashX, 0);
});
