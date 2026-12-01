import test from "node:test";
import assert from "node:assert/strict";
import {isRetiredEnemyAsset} from "../game/studio/retiredMonsterFilter.mjs";
test("only exact retired monster identities are filtered",()=>{
 assert.equal(isRetiredEnemyAsset({type:"monster",id:"dragon"}),true);
 assert.equal(isRetiredEnemyAsset({type:"monster",id:"hyena-01"}),true);
 assert.equal(isRetiredEnemyAsset({type:"monster",id:"dragonfly",name:"Dragonfly"}),false);
 assert.equal(isRetiredEnemyAsset({type:"monster",id:"dragonling",name:"Dragon"}),false);
 assert.equal(isRetiredEnemyAsset({type:"monster",id:"hyena-variant",name:"Hyena"}),false);
 assert.equal(isRetiredEnemyAsset({type:"monster",id:"swamp-ogre",fxProfile:{description:"dragon flame"}}),false);
 assert.equal(isRetiredEnemyAsset({type:"plant",id:"dragon"}),false);
});
