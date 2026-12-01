import test from "node:test";
import assert from "node:assert/strict";
import {createSingleImageMonsterProfile,SINGLE_IMAGE_MONSTER_STATES,SINGLE_IMAGE_MONSTER_TEMPLATES} from "../game/studio/singleImageMonsterProfile.mjs";
test("single-image monster profiles default to a safe whole-image template",()=>{const p=createSingleImageMonsterProfile();assert.equal(p.mode,"single-image");assert.equal(p.templateId,"monster-standard");assert.ok(p.states.freeze);assert.equal(p.jump,false);});
test("single-image profile validates and clamps custom tuning",()=>{const p=createSingleImageMonsterProfile({templateId:"monster-heavy",intensity:9,speed:.1,states:{burn:false}});assert.equal(p.intensity,2.5);assert.equal(p.speed,.25);assert.equal(p.states.burn,false);assert.equal(p.states.freeze,true);});
test("only known single-frame status image slots are exposed",()=>{assert.ok(SINGLE_IMAGE_MONSTER_STATES.includes("explosion"));assert.ok(SINGLE_IMAGE_MONSTER_STATES.includes("death"));assert.equal(SINGLE_IMAGE_MONSTER_TEMPLATES.length,4);});

test("single-image motion settings are retained independently for each preview state",()=>{const p=createSingleImageMonsterProfile({stateMotionOverrides:{"electric-shock":{recoil:19,tilt:27},run:{speed:17}}});assert.equal(p.stateMotionOverrides["electric-shock"].recoil,19);assert.equal(p.stateMotionOverrides["electric-shock"].tilt,27);assert.equal(p.stateMotionOverrides.run.speed,17);assert.equal(p.stateMotionOverrides.walk,undefined);});

test("single-image monster jumping is opt-in and can be explicitly enabled",()=>{assert.equal(createSingleImageMonsterProfile().jump,false);assert.equal(createSingleImageMonsterProfile({jump:true,version:2}).jump,true);assert.equal(createSingleImageMonsterProfile({jump:true,version:1}).jump,false);});
