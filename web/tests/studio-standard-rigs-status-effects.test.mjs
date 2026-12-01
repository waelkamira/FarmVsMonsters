import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStandardRigProfile, createCharacterRigDefinition, listStandardRigTemplates } from "../game/studio/standardRigTemplates.mjs";
import { createCharacterStatusEffects } from "../game/studio/characterStatusEffects.mjs";
import { createSkeletalAnimationController } from "../game/studio/animationStateMachine.mjs";
import { evaluateSkeletalClip } from "../game/studio/skeletalAnimation.mjs";

test("ships four reusable rig templates with the shared five-clip contract",()=>{
  assert.deepEqual(listStandardRigTemplates().map(x=>x.id),["humanoid","rider","plant_stem","plant_static"]);
  for(const {id} of listStandardRigTemplates()) {
    const profile=createStandardRigProfile({rigId:id});
    assert.deepEqual(profile.clips.map(x=>x.id),["idle","walk","move","attack","hurt","hit","die","death","frozen"]);
    assert.ok(profile.bones.length>1);
  }
});
test("standard humanoid maps art parts to stable bones and exposes equipment/FX anchors",()=>{
  const character=createCharacterRigDefinition({id:"test-ogre",rig:"humanoid",parts:{head:{assetId:"ogre-head",pivot:{x:12,y:30}},torso:"ogre-body",hand_front:{assetId:"axe",frame:0}}});
  assert.equal(character.rigProfile.bones.find(x=>x.id==="head").part.assetId,"ogre-head");
  assert.deepEqual(character.rigProfile.bones.find(x=>x.id==="head").pivot,{x:12,y:30});
  assert.ok(character.rigProfile.attachments.some(x=>x.id==="hand_front"));
  assert.ok(character.rigProfile.attachments.some(x=>x.id==="fx_head"));
  const equipped=createCharacterRigDefinition({id:"ogre-equipped",rig:"humanoid",equipment:{
    hand_front:{assetId:"stone-axe",x:8,y:4,rotation:-12,pivot:{x:18,y:6}},
    head_top:{assetId:"straw-hat"}
  }});
  const axe=equipped.rigProfile.bones.find(x=>x.id==="gear-hand-front");
  const hat=equipped.rigProfile.bones.find(x=>x.id==="gear-head-top");
  assert.equal(axe.parentId,"hand_front");
  assert.equal(axe.part.assetId,"stone-axe");
  assert.deepEqual(axe.pivot,{x:18,y:6});
  assert.equal(hat.parentId,"head");
  const animator=createSkeletalAnimationController(character.rigProfile,"idle");
  assert.equal(animator.setState("walk"),true);
  assert.equal(animator.update(100).clipId,"walk");
});
test("rejects unknown rig templates and unknown attachment overrides",()=>{
  assert.throws(()=>createStandardRigProfile({rigId:"winged-beast"}),/Unknown standard rig/);
  assert.throws(()=>createStandardRigProfile({rigId:"plant_stem",equipment:{hand_front:"axe"}}),/Equipment slot is not supported/);
  assert.throws(()=>createCharacterRigDefinition({id:"x",attachments:{unknown:{x:1}}}),/Unknown standard attachment/);
});
test("status effects have deterministic stacking, cancellation, expiry and movement rules",()=>{
  const events=[];
  const status=createCharacterStatusEffects({onEvent:event=>events.push(event)});
  status.apply("slow",{durationMs:3000,intensity:2});
  status.apply("slow",{durationMs:1000,intensity:1});
  assert.equal(status.getMovementMultiplier(),0.7);
  status.apply("freeze",{durationMs:2000});
  assert.equal(status.getMovementMultiplier(),0);
  status.apply("burn",{durationMs:1000,damagePerTick:4,tickMs:250});
  assert.equal(status.has("freeze"),false);
  assert.equal(status.has("burn"),true);
  const step=status.update(500);
  assert.equal(step.events.length,2);
  assert.equal(status.has("burn"),true);
  status.update(600);
  assert.equal(status.has("burn"),false);
  assert.ok(events.some(x=>x.reason==="melted_by_burn"));
});
test("shock blocks actions and poison emits timed damage without coupling to HP storage",()=>{
  const status=createCharacterStatusEffects();
  status.apply("shock",{durationMs:400});
  status.apply("poison",{durationMs:1200,damagePerTick:3,tickMs:300});
  assert.equal(status.isAttackBlocked(),true);
  assert.equal(status.update(650).events.length,2);
  assert.equal(status.has("shock"),false);
  assert.equal(status.has("poison"),true);
});

test("character motion tuning changes shared clip timing and amplitude without changing the template",()=>{
  const base=createStandardRigProfile({rigId:"humanoid"});
  const heavy=createStandardRigProfile({rigId:"humanoid",motion:{speedMul:0.5,amp:2}});
  assert.equal(base.clips.find(x=>x.id==="walk").durationMs,720);
  assert.equal(base.clips.find(x=>x.id==="move").durationMs,720);
  assert.equal(base.clips.find(x=>x.id==="hit").durationMs,360);
  assert.equal(base.clips.find(x=>x.id==="death").durationMs,700);
  assert.equal(heavy.clips.find(x=>x.id==="walk").durationMs,1440);
  assert.equal(heavy.clips.find(x=>x.id==="move").durationMs,1440);
  const pose=evaluateSkeletalClip(heavy,"walk",720);
  assert.equal(pose.localBones.head.rotation,-2);
});
test("status damage ticks are not lost when a frame update crosses effect expiry",()=>{
  const status=createCharacterStatusEffects();
  status.apply("burn",{durationMs:500,damagePerTick:2,tickMs:250});
  const result=status.update(900);
  assert.equal(result.events.length,2);
  assert.equal(status.has("burn"),false);
});

test("loads the humanoid equipment example from plain JSON without template-specific code",()=>{
  const definition=JSON.parse(readFileSync(new URL("../game/data/rig-examples/ogre-axe-01.character.json",import.meta.url),"utf8"));
  const character=createCharacterRigDefinition(definition);
  assert.equal(character.id,"ogre-axe-01");
  assert.equal(character.rigProfile.bones.find(x=>x.id==="gear-hand-front").part.assetId,"stone-axe-01");
  assert.equal(character.rigProfile.bones.find(x=>x.id==="gear-head-top").part.assetId,"straw-hat-01");
  assert.equal(character.stats.hp,300);
});

test("loads a non-humanoid plant definition on plant_stem without new animation code",()=>{
  const definition=JSON.parse(readFileSync(new URL("../game/data/rig-examples/sunbud-guardian-01.character.json",import.meta.url),"utf8"));
  const plant=createCharacterRigDefinition(definition);
  assert.equal(plant.rig,"plant_stem");
  assert.equal(plant.rigProfile.bones.find(x=>x.id==="head").part.assetId,"sunbud-guardian-01-flower-head");
  assert.ok(plant.rigProfile.attachments.some(x=>x.id==="fx_head"));
  assert.ok(plant.rigProfile.clips.some(x=>x.id==="walk"));
  assert.ok(plant.rigProfile.clips.some(x=>x.id==="move"));
  assert.ok(plant.rigProfile.clips.some(x=>x.id==="death"));
});

test("loads a composite rider rig with independently attached mount equipment",()=>{
  const definition=JSON.parse(readFileSync(new URL("../game/data/rig-examples/caveman-raptor-rider-01.character.json",import.meta.url),"utf8"));
  const rider=createCharacterRigDefinition(definition);
  assert.equal(rider.rig,"rider");
  assert.equal(rider.rigProfile.bones.find(x=>x.id==="mount_body").part.assetId,"raptor-mount-body");
  assert.equal(rider.rigProfile.bones.find(x=>x.id==="gear-mount-front").parentId,"mount_head");
  assert.equal(rider.rigProfile.bones.find(x=>x.id==="gear-hand-front").parentId,"hand_front");
});
