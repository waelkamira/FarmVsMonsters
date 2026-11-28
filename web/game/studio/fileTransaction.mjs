import { readFile, unlink } from "node:fs/promises";
import { atomicWriteFile } from "./atomicFile.mjs";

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
          await fsOps.atomicWriteFile(filePath, snapshot);
        }
      } catch (restoreError) { rollbackErrors.push(restoreError); }
    }
    if (rollbackErrors.length) error.rollbackErrors = rollbackErrors;
    throw error;
  }
}
