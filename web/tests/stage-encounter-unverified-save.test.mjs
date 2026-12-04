import test from "node:test";
import assert from "node:assert/strict";
import { requestStageEncounterSave, reconcileUnverifiedStageSave, stageEncounterWriteError, STUDIO_WRITE_UNVERIFIED } from "../game/studio/stageEncounterSave.mjs";

const config = {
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

const response = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body
});

test("the API preserves an unverified write code and returns an actionable non-retryable response", () => {
  const result = stageEncounterWriteError(Object.assign(new Error("verify unavailable"), { code: STUDIO_WRITE_UNVERIFIED }));
  assert.equal(result.status, 503);
  assert.equal(result.body.code, STUDIO_WRITE_UNVERIFIED);
  assert.equal(result.body.verificationRequired, true);
  assert.equal(result.body.retryable, false);
  assert.match(result.body.error, /could not be verified.*Reload the remote stage settings/i);
});

test("the Studio save request does not retry when remote verification is unavailable", async () => {
  let calls = 0;
  await assert.rejects(
    () => requestStageEncounterSave(config, "f".repeat(40), async () => {
      calls += 1;
      return response(503, {
        code: STUDIO_WRITE_UNVERIFIED,
        error: "The GitHub save result could not be verified. Reload the remote stage settings before retrying."
      });
    }),
    error => error.code === STUDIO_WRITE_UNVERIFIED && /could not be verified/.test(error.message)
  );
  assert.equal(calls, 1);
});

test("a transport failure is treated as unverified and is never retried", async () => {
  let calls = 0;
  await assert.rejects(
    () => requestStageEncounterSave(config, "f".repeat(40), async () => {
      calls += 1;
      throw new TypeError("connection closed");
    }),
    error => error.code === STUDIO_WRITE_UNVERIFIED
  );
  assert.equal(calls, 1);
});

test("a server response with a confirmed failure code is not mislabeled as unverified", async () => {
  await assert.rejects(
    () => requestStageEncounterSave(config, "f".repeat(40), async () => response(502, {
      code: "STAGE_SYNC_FAILED",
      error: "Could not synchronize stage settings."
    })),
    error => error.code === "STAGE_SYNC_FAILED" && error.code !== STUDIO_WRITE_UNVERIFIED
  );
});

test("remote reconciliation confirms matching saves and preserves differing drafts with the fresh SHA", () => {
  const reorderedRemote = {
    stages: { 1: { ...config.stages[1] } },
    version: 1,
    sha: "a".repeat(40)
  };
  const confirmed = reconcileUnverifiedStageSave(reorderedRemote, config);
  assert.equal(confirmed.matches, true);
  assert.equal(confirmed.sha, "a".repeat(40));
  assert.equal(confirmed.config, reorderedRemote);

  const draft = {
    ...config,
    stages: { 1: { ...config.stages[1], background: "/assets/backgrounds/desert.svg" } }
  };
  const differing = reconcileUnverifiedStageSave(reorderedRemote, draft);
  assert.equal(differing.matches, false);
  assert.equal(differing.config, draft);
  assert.equal(differing.sha, "a".repeat(40));
});

test("a user retry after reconciliation submits only the freshly read SHA", async () => {
  const remote = { ...config, sha: "a".repeat(40) };
  const draft = { ...config, stages: { 1: { ...config.stages[1], background: "/assets/backgrounds/desert.svg" } } };
  const reconciled = reconcileUnverifiedStageSave(remote, draft);
  const submittedShas = [];
  const result = await requestStageEncounterSave(reconciled.config, reconciled.sha, async (_url, options) => {
    submittedShas.push(JSON.parse(options.body).sha);
    return response(200, {
      ...remote,
      config: draft,
      sha: "b".repeat(40),
      storage: "github"
    });
  });
  assert.deepEqual(submittedShas, ["a".repeat(40)]);
  assert.equal(result.sha, "b".repeat(40));
});
