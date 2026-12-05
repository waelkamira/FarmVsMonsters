import test from "node:test";
import assert from "node:assert/strict";
import { isPlayerReleaseEligibleAsset, STUDIO_ASSET_LIFECYCLE_STATES } from "../game/studio/assetReadiness.mjs";

test("the asset lifecycle policy makes published the only player-visible state", () => {
  assert.deepEqual(STUDIO_ASSET_LIFECYCLE_STATES, ["draft", "testing", "approved", "published", "archived"]);
  for (const status of STUDIO_ASSET_LIFECYCLE_STATES.filter((value) => value !== "published")) {
    assert.equal(isPlayerReleaseEligibleAsset({ id: "asset", status }), false, status);
  }
  assert.equal(isPlayerReleaseEligibleAsset({ id: "asset", status: "pending" }), false);
  assert.equal(isPlayerReleaseEligibleAsset({ id: "asset", status: "unknown" }), false);
  assert.equal(isPlayerReleaseEligibleAsset({ id: "asset", status: "published" }), true);
  assert.equal(isPlayerReleaseEligibleAsset({
    id: "asset",
    status: "published",
    releaseRequest: { number: 44, state: "open" }
  }), false);
  assert.equal(isPlayerReleaseEligibleAsset({
    id: "asset",
    status: "published",
    assetAvailability: "awaiting-upload"
  }), false);
});
