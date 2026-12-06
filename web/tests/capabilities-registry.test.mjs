import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { buildCapabilities, normalizeGeneratedText, renderCapabilities } from "../scripts/generate-capabilities.mjs";

const registryPath = resolve(dirname(fileURLToPath(import.meta.url)), "../game/studio/capabilities.json");

test("generated capability registry matches live registration sources", async () => {
  const committed = await readFile(registryPath, "utf8");
  assert.equal(normalizeGeneratedText(committed), normalizeGeneratedText(renderCapabilities()));
  assert.equal(renderCapabilities(), renderCapabilities(), "capability generation is deterministic");
});

test("every registered capability starts declared and carries source evidence", () => {
  const registry = buildCapabilities();
  assert.equal(registry.policy.productionRequires, "verified");
  assert.deepEqual(registry.policy.statusOrder, ["declared", "validated", "implemented", "verified"]);
  assert.ok(registry.capabilities.length > 0);
  const ids = new Set();
  for (const capability of registry.capabilities) {
    assert.ok(!ids.has(capability.id), "duplicate id " + capability.id);
    ids.add(capability.id);
    assert.equal(capability.status, "declared");
    assert.match(capability.id, /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
    assert.ok(capability.key);
    assert.ok(capability.source.path);
    assert.ok(capability.source.export);
  }
  for (const id of [
    "plant.behavior.projectile",
    "monster.event.spawn",
    "cutout.curve.keyframes",
    "cutout.easing.stepped",
    "cutout.rig-part.helical-cone",
    "effect.trigger.hit",
    "engine.phaser-compatibility"
  ]) assert.ok(ids.has(id), "missing capability " + id);
});
