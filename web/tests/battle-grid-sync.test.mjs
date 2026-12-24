import test from "node:test";
import assert from "node:assert/strict";
import {mergeBattleGridLayouts} from "../game/studio/battleGridSync.mjs";

const layout=stages=>({version:1,stages});

test("battle grid sync preserves remote changes to stages untouched locally",()=>{
 const base=layout({"1":{points:[1]},"2":{points:[2]}});
 const local=layout({"1":{points:[1,9]},"2":{points:[2]}});
 const remote=layout({"1":{points:[1]},"2":{points:[2,8]}});
 assert.deepEqual(mergeBattleGridLayouts({base,local,remote}),layout({"1":{points:[1,9]},"2":{points:[2,8]}}));
});

test("battle grid sync rejects concurrent changes to the same stage without overwriting either draft",()=>{
 const base=layout({"1":{points:[1]}});
 const local=layout({"1":{points:[1,2]}});
 const remote=layout({"1":{points:[1,3]}});
 assert.throws(()=>mergeBattleGridLayouts({base,local,remote}),/conflict on stage 1/);
 assert.deepEqual(local.stages["1"],{points:[1,2]});
 assert.deepEqual(remote.stages["1"],{points:[1,3]});
});

test("battle grid sync propagates local stage additions and deletions",()=>{
 const base=layout({"1":{points:[1]}});
 const local=layout({"2":{points:[2]}});
 const remote=layout({"1":{points:[1]}});
 assert.deepEqual(mergeBattleGridLayouts({base,local,remote}),layout({"2":{points:[2]}}));
});

test("battle grid sync preserves identical edits made on both sides",()=>{
 const base=layout({"1":{points:[1]}});
 const local=layout({"1":{points:[1,4]}});
 const remote=layout({"1":{points:[1,4]}});
 assert.deepEqual(mergeBattleGridLayouts({base,local,remote}),local);
});
