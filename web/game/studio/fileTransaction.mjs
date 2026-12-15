import { readFile, unlink, mkdir, rm, rmdir } from "node:fs/promises";
import { atomicWriteFile } from "./atomicFile.mjs";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";

const hashBytes = (value) => createHash("sha256").update(value).digest("hex");

async function readSnapshot(filePath, fsOps) {
  try { return await fsOps.readFile(filePath); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

/**
 * A rollback-capable local file transaction. Expected hashes cover all inputs
 * used to prepare the plan; mutation snapshots are durably backed up first.
 */
export async function withFileTransaction({
  mutationPaths, expectedFingerprints = {}, backupRoot, transactionId = randomUUID(), operation,
  fsOps = { readFile, unlink, mkdir, rm, atomicWriteFile }
}) {
  if (!Array.isArray(mutationPaths) || typeof operation !== "function" || !backupRoot) throw new TypeError("Mutation paths, backup root, and operation are required.");
  const base = path.resolve(backupRoot);
  // A compact committed-ID ledger prevents transaction replay without keeping
  // a committed journal or backup directory under the recovery root. The ledger
  // is intentionally append-only and is not trimmed: dropping an old ID would
  // allow a previously committed transaction ID to be replayed.
  const committedLedgerPath = path.join(path.dirname(base), ".studio-deletion-committed.json");
  const requestedPaths = [...new Set(mutationPaths.map((item) => path.resolve(item)))];
  const paths = [...new Set([...requestedPaths, committedLedgerPath])];
  const mutationSet = new Set(paths);
  const expected = expectedFingerprints instanceof Map ? [...expectedFingerprints] : Object.entries(expectedFingerprints);
  const snapshots = new Map();
  const stale = (filePath, expectedHash, actualHash) => Object.assign(new Error("Deletion plan is stale because a source file changed: " + filePath), {
    code: "STUDIO_DELETE_PLAN_STALE", filePath, expectedHash, actualHash
  });
  for (const [filePath, expectedHash] of expected) {
    const bytes = await readSnapshot(path.resolve(filePath), fsOps);
    const actualHash = bytes === null ? null : hashBytes(bytes);
    if (actualHash !== expectedHash) throw stale(filePath, expectedHash, actualHash);
    if (mutationSet.has(path.resolve(filePath))) snapshots.set(path.resolve(filePath), bytes);
  }
  for (const filePath of paths) if (!snapshots.has(filePath)) snapshots.set(filePath, await readSnapshot(filePath, fsOps));

  const committedLedgerBytes = snapshots.get(committedLedgerPath);
  let committedLedger = { version: 1, transactionIds: [] };
  if (committedLedgerBytes !== null) {
    try {
      const parsed = JSON.parse(committedLedgerBytes.toString("utf8"));
      if (parsed?.version !== 1 || !Array.isArray(parsed.transactionIds)) throw new Error("Committed transaction ledger is invalid.");
      committedLedger = parsed;
    } catch (error) {
      error.code ||= "STUDIO_TRANSACTION_LEDGER_INVALID";
      throw error;
    }
  }
  if (committedLedger.transactionIds.includes(transactionId)) {
    throw Object.assign(new Error("Transaction ID has already been committed."), { code: "EEXIST" });
  }
  const backupDir = path.join(base, transactionId);
  await fsOps.mkdir(base, { recursive: true });
  await fsOps.mkdir(backupDir, { recursive: false });
  const journalPath = path.join(backupDir, "transaction.json");
  const entries = [...snapshots.entries()].map(([targetPath, bytes], index) => ({
    targetPath, existed: bytes !== null, sha256: bytes === null ? null : hashBytes(bytes),
    backupFile: bytes === null ? null : `${String(index).padStart(4, "0")}.backup`
  }));
  let backupComplete = false;
  try {
    for (const [index, [, bytes]] of [...snapshots.entries()].entries()) {
      if (bytes !== null) await fsOps.atomicWriteFile(path.join(backupDir, `${String(index).padStart(4, "0")}.backup`), bytes);
    }
    await fsOps.atomicWriteFile(journalPath, JSON.stringify({ transactionId, status: "prepared", createdAt: new Date().toISOString(), files: entries }, null, 2) + "\n");
    backupComplete = true;
  } catch (error) {
    await fsOps.rm(backupDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }

  try {
    const result = await operation({ transactionId, backupDir, snapshots: new Map(snapshots) });
    for (const [filePath, expectedHash] of expected) {
      const resolved = path.resolve(filePath);
      if (mutationSet.has(resolved)) continue;
      const bytes = await readSnapshot(resolved, fsOps);
      const actualHash = bytes === null ? null : hashBytes(bytes);
      if (actualHash !== expectedHash) throw stale(filePath, expectedHash, actualHash);
    }
    await fsOps.atomicWriteFile(journalPath, JSON.stringify({ transactionId, status: "committed", committedAt: new Date().toISOString(), files: entries }, null, 2) + "\n");
    committedLedger = {
      ...committedLedger,
      transactionIds: [...committedLedger.transactionIds, transactionId]
    };
    try {
      await fsOps.atomicWriteFile(committedLedgerPath, JSON.stringify(committedLedger, null, 2) + "\n");
    } catch (backupCleanupError) {
      // The committed journal itself remains as a replay guard if the compact
      // ledger cannot be persisted; leave recovery material for safe cleanup.
      return { result, transactionId, backupDir, backedUpFiles: requestedPaths.length, backupCleanupError };
    }
    let backupCleanupError = null;
    try {
      await fsOps.rm(backupDir, { recursive: true, force: true });
      try {
        await (fsOps.rmdir || rmdir)(base);
      } catch (cleanupError) {
        if (cleanupError.code !== "ENOENT" && cleanupError.code !== "ENOTEMPTY" && cleanupError.code !== "EEXIST") throw cleanupError;
      }
    } catch (cleanupError) {
      backupCleanupError = cleanupError;
    }
    return { result, transactionId, backupDir, backedUpFiles: requestedPaths.length, backupCleanupError };
  } catch (error) {
    const rollbackErrors = [];
    for (const [filePath, bytes] of [...snapshots.entries()].reverse()) {
      try {
        if (bytes === null) await fsOps.unlink(filePath).catch((restoreError) => { if (restoreError.code !== "ENOENT") throw restoreError; });
        else {
          // A file the operation never changed (for example one whose unlink
          // failed because it is locked) needs no restoration. Rewriting it
          // could fail for the same reason and falsely report a failed rollback.
          // If reading fails, do not assume the file is unchanged: attempt the
          // restore and preserve the error if the filesystem refuses it.
          const current = await readSnapshot(filePath, fsOps).catch(() => undefined);
          if (current && hashBytes(current) === hashBytes(bytes)) continue;
          await fsOps.atomicWriteFile(filePath, bytes);
        }
      } catch (restoreError) { rollbackErrors.push(restoreError); }
    }
    if (rollbackErrors.length) {
      error.rollbackErrors = rollbackErrors;
      error.recoveryBackupDir = backupDir;
      await fsOps.atomicWriteFile(journalPath, JSON.stringify({ transactionId, status: "rollback-failed", files: entries, errors: rollbackErrors.map((item) => item.message) }, null, 2) + "\n").catch(() => {});
    } else if (backupComplete) {
      await fsOps.rm(backupDir, { recursive: true, force: true }).catch((cleanupError) => { error.backupCleanupError = cleanupError; });
      try {
        await (fsOps.rmdir || rmdir)(base);
      } catch (cleanupError) {
        if (cleanupError.code !== "ENOENT" && cleanupError.code !== "ENOTEMPTY" && cleanupError.code !== "EEXIST") {
          error.backupCleanupError ||= cleanupError;
        }
      }
    }
    throw error;
  }
}

/**
 * Roll back a multi-file local mutation if any step fails. Snapshots are kept
 * in memory before the first write; restoration uses atomic replacement.
 */
export async function withFileRollback(filePaths, operation, fsOps = { readFile, unlink, atomicWriteFile }) {
  const paths = [...new Set(filePaths)];
  const snapshots = new Map();
  for (const filePath of paths) {
    try { snapshots.set(filePath, await fsOps.readFile(filePath)); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      snapshots.set(filePath, null);
    }
  }
  try {
    return await operation();
  } catch (error) {
    const rollbackErrors = [];
    for (const [filePath, snapshot] of [...snapshots.entries()].reverse()) {
      try {
        if (snapshot === null) {
          try { await fsOps.unlink(filePath); } catch (restoreError) { if (restoreError.code !== "ENOENT") throw restoreError; }
        } else {
          // Skip files the failed operation never changed; rewriting them could
          // fail for the same reason and falsely report a failed rollback.
          // An unreadable file is not proof of equality, so restoration is
          // still attempted and any failure remains visible on the error.
          const current = await fsOps.readFile(filePath).catch(() => undefined);
          if (current && hashBytes(current) === hashBytes(snapshot)) continue;
          await fsOps.atomicWriteFile(filePath, snapshot);
        }
      } catch (restoreError) { rollbackErrors.push(restoreError); }
    }
    if (rollbackErrors.length) error.rollbackErrors = rollbackErrors;
    throw error;
  }
}
