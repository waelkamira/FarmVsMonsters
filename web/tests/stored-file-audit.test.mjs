import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { auditStudioStoredFiles } from "../game/studio/storedFileAudit.mjs";

test("shared stored-file audit checks present and missing local files, including encoded paths", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "fvm-stored-audit-"));
  const file = path.join(cwd, "public", "assets", "plants", "thorn leaf.png");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, "image bytes");
  try {
    const statuses = await auditStudioStoredFiles([
      { path: "/assets/plants/thorn%20leaf.png" },
      { path: "/assets/plants/missing.png" }
    ], { driver: "local", cwd });
    assert.equal(statuses["/assets/plants/thorn%20leaf.png"], "present");
    assert.equal(statuses["/assets/plants/missing.png"], "missing");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("shared stored-file audit verifies GitHub blob paths and treats truncated trees as unknown", async () => {
  const calls = [];
  const statuses = await auditStudioStoredFiles([
    { path: "/assets/plants/thorn.png" },
    { path: "/assets/plants/missing.png" }
  ], {
    driver: "github",
    token: "test-token",
    fetchImpl: async (url) => {
      calls.push(url);
      return {
        ok: true,
        json: async () => ({
          truncated: false,
          tree: [{ type: "blob", path: "web/public/assets/plants/thorn.png" }]
        })
      };
    }
  });
  assert.equal(statuses["/assets/plants/thorn.png"], "present");
  assert.equal(statuses["/assets/plants/missing.png"], "missing");
  assert.match(calls[0], /git\/trees\/studio%2Fassets\?recursive=1/);

  const unknown = await auditStudioStoredFiles([{ path: "/assets/plants/thorn.png" }], {
    driver: "github",
    token: "test-token",
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ truncated: true, tree: [] })
    })
  });
  assert.equal(unknown["/assets/plants/thorn.png"], "unknown");
});
