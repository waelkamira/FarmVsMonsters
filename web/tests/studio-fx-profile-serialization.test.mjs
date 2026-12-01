import test from "node:test";
import assert from "node:assert/strict";
import { serializeFxProfileForCatalog } from "../game/studio/fxProfileSerialization.mjs";

test("catalog serialization preserves monster FX profiles without a projectile attachment", () => {
  const fxProfile = {
    version: 1,
    profile: {
      muzzleFx: { enabled: true, count: 8 },
      smoke: { enabled: true, rate: 6 },
      hit: { flash: 180, deathPuff: 12 }
    }
  };
  assert.deepEqual(serializeFxProfileForCatalog(fxProfile), fxProfile);
});

test("catalog serialization preserves all FX settings and replaces only the linked projectile URL", () => {
  const fxProfile = {
    version: 1,
    profile: {
      muzzleFx: { enabled: true, count: 8 },
      smoke: { enabled: true, rate: 6 },
      projectileAttachment: { assetId: "monster-shot", anchor: { x: 0.3, y: 0.4 } }
    }
  };
  const attachment = { assetId: "monster-shot", anchor: { x: 0.3, y: 0.4 }, path: "/api/studio/assets?preview=%2Fassets%2Fmonster-shot.png" };
  const result = serializeFxProfileForCatalog(fxProfile, attachment);
  assert.deepEqual(result.profile.projectileAttachment, attachment);
  assert.deepEqual(result.profile.muzzleFx, fxProfile.profile.muzzleFx);
  assert.deepEqual(result.profile.smoke, fxProfile.profile.smoke);
});

test("catalog serialization leaves assets without FX profiles unset", () => {
  assert.equal(serializeFxProfileForCatalog(null), undefined);
});
