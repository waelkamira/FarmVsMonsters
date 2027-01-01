import { execFileSync } from "node:child_process";

const MISSING_GIT_PATH_PATTERNS = [
  /does not exist in ['\"]?[^'\"\\n]+['\"]?$/i,
  /exists on disk, but not in ['\"]?[^'\"\\n]+['\"]?$/i,
  /path ['\"][^'\"]+['\"] does not exist in/i
];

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
    const missingPath = MISSING_GIT_PATH_PATTERNS.some(pattern => pattern.test(detail));
    if (fallback !== null && missingPath) return fallback;
    throw new Error("Could not read " + file + " at " + ref + ": " + detail);
  }
}
