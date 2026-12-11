import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, open, readFile, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readLocalJsonSnapshot, writeLocalJsonAtomically, withLocalStudioStateLock } from "../game/studio/localJsonStore.mjs";

async function withTempJson(run) {
  const directory = await mkdtemp(path.join(tmpdir(), "fvm-studio-json-"));
  const target = path.join(directory, "stageEncounterConfig.json");
  try {
    await run({ directory, target });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("local JSON snapshot returns the fallback and null hash when the file is absent", async () => {
  await withTempJson(async ({ target }) => {
    const snapshot = await readLocalJsonSnapshot(target, { version: 1, stages: {} });
    assert.deepEqual(snapshot.value, { version: 1, stages: {} });
    assert.equal(snapshot.sha, null);
  });
});

test("local JSON writes require the exact snapshot hash and preserve newer content", async () => {
  await withTempJson(async ({ target }) => {
    const initial = await readLocalJsonSnapshot(target, { stages: {} });
    const firstSha = await writeLocalJsonAtomically(target, { stages: { "1": { monsters: [] } } }, initial.sha);
    await assert.rejects(
      writeLocalJsonAtomically(target, { stages: { "1": { monsters: [{ id: "stale" }] } } }, initial.sha),
      (error) => error.code === "STUDIO_WRITE_CONFLICT"
    );
    const saved = await readLocalJsonSnapshot(target, {});
    assert.equal(saved.sha, firstSha);
    assert.deepEqual(saved.value, { stages: { "1": { monsters: [] } } });
  });
});

test("local JSON atomically replaces an existing file when its current hash is supplied", async () => {
  await withTempJson(async ({ target }) => {
    const initial = await readLocalJsonSnapshot(target, {});
    const firstSha = await writeLocalJsonAtomically(target, { revision: 1 }, initial.sha);
    const secondSha = await writeLocalJsonAtomically(target, { revision: 2 }, firstSha);
    assert.notEqual(secondSha, firstSha);
    const saved = await readLocalJsonSnapshot(target, {});
    assert.equal(saved.sha, secondSha);
    assert.deepEqual(saved.value, { revision: 2 });
  });
});

test("concurrent local JSON writes from one snapshot cannot silently overwrite each other", async () => {
  await withTempJson(async ({ target }) => {
    const initial = await readLocalJsonSnapshot(target, { stages: {} });
    const results = await Promise.allSettled([
      writeLocalJsonAtomically(target, { stages: { "1": { note: "writer-a" } } }, initial.sha),
      writeLocalJsonAtomically(target, { stages: { "1": { note: "writer-b" } } }, initial.sha)
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected" && result.reason.code === "STUDIO_WRITE_CONFLICT").length, 1);
    const saved = await readLocalJsonSnapshot(target, {});
    assert.ok(["writer-a", "writer-b"].includes(saved.value.stages["1"].note));
  });
});

test("shared Studio state lock waits for an active mutation and proceeds after it releases", async () => {
  await withTempJson(async ({ directory }) => {
    const lockPath = path.join(directory, ".studio-state.lock");
    const lock = await open(lockPath, "wx");
    const waiting = withLocalStudioStateLock(async () => "acquired", { lockPath, lockWaitMs: 500 });
    await new Promise((resolve) => setTimeout(resolve, 40));
    await lock.close();
    await unlink(lockPath);
    assert.equal(await waiting, "acquired");
  });
});

test("shared Studio state lock still reports a conflict after its bounded wait expires", async () => {
  await withTempJson(async ({ directory }) => {
    const lockPath = path.join(directory, ".studio-state.lock");
    const lock = await open(lockPath, "wx");
    try {
      await assert.rejects(
        withLocalStudioStateLock(async () => "should not run", { lockPath, lockWaitMs: 30 }),
        (error) => error.code === "STUDIO_WRITE_CONFLICT"
      );
    } finally {
      await lock.close();
    }
  });
});

test("shared Studio state lock releases after a failed mutation", async () => {
  await withTempJson(async ({ directory }) => {
    const lockPath = path.join(directory, ".studio-state.lock");
    await assert.rejects(withLocalStudioStateLock(async () => { throw new Error("expected failure"); }, { lockPath }), /expected failure/);
    const lock = await open(lockPath, "wx");
    await lock.close();
  });
});

test("local JSON storage surfaces malformed files instead of replacing them with defaults", async () => {
  await withTempJson(async ({ target }) => {
    await (await open(target, "w")).close();
    await assert.rejects(readLocalJsonSnapshot(target, { stages: {} }), SyntaxError);
    assert.equal(await readFile(target, "utf8"), "");
  });
});
