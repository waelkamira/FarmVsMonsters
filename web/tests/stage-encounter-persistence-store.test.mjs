import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { readLocalJsonSnapshot, writeLocalJsonAtomically } from "../game/studio/localJsonStore.mjs";
import { validateStageEncounterConfig } from "../game/studio/stageEncounterConfig.mjs";

test("stage persistence storage rejects malformed data and stale SHA without replacing saved config", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "fvm-stage-store-"));
  const target = path.join(root, "stageEncounterConfig.json");
  const initial = {
    version: 1,
    stages: { 1: { monsters: [], plants: [], background: "/assets/backgrounds/farm-battlefield-clean.svg", published: false, monstersConfigured: true, plantsConfigured: true } }
  };
  await writeFile(target, JSON.stringify(initial, null, 2) + "\n", "utf8");

  try {
    const before = await readLocalJsonSnapshot(target);
    assert.deepEqual(before.value, initial);
    assert.throws(() => validateStageEncounterConfig(null), /Stage configuration/);
    assert.throws(() => validateStageEncounterConfig({ version: 1, stages: {} }), /at least one stage/);
    assert.equal(JSON.stringify((await readLocalJsonSnapshot(target)).value), JSON.stringify(initial));

    const staleSha = before.sha + "-stale";
    await assert.rejects(
      () => writeLocalJsonAtomically(target, initial, staleSha),
      error => error.code === "STUDIO_WRITE_CONFLICT"
    );

    const updated = validateStageEncounterConfig({
      version: 1,
      stages: { 1: { monsters: [], plants: [], background: "/assets/backgrounds/farm-battlefield-clean.svg", published: true, monstersConfigured: true, plantsConfigured: true } }
    });
    const latest = await readLocalJsonSnapshot(target);
    await writeLocalJsonAtomically(target, updated, latest.sha);

    const restored = await readLocalJsonSnapshot(target);
    assert.equal(restored.value.stages["1"].published, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
