import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeStudioSourceBranch,
  readStageEncounterGitHub,
  writeStageEncounterGitHub
} from "../game/studio/stageEncounterGitHubStore.mjs";

const validConfig = {
  version: 1,
  schemaVersion: "1.0",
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

const configWithChangedBackground = {
  ...validConfig,
  stages: {
    1: {
      ...validConfig.stages[1],
      background: "/assets/backgrounds/desert.svg"
    }
  }
};
const fileResponse = (config, sha) => ({
  status: 200,
  ok: true,
  json: async () => ({ sha, content: Buffer.from(JSON.stringify(config)).toString("base64") })
});

test("GitHub stage store reads and returns the exact remote file SHA", async () => {
  const fetched = [];
  const fetchImpl = async (url, options = {}) => {
    fetched.push([url, options]);
    return fileResponse(validConfig, "a".repeat(40));
  };
  const result = await readStageEncounterGitHub({
    token: "server-token",
    repository: "waelkamira/FarmVsMonsters",
    branch: "refs/heads/studio/assets",
    fetchImpl
  });
  assert.deepEqual(result.config, validConfig);
  assert.equal(result.sha, "a".repeat(40));
  assert.match(fetched[0][0], /ref=studio%2Fassets/);
});

test("GitHub stage store rejects malformed data and every production main ref alias before requesting GitHub", async () => {
  await assert.rejects(
    () => readStageEncounterGitHub({
      token: "server-token",
      repository: "waelkamira/FarmVsMonsters",
      branch: "studio/assets",
      fetchImpl: async () => ({ status: 200, ok: true, json: async () => ({ sha: "b".repeat(40), content: Buffer.from("{bad").toString("base64") }) })
    }),
    /malformed/
  );
  let fetchCalls = 0;
  for (const branch of ["main", "refs/heads/main", "refs/heads/refs/heads/main", "refs/tags/main", "studio/feature..branch"]) {
    await assert.rejects(
      () => writeStageEncounterGitHub({
        token: "server-token",
        repository: "waelkamira/FarmVsMonsters",
        branch,
        expectedSha: "c".repeat(40),
        config: validConfig,
        fetchImpl: async () => { fetchCalls += 1; throw new Error("unexpected GitHub request"); }
      }),
      /Invalid Studio source branch/
    );
  }
  assert.equal(fetchCalls, 0);
});

test("GitHub stage store only accepts the configured Studio source branch and normalizes heads refs", () => {
  const previousBranch = process.env.STUDIO_GITHUB_BRANCH;
  process.env.STUDIO_GITHUB_BRANCH = "studio/review";
  try {
    assert.equal(normalizeStudioSourceBranch("refs/heads/studio/review"), "studio/review");
    assert.throws(() => normalizeStudioSourceBranch("studio/assets"), /Invalid Studio source branch/);
    process.env.STUDIO_GITHUB_BRANCH = "refs/heads/main";
    assert.throws(() => normalizeStudioSourceBranch("refs/heads/main"), /Invalid Studio source branch/);
  } finally {
    if (previousBranch === undefined) delete process.env.STUDIO_GITHUB_BRANCH;
    else process.env.STUDIO_GITHUB_BRANCH = previousBranch;
  }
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

test("GitHub stage store safely retries a transient write only while the remote SHA is unchanged", async () => {
  let putCalls = 0;
  let readCalls = 0;
  const fetchImpl = async (url, options = {}) => {
    if (options.method !== "PUT") {
      readCalls += 1;
      return fileResponse(validConfig, "f".repeat(40));
    }
    putCalls += 1;
    if (putCalls === 1) return { status: 503, ok: false, json: async () => ({}) };
    const payload = JSON.parse(Buffer.from(JSON.parse(options.body).content, "base64").toString("utf8"));
    assert.deepEqual(payload, configWithChangedBackground);
    assert.equal(JSON.parse(options.body).branch, "studio/assets");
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
    branch: "refs/heads/studio/assets",
    expectedSha: "f".repeat(40),
    config: configWithChangedBackground,
    fetchImpl
  });
  assert.equal(putCalls, 2);
  assert.equal(readCalls, 2);
  assert.deepEqual(result.config, configWithChangedBackground);
  assert.equal(result.sha, "1".repeat(40));
  assert.equal(result.commitSha, "2".repeat(40));
});

test("GitHub stage store verifies an ambiguously completed write and returns its commit SHA", async () => {
  let putCalls = 0;
  let readCalls = 0;
  const fetchImpl = async (url, options = {}) => {
    if (options.method === "PUT") {
      putCalls += 1;
      throw new TypeError("connection closed before response");
    }
    if (url.includes("/commits?")) {
      return { status: 200, ok: true, json: async () => [{ sha: "2".repeat(40) }] };
    }
    readCalls += 1;
    return readCalls === 1
      ? fileResponse(validConfig, "f".repeat(40))
      : fileResponse(configWithChangedBackground, "1".repeat(40));
  };
  const result = await writeStageEncounterGitHub({
    token: "server-token",
    repository: "waelkamira/FarmVsMonsters",
    branch: "studio/assets",
    expectedSha: "f".repeat(40),
    config: configWithChangedBackground,
    fetchImpl
  });
  assert.equal(putCalls, 1);
  assert.equal(readCalls, 2);
  assert.deepEqual(result.config, configWithChangedBackground);
  assert.equal(result.sha, "1".repeat(40));
  assert.equal(result.commitSha, "2".repeat(40));
});

test("GitHub stage store keeps a verified save successful when commit metadata cannot be fetched", async () => {
  let putCalls = 0;
  let readCalls = 0;
  const fetchImpl = async (url, options = {}) => {
    if (options.method === "PUT") {
      putCalls += 1;
      throw new TypeError("connection closed before response");
    }
    if (url.includes("/commits?")) return { status: 503, ok: false, json: async () => ({}) };
    readCalls += 1;
    return readCalls === 1
      ? fileResponse(validConfig, "f".repeat(40))
      : fileResponse(configWithChangedBackground, "1".repeat(40));
  };
  const result = await writeStageEncounterGitHub({
    token: "server-token",
    repository: "waelkamira/FarmVsMonsters",
    branch: "studio/assets",
    expectedSha: "f".repeat(40),
    config: configWithChangedBackground,
    fetchImpl
  });
  assert.equal(putCalls, 1);
  assert.equal(result.sha, "1".repeat(40));
  assert.equal(result.commitSha, null);
  assert.equal(result.commitInfoUnavailable, true);
});

test("GitHub stage store does not retry an ambiguous write after a concurrent different update", async () => {
  let putCalls = 0;
  let readCalls = 0;
  const concurrentConfig = {
    ...validConfig,
    stages: { 1: { ...validConfig.stages[1], background: "/assets/backgrounds/forest.svg" } }
  };
  const fetchImpl = async (url, options = {}) => {
    if (options.method === "PUT") {
      putCalls += 1;
      throw new TypeError("connection closed before response");
    }
    readCalls += 1;
    return readCalls === 1
      ? fileResponse(validConfig, "f".repeat(40))
      : fileResponse(concurrentConfig, "3".repeat(40));
  };
  await assert.rejects(
    () => writeStageEncounterGitHub({
      token: "server-token",
      repository: "waelkamira/FarmVsMonsters",
      branch: "studio/assets",
      expectedSha: "f".repeat(40),
      config: configWithChangedBackground,
      fetchImpl
    }),
    error => error.code === "STUDIO_WRITE_CONFLICT"
  );
  assert.equal(putCalls, 1);
  assert.equal(readCalls, 2);
});

test("GitHub stage store reports an unverifiable ambiguous write without retrying", async () => {
  let putCalls = 0;
  let readCalls = 0;
  const fetchImpl = async (url, options = {}) => {
    if (options.method === "PUT") {
      putCalls += 1;
      throw new TypeError("connection closed before response");
    }
    readCalls += 1;
    if (readCalls === 1) return fileResponse(validConfig, "f".repeat(40));
    return { status: 503, ok: false, json: async () => ({}) };
  };
  await assert.rejects(
    () => writeStageEncounterGitHub({
      token: "server-token",
      repository: "waelkamira/FarmVsMonsters",
      branch: "studio/assets",
      expectedSha: "f".repeat(40),
      config: configWithChangedBackground,
      fetchImpl
    }),
    error => error.code === "STUDIO_WRITE_UNVERIFIED" && /could not be verified/.test(error.message)
  );
  assert.equal(putCalls, 1);
  assert.equal(readCalls, 2);
});
