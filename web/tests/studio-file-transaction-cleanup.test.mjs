import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { withFileTransaction } from "../game/studio/fileTransaction.mjs";
import { atomicWriteFile } from "../game/studio/atomicFile.mjs";

test("injected mid-transaction failure with successful rollback removes the entire recovery directory", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-transaction-clean-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const registry = path.join(root, "registry.json");
  const asset = path.join(root, "asset.png");
  const backupRoot = path.join(root, ".studio-deletion-recovery");
  const registryBefore = Buffer.from("original");
  const assetBefore = Buffer.from("asset-bytes");
  await writeFile(registry, registryBefore);
  await writeFile(asset, assetBefore);
  const fsOps = { readFile, unlink, mkdir, rm, atomicWriteFile };
  await assert.rejects(withFileTransaction({
    mutationPaths: [registry, asset],
    backupRoot,
    transactionId: "successful-rollback",
    fsOps,
    operation: async () => {
      await unlink(asset);
      await atomicWriteFile(registry, "partially-written");
      throw new Error("injected failure after writes");
    }
  }), /injected failure after writes/);
  assert.deepEqual(await readFile(registry), registryBefore);
  assert.deepEqual(await readFile(asset), assetBefore);
  await assert.rejects(access(backupRoot), { code: "ENOENT" });
});

test("successful transaction removes its transaction directory and empty recovery root", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-transaction-commit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const registry = path.join(root, "registry.json");
  const backupRoot = path.join(root, ".studio-deletion-recovery");
  await writeFile(registry, "before");
  const result = await withFileTransaction({
    mutationPaths: [registry],
    backupRoot,
    transactionId: "successful-commit",
    operation: async () => writeFile(registry, "after")
  });
  assert.equal(result.backupCleanupError, null);
  assert.equal(await readFile(registry, "utf8"), "after");
  await assert.rejects(access(path.join(backupRoot, "successful-commit")), { code: "ENOENT" });
  await assert.rejects(access(backupRoot), { code: "ENOENT" });
});


test("web gitignore excludes the committed transaction ledger", async () => {
  const gitignore = await readFile(new URL("../.gitignore", import.meta.url), "utf8");
  assert.ok(gitignore.split(/\\r?\\n/).includes(".studio-deletion-committed.json"));
});
