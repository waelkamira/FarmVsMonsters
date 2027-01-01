import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readGitJsonAt } from "../game/studio/gitJsonAt.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

test("release conflict reader uses the empty-grid fallback when the base commit predates the grid file", () => {
  const cwd = mkdtempSync(join(tmpdir(), "fvm-release-git-json-"));
  try {
    git(cwd, "init", "-q");
    git(cwd, "config", "user.name", "FarmVsMonsters test");
    git(cwd, "config", "user.email", "fvm-test@example.invalid");
    writeFileSync(join(cwd, "stage.json"), JSON.stringify({ version: 1, stages: { "1": { published: false } } }));
    git(cwd, "add", "stage.json");
    git(cwd, "commit", "-qm", "base without battle grid");
    const baseSha = git(cwd, "rev-parse", "HEAD");

    const fallback = { version: 1, stages: {} };
    assert.deepEqual(readGitJsonAt(baseSha, "battleGridLayouts.json", fallback, cwd), fallback);
    assert.deepEqual(readGitJsonAt(baseSha, "stage.json", null, cwd), { version: 1, stages: { "1": { published: false } } });
    assert.throws(() => readGitJsonAt(baseSha, "unexpected.json", null, cwd), /Could not read unexpected.json/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
