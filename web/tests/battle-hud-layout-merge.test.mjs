import assert from "node:assert/strict";
import test from "node:test";
import {mergeBattleHudLayout} from "../game/studio/battleHudLayoutMerge.mjs";

const layout=()=>({
  version:1,
  stage:1,
  background:"/assets/old.png",
  elements:[
    {id:"energy",x:10,y:20,width:100,label:"Energy"},
    {id:"score",x:30,y:40,width:80,label:"Score"}
  ]
});

test("three-way HUD merge combines edits to different layout fields and elements",()=>{
  const base=layout();
  const local=layout();
  const remote=layout();
  local.background="/assets/local-background.png";
  local.elements[0].x=25;
  remote.elements[1].y=75;
  remote.elements[0].label="Energy counter";
  const result=mergeBattleHudLayout(base,local,remote);
  assert.deepEqual(result.conflicts,[]);
  assert.equal(result.value.background,"/assets/local-background.png");
  assert.equal(result.value.elements[0].x,25);
  assert.equal(result.value.elements[0].label,"Energy counter");
  assert.equal(result.value.elements[1].y,75);
});

test("three-way HUD merge reports same-field edits instead of overwriting either side",()=>{
  const base=layout();
  const local=layout();
  const remote=layout();
  local.elements[0].x=25;
  remote.elements[0].x=35;
  const result=mergeBattleHudLayout(base,local,remote);
  assert.deepEqual(result.conflicts,["elements[id=energy].x"]);
  assert.equal(result.value.elements[0].x,25);
});

test("three-way HUD merge preserves remote deletion when local did not edit that element",()=>{
  const base=layout();
  const local=layout();
  const remote=layout();
  local.elements[0].x=25;
  remote.elements=remote.elements.filter(item=>item.id!=="score");
  const result=mergeBattleHudLayout(base,local,remote);
  assert.deepEqual(result.conflicts,[]);
  assert.deepEqual(result.value.elements.map(item=>item.id),["energy"]);
  assert.equal(result.value.elements[0].x,25);
});

test("three-way HUD merge reports delete-versus-edit conflicts",()=>{
  const base=layout();
  const local=layout();
  const remote=layout();
  local.elements=local.elements.filter(item=>item.id!=="score");
  remote.elements[1].label="Updated score";
  const result=mergeBattleHudLayout(base,local,remote);
  assert.deepEqual(result.conflicts,["elements[id=score]"]);
});

test("three-way HUD merge combines independent first-time layout additions",()=>{
  const local={version:1,stage:2,background:"/assets/local.png",elements:[]};
  const remote={version:1,stage:2,elements:[{id:"energy",x:10}]};
  const result=mergeBattleHudLayout(null,local,remote);
  assert.deepEqual(result.conflicts,[]);
  assert.equal(result.value.background,"/assets/local.png");
  assert.deepEqual(result.value.elements,[{id:"energy",x:10}]);
});

test("three-way HUD merge preserves user-authored __proto__ fields",()=>{
  const base=JSON.parse('{"stage":1,"__proto__":{"custom":"base"},"version":1}');
  const local=JSON.parse('{"stage":1,"__proto__":{"custom":"base"},"version":2}');
  const remote=JSON.parse('{"stage":1,"__proto__":{"custom":"base"},"background":"remote.png","version":1}');
  const result=mergeBattleHudLayout(base,local,remote);
  assert.deepEqual(result.conflicts,[]);
  assert.equal(Object.prototype.hasOwnProperty.call(result.value,"__proto__"),true);
  assert.deepEqual(result.value["__proto__"],{custom:"base"});
  assert.equal(result.value.background,"remote.png");
  assert.equal(result.value.version,2);
});
