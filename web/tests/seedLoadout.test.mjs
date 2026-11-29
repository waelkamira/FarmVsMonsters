import test from "node:test";
import assert from "node:assert/strict";
import { MAX_SEED_PACKETS, normalizeSeedLoadout } from "../game/rules/seedLoadout.mjs";

test("seed loadouts accept only available Studio plant IDs", () => {
  assert.deepEqual(
    normalizeSeedLoadout(["studio-a", "studio-a", "legacy-radish", "studio-b"], ["studio-a", "studio-b"]),
    ["studio-a", "studio-b"]
  );
});

test("seed loadouts do not invent starter plants when the Studio catalog is empty", () => {
  assert.deepEqual(normalizeSeedLoadout(["mushroom", "radish"], []), []);
});

test("seed loadouts are limited by the seed tray capacity", () => {
  const available = Array.from({ length: 10 }, (_, index) => "studio-plant-" + index);
  const selected = normalizeSeedLoadout(available, available);
  assert.equal(MAX_SEED_PACKETS, 6);
  assert.equal(selected.length, MAX_SEED_PACKETS);
  assert.deepEqual(selected, available.slice(0, MAX_SEED_PACKETS));
});
