import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { withFileTransaction } from "../game/studio/fileTransaction.mjs";
import { atomicWriteFile } from "../game/studio/atomicFile.mjs";

const digest = (value) => createHash("sha256").update(value).digest("hex");

async function setup(t) {
  const root = await mkdtemp(path.join(process.cwd(), ".test-tmp-transaction-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const registry = path.join(root, "registry.json");
  const asset = path.join(root, "public", "plants", "owned.png");
  const source = path.join(root, "rules.mjs");
  await mkdir(path.dirname(asset), { recursive: true });
  await writeFile(registry, "original-registry");
  await writeFile(asset, Buffer.from([1, 2, 3, 4]));
  await writeFile(source, "export const plant = 'oak';\n");
  return { root, registry, asset, source, backupRoot: path.join(root, ".studio-deletion-recovery") };
}

test("file transaction rolls back every changed file after a mid-transaction failure", async (t) => {
  const { root, registry, asset, source, backupRoot } = await setup(t);
  const registryBefore = await readFile(registry);
  const assetBefore = await readFile(asset);
  await assert.rejects(withFileTransaction({
    mutationPaths: [registry, asset],
    expectedFingerprints: { [registry]: digest(registryBefore), [asset]: digest(assetBefore), [source]: digest(await readFile(source)) },
    backupRoot, transactionId: "rollback-case", atomicWriteFile,
    operation: async () => {
      await unlink(asset);
      await atomicWriteFile(registry, "partial-registry");
      throw new Error("injected failure after first file mutation");
    }
  }), /injected failure/);
  assert.deepEqual(await readFile(registry), registryBefore);
  assert.deepEqual(await readFile(asset), assetBefore);
  await assert.rejects(readFile(path.join(backupRoot, "rollback-case")), { code: "ENOENT" });
  assert.ok(root);
});

test("transaction rejects stale source hashes before the first mutation", async (t) => {
  const { registry, asset, source, backupRoot } = await setup(t);
  const registryBefore = await readFile(registry);
  await writeFile(source, "changed after plan\n");
  let called = false;
  await assert.rejects(withFileTransaction({
    mutationPaths: [registry, asset],
    expectedFingerprints: { [registry]: digest(registryBefore), [source]: digest("export const plant = 'oak';\n") },
    backupRoot, transactionId: "stale-case", atomicWriteFile,
    operation: async () => { called = true; }
  }), { code: "STUDIO_DELETE_PLAN_STALE" });
  assert.equal(called, false);
  assert.deepEqual(await readFile(registry), registryBefore);
  assert.deepEqual(await readFile(asset), Buffer.from([1, 2, 3, 4]));
});

test("successful transaction removes recovery folders and persists a committed replay guard", async (t) => {
  const { root, registry, asset, source, backupRoot } = await setup(t);
  const registryBefore = await readFile(registry);
  const assetBefore = await readFile(asset);
  const result = await withFileTransaction({
    mutationPaths: [registry, asset],
    expectedFingerprints: { [registry]: digest(registryBefore), [asset]: digest(assetBefore), [source]: digest(await readFile(source)) },
    backupRoot, transactionId: "committed-case", atomicWriteFile,
    operation: async () => { await unlink(asset); await atomicWriteFile(registry, "committed-registry"); }
  });
  assert.equal(result.backedUpFiles, 2);
  assert.equal(await readFile(registry, "utf8"), "committed-registry");
  await assert.rejects(access(path.join(result.backupDir, "0000.backup")), { code: "ENOENT" });
  await assert.rejects(access(result.backupDir), { code: "ENOENT" });
  await assert.rejects(access(backupRoot), { code: "ENOENT" });
  const ledger = JSON.parse(await readFile(path.join(root, ".studio-deletion-committed.json"), "utf8"));
  assert.ok(ledger.transactionIds.includes("committed-case"));
});

test("failed rollback retains a recovery journal marked rollback-failed", async (t) => {
  const { registry, asset, source, backupRoot } = await setup(t);
  const registryBefore = await readFile(registry);
  const assetBefore = await readFile(asset);
  const fsOps = {
    readFile,
    unlink,
    mkdir,
    rm,
    atomicWriteFile: async (target, bytes) => {
      if (target === asset && Buffer.from(bytes).equals(assetBefore)) {
        throw new Error("injected restore failure");
      }
      return atomicWriteFile(target, bytes);
    }
  };
  await assert.rejects(withFileTransaction({
    mutationPaths: [registry, asset],
    expectedFingerprints: { [registry]: digest(registryBefore), [asset]: digest(assetBefore), [source]: digest(await readFile(source)) },
    backupRoot, transactionId: "rollback-failed-case", fsOps,
    operation: async () => {
      await unlink(asset);
      await atomicWriteFile(registry, "partial-registry");
      throw new Error("injected transaction failure");
    }
  }), (error) => {
    assert.match(error.message, /injected transaction failure/);
    assert.equal(error.rollbackErrors.length, 1);
    return true;
  });
  const recoveryDir = path.join(backupRoot, "rollback-failed-case");
  const journal = JSON.parse(await readFile(path.join(recoveryDir, "transaction.json"), "utf8"));
  assert.equal(journal.status, "rollback-failed");
  assert.deepEqual(await readFile(path.join(recoveryDir, "0001.backup")), assetBefore);
});

test("transaction detects source changes during execution and rolls back mutation paths", async (t) => {
  const { registry, asset, source, backupRoot } = await setup(t);
  const registryBefore = await readFile(registry);
  const assetBefore = await readFile(asset);
  await assert.rejects(withFileTransaction({
    mutationPaths: [registry, asset],
    expectedFingerprints: { [registry]: digest(registryBefore), [asset]: digest(assetBefore), [source]: digest(await readFile(source)) },
    backupRoot, transactionId: "mid-change-case", atomicWriteFile,
    operation: async () => { await unlink(asset); await atomicWriteFile(registry, "partial"); await writeFile(source, "changed mid-transaction"); }
  }), { code: "STUDIO_DELETE_PLAN_STALE" });
  assert.deepEqual(await readFile(registry), registryBefore);
  assert.deepEqual(await readFile(asset), assetBefore);
  assert.equal(await readFile(source, "utf8"), "changed mid-transaction");
});

test("transaction IDs cannot be replayed after the committed recovery journal is cleaned", async (t) => {
  const { registry, asset, source, backupRoot } = await setup(t);
  const registryBefore = await readFile(registry);
  const assetBefore = await readFile(asset);
  const args = {
    mutationPaths: [registry, asset],
    expectedFingerprints: { [registry]: digest(registryBefore), [asset]: digest(assetBefore), [source]: digest(await readFile(source)) },
    backupRoot, transactionId: "duplicate-case", atomicWriteFile,
    operation: async () => {}
  };
  await withFileTransaction(args);
  await assert.rejects(withFileTransaction(args), { code: "EEXIST" });
});

test("committed transaction ledger is outside the recovery directory and survives cleanup", async (t) => {
  const { root, registry, asset, backupRoot } = await setup(t);
  const transactionId = "ledger-case";
  await withFileTransaction({
    mutationPaths: [registry, asset],
    backupRoot,
    transactionId,
    operation: async () => {}
  });
  const ledger = JSON.parse(await readFile(path.join(root, ".studio-deletion-committed.json"), "utf8"));
  assert.deepEqual(ledger.transactionIds, [transactionId]);
  await assert.rejects(access(path.join(backupRoot, transactionId)), { code: "ENOENT" });
  await assert.rejects(access(backupRoot), { code: "ENOENT" });
});


test("committed transaction ledger preserves all historical replay IDs without trimming", async (t) => {
  const { root, registry, asset, backupRoot } = await setup(t);
  const historicalIds = Array.from({ length: 1001 }, (_, index) => `historical-${index}`);
  await writeFile(path.join(root, ".studio-deletion-committed.json"), JSON.stringify({ version: 1, transactionIds: historicalIds }));
  await withFileTransaction({
    mutationPaths: [registry, asset],
    backupRoot,
    transactionId: "new-commit-after-history",
    operation: async () => {}
  });
  const ledger = JSON.parse(await readFile(path.join(root, ".studio-deletion-committed.json"), "utf8"));
  assert.deepEqual(ledger.transactionIds, [...historicalIds, "new-commit-after-history"]);
  await assert.rejects(withFileTransaction({
    mutationPaths: [registry, asset], backupRoot, transactionId: "historical-0",
    operation: async () => {}
  }), { code: "EEXIST" });
});
