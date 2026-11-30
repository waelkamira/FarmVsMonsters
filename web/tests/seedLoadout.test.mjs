import test from "node:test";
import assert from "node:assert/strict";
import { MAX_SEED_PACKETS, SEED_PACKET_IDS, REQUIRED_STARTER_SEEDS, createDefaultSeedLoadout, normalizeSeedLoadout } from "../game/rules/seedLoadout.mjs";

test("clean-slate loadout has no built-in seed identities", () => {
  assert.deepEqual(SEED_PACKET_IDS, []);
  assert.deepEqual(REQUIRED_STARTER_SEEDS, []);
  assert.deepEqual(createDefaultSeedLoadout([]), []);
});

test("default loadout includes only supplied Studio assets and respects the six-slot limit", () => {
  const studioIds = ["oak", "berry", "frost-flower", "hazel", "sunbud", "bamboo", "extra"];
  const selected = createDefaultSeedLoadout(studioIds);
  assert.deepEqual(selected, studioIds.slice(0, MAX_SEED_PACKETS));
});

test("saved loadouts discard locked, unknown and duplicate IDs", () => {
  assert.deepEqual(
    normalizeSeedLoadout(["oak", "oak", "unknown", "berry"], ["oak", "berry"], ["oak", "berry"]),
    ["oak", "berry"]
  );
});

test("no starter packets are silently reinserted into a Studio-selected loadout", () => {
  assert.deepEqual(normalizeSeedLoadout(["berry"], ["oak", "berry"], ["oak", "berry"]), ["berry"]);
});

test("a loadout can never exceed six packets", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  assert.equal(normalizeSeedLoadout(ids, ids, ids).length, MAX_SEED_PACKETS);
});
