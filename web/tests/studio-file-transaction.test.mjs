import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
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

test("transaction keeps durable recovery copies after a successful commit", async (t) => {
  const { registry, asset, source, backupRoot } = await setup(t);
  const registryBefore = await readFile(registry);
  const assetBefore = await readFile(asset);
  const result = await withFileTransaction({
    mutationPaths: [registry, asset],
    expectedFingerprints: { [registry]: digest(registryBefore), [asset]: digest(assetBefore), [source]: digest(await readFile(source)) },
    backupRoot, transactionId: "committed-case", atomicWriteFile,
    operation: async () => { await unlink(asset); await atomicWriteFile(registry, "committed-registry"); }
  });
  assert.equal(result.backedUpFiles, 2);
  assert.deepEqual(await readFile(path.join(result.backupDir, "0000.backup")), registryBefore);
  assert.deepEqual(await readFile(path.join(result.backupDir, "0001.backup")), assetBefore);
  assert.equal(JSON.parse(await readFile(path.join(result.backupDir, "transaction.json"), "utf8")).status, "committed");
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

test("transaction IDs cannot be replayed into an existing recovery journal", async (t) => {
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
