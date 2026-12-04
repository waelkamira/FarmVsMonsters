import test from "node:test";
import assert from "node:assert/strict";
import { readStageEncounterGitHub, writeStageEncounterGitHub } from "../game/studio/stageEncounterGitHubStore.mjs";

const validConfig = {
  version: 1,
  stages: {
    1: {
      monsters: [],
      plants: [],
      background: "/assets/backgrounds/farm-battlefield-clean.svg",
      published: false,
      monstersConfigured: true,
      plantsConfigured: true
    }
  }
};

test("GitHub stage store reads and returns the exact remote file SHA", async () => {
  const fetched = [];
  const fetchImpl = async (url, options = {}) => {
    fetched.push([url, options]);
    return {
      status: 200,
      ok: true,
      json: async () => ({
        sha: "a".repeat(40),
        content: Buffer.from(JSON.stringify(validConfig)).toString("base64")
      })
    };
  };
  const result = await readStageEncounterGitHub({
    token: "server-token",
    repository: "waelkamira/FarmVsMonsters",
    branch: "studio/assets",
    fetchImpl
  });
  assert.deepEqual(result.config, validConfig);
  assert.equal(result.sha, "a".repeat(40));
  assert.match(fetched[0][0], /ref=studio%2Fassets/);
});

test("GitHub stage store rejects malformed remote data and production main writes", async () => {
  await assert.rejects(
    () => readStageEncounterGitHub({
      token: "server-token",
      repository: "waelkamira/FarmVsMonsters",
      branch: "studio/assets",
      fetchImpl: async () => ({ status: 200, ok: true, json: async () => ({ sha: "b".repeat(40), content: Buffer.from("{bad").toString("base64") }) })
    }),
    /malformed/
  );
  await assert.rejects(
    () => writeStageEncounterGitHub({
      token: "server-token",
      repository: "waelkamira/FarmVsMonsters",
      branch: "main",
      expectedSha: "c".repeat(40),
      config: validConfig
    }),
    /Invalid Studio source branch/
  );
});

test("GitHub stage store rejects stale SHA before writing", async () => {
  let putCalls = 0;
  const fetchImpl = async (url, options = {}) => {
    if (options.method === "PUT") putCalls += 1;
    return {
      status: 200,
      ok: true,
      json: async () => ({
        sha: "d".repeat(40),
        content: Buffer.from(JSON.stringify(validConfig)).toString("base64")
      })
    };
  };
  await assert.rejects(
    () => writeStageEncounterGitHub({
      token: "server-token",
      repository: "waelkamira/FarmVsMonsters",
      branch: "studio/assets",
      expectedSha: "e".repeat(40),
      config: validConfig,
      fetchImpl
    }),
    error => error.code === "STUDIO_WRITE_CONFLICT"
  );
  assert.equal(putCalls, 0);
});

test("GitHub stage store retries transient writes and verifies the exact remote configuration", async () => {
  let putCalls = 0;
  const fetchImpl = async (url, options = {}) => {
    if (options.method !== "PUT") {
      return {
        status: 200,
        ok: true,
        json: async () => ({
          sha: "f".repeat(40),
          content: Buffer.from(JSON.stringify(validConfig)).toString("base64")
        })
      };
    }
    putCalls += 1;
    if (putCalls === 1) return { status: 503, ok: false, json: async () => ({}) };
    const payload = JSON.parse(Buffer.from(JSON.parse(options.body).content, "base64").toString("utf8"));
    assert.deepEqual(payload, validConfig);
    return {
      status: 200,
      ok: true,
      json: async () => ({
        sha: "f".repeat(40),
        content: { sha: "1".repeat(40) },
        commit: { sha: "2".repeat(40) }
      })
    };
  };
  const result = await writeStageEncounterGitHub({
    token: "server-token",
    repository: "waelkamira/FarmVsMonsters",
    branch: "studio/assets",
    expectedSha: "f".repeat(40),
    config: validConfig,
    fetchImpl
  });
  assert.equal(putCalls, 2);
  assert.equal(result.sha, "1".repeat(40));
  assert.equal(result.commitSha, "2".repeat(40));
});
