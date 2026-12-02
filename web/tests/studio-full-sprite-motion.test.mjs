import test from "node:test";
import assert from "node:assert/strict";
import {createFullSpriteMotionController,getFullSpriteMotionDefaults,FULL_SPRITE_MOTION_ARCHETYPES} from "../game/studio/fullSpriteMotion.mjs";

test("whole-sprite motion exposes reusable archetype presets",()=>{
  assert.deepEqual(FULL_SPRITE_MOTION_ARCHETYPES,["plant","monster","machine","generic"]);
  assert.ok(getFullSpriteMotionDefaults("plant").attack.duration>0);
  const monsterDefaults=getFullSpriteMotionDefaults("monster");
  for (const state of Object.values(monsterDefaults)) for (const value of Object.values(state)) assert.equal(value,0,"single-image monster motion defaults must start at zero");
});
test("idle motion animates a complete sprite with bounded transforms",()=>{
  const motion=createFullSpriteMotionController({archetype:"plant"});
  motion.update(16);
  const pose=motion.update(90);
  assert.equal(pose.state,"idle");
  assert.ok(Number.isFinite(pose.sx)&&pose.sx>0);
  assert.ok(Number.isFinite(pose.rotation));
});
test("attack, hurt, death and spawn are deterministic one-shot poses",()=>{
  for(const state of ["attack","hurt","death","spawn"]){
    const motion=createFullSpriteMotionController({archetype:"monster"});
    assert.equal(motion.setState(state),true);
    const pose=motion.update(40);
    assert.equal(pose.state,state);
    assert.ok(Number.isFinite(pose.x)&&Number.isFinite(pose.y));
    const end=motion.update(100);
    assert.ok(end.progress>=pose.progress);
  }
});
test("custom tuning is clamped and can disable all procedural motion",()=>{
  const motion=createFullSpriteMotionController({archetype:"machine",profile:{intensity:99,speed:0,enabled:false}});
  assert.equal(motion.profile.intensity,2.5);
  assert.equal(motion.profile.speed,.25);
  assert.equal(motion.setState("run"),true);
  const pose=motion.update(50);
  assert.equal(pose.state,"run");
});
test("unsupported states are rejected and destroyed controllers stay inert",()=>{
  const motion=createFullSpriteMotionController();
  assert.equal(motion.setState("Bad State"),false);
  motion.destroy();
  assert.equal(motion.update(16),null);
});

test("single-image motion accepts per-state intensity and can disable jump motion",()=>{
 const active=createFullSpriteMotionController({archetype:"monster",profile:{jump:true},overrides:{jump:{duration:500,height:80,squashX:.1,squashY:.12,intensity:2}}});
 active.setState("jump");
 active.update(125);
 const lifted=active.update(125);
 assert.ok(lifted.y<0);
 assert.ok(lifted.sx<1);
 const disabled=createFullSpriteMotionController({archetype:"monster",profile:{jump:false},overrides:{jump:{duration:500,height:80}}});
 disabled.setState("jump");
 disabled.update(125);
 assert.equal(disabled.update(125).y,0);
});

test("increasing motion intensity increases both movement strength and cadence",()=>{
 const countDirectionChanges=(intensity)=>{
  const motion=createFullSpriteMotionController({archetype:"monster",profile:{speed:1},overrides:{walk:{intensity,sway:4,bob:.05,speed:6}}});
  motion.setState("walk");
  let previous=motion.update(10).x;
  let changes=0;
  for(let i=0;i<200;i++){
   const current=motion.update(10).x;
   if((previous<0&&current>=0)||(previous>=0&&current<0))changes++;
   previous=current;
  }
  return changes;
 };
 assert.ok(countDirectionChanges(2)>countDirectionChanges(.5));
});


test("state-specific tuning overrides shared motion defaults for the active preview state",()=>{const motion=createFullSpriteMotionController({archetype:"monster",overrides:{hurt:{duration:300,recoil:6,tilt:8}}});motion.setState("hurt");const shared=motion.update(50);motion.reset();motion.setState("hurt");const specific=motion.update(50,{motionOverride:{duration:300,recoil:24,tilt:32}});assert.ok(specific.x>shared.x);assert.ok(specific.rotation>shared.rotation);});


test("a disabled individual state returns a neutral pose without disabling other states",()=>{const motion=createFullSpriteMotionController({archetype:"monster"});motion.setState("hurt");const pose=motion.update(50,{enabled:false,motionOverride:{recoil:30,tilt:40}});assert.equal(pose.x,0);assert.equal(pose.rotation,0);assert.equal(pose.sx,1);assert.equal(pose.sy,1);});


test("status and landing motion states have dedicated procedural poses instead of falling back to hurt",()=>{const states=["land","burn","freeze","poison","electric-shock","stun-stars","explosion"];for(const state of states){const motion=createFullSpriteMotionController({archetype:"monster"});assert.equal(motion.setState(state),true,state+" must be supported");const pose=motion.update(35,{motionOverride:{duration:500,sway:18,speed:12,intensity:1.2}});assert.equal(pose.state,state);assert.ok(Number.isFinite(pose.x)&&Number.isFinite(pose.y)&&Number.isFinite(pose.rotation));motion.destroy();}});

test("custom monster states are accepted and use their own procedural tuning",()=>{const motion=createFullSpriteMotionController({archetype:"monster",profile:{idle:false}});assert.equal(motion.setState("acid-burn"),true);const pose=motion.update(50,{enabled:true,motionOverride:{breath:.08,sway:30,bob:.04,speed:3,intensity:2}});assert.equal(pose.state,"acid-burn");assert.ok(Number.isFinite(pose.rotation)&&Number.isFinite(pose.y));assert.ok(Math.abs(pose.rotation)>0);assert.equal(motion.setState("Bad State"),false);assert.equal(motion.setState("x".repeat(49)),false);motion.destroy();});


test("single-image monster core motions stay neutral when every tuning value is zero", () => {
  for (const state of ["idle", "walk", "run", "jump", "attack", "hurt", "death", "spawn"]) {
    const motion = createFullSpriteMotionController({ archetype: "monster", profile: { intensity: 1, speed: 1, jump: true } });
    motion.setState(state);
    const pose = motion.update(50);
    assert.equal(pose.x, 0, state + " x");
    assert.equal(pose.y, 0, state + " y");
    assert.equal(pose.rotation, 0, state + " rotation");
    assert.equal(pose.sx, 1, state + " scale x");
    assert.equal(pose.sy, 1, state + " scale y");
  }
});
