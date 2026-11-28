import { mkdir, writeFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

/**
 * Replace a file atomically. The temporary file is created beside the target so
 * rename stays on the same filesystem; a failed write never truncates the target.
 * fsOps is injectable to exercise failure paths without touching real files.
 */
export async function atomicWriteFile(target, content, fsOps = { mkdir, writeFile, rename, unlink }) {
  const directory = path.dirname(target);
  await fsOps.mkdir(directory, { recursive: true });
  const temporary = path.join(directory, "." + path.basename(target) + ".tmp-" + process.pid + "-" + randomUUID());
  try {
    await fsOps.writeFile(temporary, content, { ...(typeof content === "string" ? { encoding: "utf8" } : {}), flag: "wx" });
    await fsOps.rename(temporary, target);
  } catch (error) {
    try { await fsOps.unlink(temporary); } catch {}
    throw error;
  }
}
