import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {getStageMonsterReferences,getStageAssetReferences,validateStageMonsterReferences} from "../game/studio/stageMonsterReferences.mjs";

const stages = {
  version: 1,
  stages: {
    "1": {monsters: [{key:"entry-a",id:"forest-brute",wave:1,enabled:true}]},
    "2": {monsters: [{key:"entry-b",id:"monster-01",wave:2,enabled:true},{key:"entry-c",id:"forest-brute",wave:3,enabled:true},{key:"entry-d",id:"forest-brute",wave:4,enabled:false}]}
  }
};

test("stage monster validation accepts only exact registered Studio monster IDs",()=>{
  const assets=[{id:"forest-brute",type:"monster",status:"draft"},{id:"monster-01",type:"monster",status:"testing"}];
  assert.deepEqual(validateStageMonsterReferences(stages,assets),[]);
});

test("stage monster validation rejects missing and archived monsters, including disabled entries",()=>{
  const invalid={version:1,stages:{"4":{monsters:[
    {id:"01",wave:1,enabled:true},
    {id:"deleted-monster",wave:2,enabled:true},
    {id:"archived-monster",wave:3,enabled:false}
  ]}}};
  const issues=validateStageMonsterReferences(invalid,[{id:"archived-monster",type:"monster",status:"archived"}]);
  assert.deepEqual(issues.map(item=>[item.stageId,item.wave,item.id,item.enabled]),[
    ["4",1,"01",true],["4",2,"deleted-monster",true],["4",3,"archived-monster",false]
  ]);
});

test("monster reference lookup treats different IDs as distinct Studio entities",()=>{
  assert.deepEqual(getStageMonsterReferences(stages,"forest-brute").map(item=>[item.stageId,item.wave,item.enabled]),[
    ["1",1,true],["2",3,true],["2",4,false]
  ]);
  assert.deepEqual(getStageMonsterReferences(stages,"monster-01").map(item=>[item.stageId,item.wave,item.enabled]),[["2",2,true]]);
  assert.deepEqual(getStageAssetReferences(stages,"forest-brute").map(item=>[item.stageId,item.kind,item.wave]),[
    ["1","monster",1],["2","monster",3],["2","monster",4]
  ]);
});

test("monster deletion dependency lookup finds every stage and wave even when a reference is disabled",()=>{
  const references=getStageMonsterReferences(stages,"FOREST-BRUTE");
  assert.deepEqual(references.map(item=>[item.stageId,item.wave,item.enabled]),[
    ["1",1,true],["2",3,true],["2",4,false]
  ]);
});

test("Studio stage save validates roster references without treating legacy backgrounds as stage assignments",()=>{
  const stageRoute=readFileSync(new URL("../app/api/studio/stage-encounters/route.js",import.meta.url),"utf8");
  const assetRoute=readFileSync(new URL("../app/api/studio/assets/route.js",import.meta.url),"utf8");
  assert.match(stageRoute,/validateStageMonsterReferences\(config,await readMonsterAssets\(\)\)/);
  assert.ok(stageRoute.includes('PUBLISHED_MONSTER_CATALOG_PATH="web/public/assets/studio-monster-catalog.json"'));
  assert.ok(stageRoute.includes("catalog.monsters"));
  assert.ok(stageRoute.includes("assets.set(asset.id.trim().toLowerCase(),asset)"));
  assert.match(stageRoute,/status:409/);
  assert.match(assetRoute,/stageReferenceConflict\(id,await localStageEncounterConfig\(\)(?:,asset\.path)?\)/);
  assert.match(assetRoute,/getStageAssetReferences\(config,id\)/);
  assert.match(assetRoute,/asset\.type==="monster"/);
  assert.doesNotMatch(assetRoute,/backgroundStages|stage\?\.background===assetPath/);
});
