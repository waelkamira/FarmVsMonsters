import { execFileSync } from "node:child_process";

export function readGitJsonAt(ref, file, fallback = null, cwd = process.cwd()) {
  try {
    const content = execFileSync("git", ["show", ref + ":" + file], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    });
    return JSON.parse(content);
  } catch (error) {
    const detail = String(error.stderr || error.message || error);
    const missingPath = detail.includes("fatal: path '") &&
      (detail.includes(" does not exist in '") || detail.includes(" exists on disk, but not in '"));
    if (fallback !== null && missingPath) return fallback;
    throw new Error("Could not read " + file + " at " + ref + ": " + detail);
  }
}
