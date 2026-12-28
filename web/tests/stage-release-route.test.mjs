import test from "node:test";
import assert from "node:assert/strict";
import {createStudioSession} from "../game/studio/signedSession.mjs";
import {createStageReleasePostHandler} from "../app/api/studio/stage-release/route.js";
const secret="issue-492-test-session-secret";
const request=(authenticated=true)=>({cookies:{get:()=>({value:authenticated?createStudioSession(secret):""})},json:async()=>({stage:1})});
test("per-stage publication preparation requires an authenticated Studio session",async()=>{
 const previous=process.env.STUDIO_SESSION_SECRET;
 try{process.env.STUDIO_SESSION_SECRET=secret;const handler=createStageReleasePostHandler();assert.equal((await handler(request(false))).status,401);}
 finally{if(previous===undefined)delete process.env.STUDIO_SESSION_SECRET;else process.env.STUDIO_SESSION_SECRET=previous;}
});
test("stage publication requires a configured production release token after authentication",async()=>{
 const previous=process.env.STUDIO_SESSION_SECRET,previousToken=process.env.STUDIO_GITHUB_TOKEN,previousNodeEnv=process.env.NODE_ENV;
 try{process.env.NODE_ENV="test";process.env.STUDIO_SESSION_SECRET=secret;delete process.env.STUDIO_GITHUB_TOKEN;const handler=createStageReleasePostHandler();const response=await handler(request(true)),payload=await response.json();assert.equal(response.status,503);assert.equal(payload.code,"STUDIO_GITHUB_TOKEN_MISSING");}
 finally{if(previous===undefined)delete process.env.STUDIO_SESSION_SECRET;else process.env.STUDIO_SESSION_SECRET=previous;if(previousToken===undefined)delete process.env.STUDIO_GITHUB_TOKEN;else process.env.STUDIO_GITHUB_TOKEN=previousToken;if(previousNodeEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previousNodeEnv;}
});
