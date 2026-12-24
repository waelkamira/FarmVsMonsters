import test from "node:test";
import assert from "node:assert/strict";
import {createStudioSession} from "../game/studio/signedSession.mjs";
import {createStageReleasePostHandler} from "../app/api/studio/stage-release/route.js";
const secret="issue-492-test-session-secret";
const request=(authenticated=true)=>({cookies:{get:()=>({value:authenticated?createStudioSession(secret):""})},json:async()=>({stage:1})});
test("legacy stage release endpoint requires an authenticated Studio session",async()=>{
 const previous=process.env.STUDIO_SESSION_SECRET;
 try{process.env.STUDIO_SESSION_SECRET=secret;const handler=createStageReleasePostHandler();assert.equal((await handler(request(false))).status,401);}
 finally{if(previous===undefined)delete process.env.STUDIO_SESSION_SECRET;else process.env.STUDIO_SESSION_SECRET=previous;}
});
test("legacy stage release endpoint is permanently blocked and points to Release Center",async()=>{
 const previous=process.env.STUDIO_SESSION_SECRET;
 try{process.env.STUDIO_SESSION_SECRET=secret;const handler=createStageReleasePostHandler();const response=await handler(request(true)),payload=await response.json();assert.equal(response.status,410);assert.equal(payload.code,"RELEASE_CENTER_ONLY");assert.equal(payload.releaseCenter,"/studio/release");}
 finally{if(previous===undefined)delete process.env.STUDIO_SESSION_SECRET;else process.env.STUDIO_SESSION_SECRET=previous;}
});
