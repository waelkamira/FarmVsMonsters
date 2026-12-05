import test from "node:test";
import assert from "node:assert/strict";
import { GET, POST, PUT } from "../app/api/player/progress/route.js";

function requestWithoutCookies() {
  return { cookies: { get: () => undefined } };
}

test("unauthenticated requests cannot read cloud progression", async () => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = "https://example.invalid";
  process.env.SUPABASE_ANON_KEY = "test-anon-key";
  try {
    const response = await GET(requestWithoutCookies());
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /Sign in/);
  } finally {
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousKey;
  }
});

test("client victory, stage, reward, and unlock claims are rejected without writes", async () => {
  const previousFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("progress writes must not make network requests");
  };
  const forgedClaim = {
    victory: true,
    stage: 10,
    reward: 999999,
    unlockedStage: 10,
    completedStages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
  };
  try {
    for (const write of [PUT, POST]) {
      const response = await write(forgedClaim);
      assert.equal(response.status, 410);
      assert.match((await response.json()).error, /server-authoritative/);
    }
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("replayed client completion claims remain rejected and cannot advance progress", async () => {
  const claim = { victory: true, stage: 1 };
  const first = await PUT(claim);
  const replay = await PUT(claim);
  assert.equal(first.status, 410);
  assert.equal(replay.status, 410);
});
