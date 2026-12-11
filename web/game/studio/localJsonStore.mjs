import { mkdir, open, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { assertExpectedContentSha } from "./registryConcurrency.mjs";

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function conflict(message) {
  const error = new Error(message);
  error.code = "STUDIO_WRITE_CONFLICT";
  return error;
}

async function acquireExclusiveLock(lockPath, staleLockMs, message, options = {}) {
  const waitMs = Number.isFinite(options.lockWaitMs) ? Math.max(0, options.lockWaitMs) : 0;
  const deadline = Date.now() + waitMs;

  while (true) {
    try {
      return await open(lockPath, "wx");
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }

    const lockStat = await stat(lockPath).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
    if (lockStat && Date.now() - lockStat.mtimeMs > staleLockMs) {
      let ownerPid = null;
      try {
        ownerPid = Number(JSON.parse(await readFile(lockPath, "utf8")).pid);
      } catch {
        // A malformed old lock can be reclaimed after the stale threshold.
      }
      let ownerAlive = false;
      if (Number.isInteger(ownerPid) && ownerPid > 0) {
        try {
          process.kill(ownerPid, 0);
          ownerAlive = true;
        } catch (error) {
          ownerAlive = error.code !== "ESRCH";
        }
      }
      if (!ownerAlive) {
        const stalePath = lockPath + ".stale-" + randomUUID();
        try {
          await rename(lockPath, stalePath);
          await unlink(stalePath).catch(() => {});
          continue;
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
      }
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) throw conflict(message);
    await new Promise((resolve) => setTimeout(resolve, Math.min(50, remaining)));
  }
}
async function writeLockMetadata(handle) {
  await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
  await handle.sync();
}

function staleLockDuration(options = {}) {
  return Number.isFinite(options.staleLockMs) ? Math.max(60_000, options.staleLockMs) : 10 * 60 * 1000;
}

export async function readLocalJsonSnapshot(targetPath, fallbackValue) {
  try {
    const raw = await readFile(targetPath, "utf8");
    return { value: JSON.parse(raw), sha: digest(raw) };
  } catch (error) {
    if (error.code === "ENOENT") {
      const fallback = fallbackValue === undefined ? null : JSON.parse(JSON.stringify(fallbackValue));
      return { value: fallback, sha: null };
    }
    throw error;
  }
}

export async function writeLocalJsonAtomically(targetPath, value, expectedSha, options = {}) {
  if (expectedSha === undefined) throw new TypeError("Expected local JSON content hash is required.");
  const lockPath = options.lockPath || targetPath + ".lock";
  const message = options.conflictMessage || "تغيرت بيانات Studio المحلية أثناء الحفظ. أعد تحميل الصفحة ثم حاول مجدداً.";
  await mkdir(path.dirname(targetPath), { recursive: true });

  const lockHandle = await acquireExclusiveLock(lockPath, staleLockDuration(options), message, options);
  const temporaryPath = targetPath + ".tmp-" + randomUUID();
  try {
    await writeLockMetadata(lockHandle);
    let currentRaw = null;
    try {
      currentRaw = await readFile(targetPath, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    assertExpectedContentSha(expectedSha, currentRaw === null ? null : digest(currentRaw));

    const serialized = JSON.stringify(value, null, 2) + "\n";
    await writeFile(temporaryPath, serialized, { encoding: "utf8", flag: "wx" });
    await rename(temporaryPath, targetPath);
    return digest(serialized);
  } finally {
    await unlink(temporaryPath).catch(() => {});
    await lockHandle.close().catch(() => {});
    await unlink(lockPath).catch(() => {});
  }
}

export async function withLocalStudioStateLock(operation, options = {}) {
  const lockPath = options.lockPath || path.join(process.cwd(), "game/data/.studio-state.lock");
  const message = options.conflictMessage || "بيانات Studio المحلية قيد التعديل من عملية أخرى. أعد المحاولة بعد انتهاء العملية الحالية.";
  await mkdir(path.dirname(lockPath), { recursive: true });
  const lockHandle = await acquireExclusiveLock(lockPath, staleLockDuration(options), message, { ...options, lockWaitMs: options.lockWaitMs ?? 15_000 });
  try {
    await writeLockMetadata(lockHandle);
    return await operation();
  } finally {
    await lockHandle.close().catch(() => {});
    await unlink(lockPath).catch(() => {});
  }
}
