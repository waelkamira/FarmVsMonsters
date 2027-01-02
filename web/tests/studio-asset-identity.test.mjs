import test from "node:test";
import assert from "node:assert/strict";
import {
  assertStudioIdentityAvailable,
  collectStudioIdentityKeys,
  createStudioCharacterIdentity,
  normalizeStudioIdentity
} from "../game/studio/studioAssetIdentity.mjs";

test("identity normalization treats case, separators, and known file extensions as equivalent", () => {
  const expected = "m004";
  for (const value of ["M004", "m-004", "m 004", "m004.png", " m_004.WEBP "]) {
    assert.equal(normalizeStudioIdentity(value), expected);
  }
});

test("character IDs advance independently by type while remaining globally unique", () => {
  const sources = {
    assets: [
      { id: "m003", type: "monster", status: "archived" },
      { id: "p001", type: "plant", status: "testing" },
      { id: "p002", type: "plant", status: "draft" },
      { id: "m004", type: "monsterProjectile", status: "published" }
    ]
  };
  assert.deepEqual(createStudioCharacterIdentity("monster", sources), {
    id: "m005", type: "monster", prefix: "m", sequence: 5
  });
  assert.deepEqual(createStudioCharacterIdentity("plant", sources), {
    id: "p003", type: "plant", prefix: "p", sequence: 3
  });
});

test("farmer IDs use their own sequence and remain separate from plant and monster IDs", () => {
  const sources = {
    assets: [
      { id: "f002", type: "farmer", status: "archived" },
      { id: "p099", type: "plant" },
      { id: "m120", type: "monster" }
    ],
    deletedAssetIds: [{ id: "f003" }]
  };
  assert.deepEqual(createStudioCharacterIdentity("farmer", sources), {
    id: "f004", type: "farmer", prefix: "f", sequence: 4
  });
});

test("archived, unpublished, versioned, and aliased identities remain reserved", () => {
  const sources = {
    assets: [{
      id: "m008",
      status: "archived",
      aliases: ["m009"],
      legacyIds: ["m010"],
      versions: [{ id: "m011" }]
    }]
  };
  assert.equal(createStudioCharacterIdentity("monster", sources).id, "m012");
});

test("deletion tombstones reserve identities and are never silently reused", () => {
  const sources = { deletedAssetIds: [{ id: "m001" }, { id: "m002" }, { id: "m003" }] };
  assert.equal(createStudioCharacterIdentity("monster", sources).id, "m004");
});

test("identity collision checks are global across asset categories and normalized aliases", () => {
  const sources = { assets: [{ id: "M004.png", type: "projectile", status: "archived" }] };
  assert.throws(
    () => assertStudioIdentityAvailable("m-004", sources),
    (error) => error.code === "STUDIO_ASSET_ID_COLLISION"
  );
});

test("deleted identities remain reserved across case, separators, and file extensions", () => {
  const sources = { deletedAssetIds: [{ id: "M-004.PNG" }] };
  for (const candidate of ["m004", "m-004", "M 004.webp"]) {
    assert.throws(
      () => assertStudioIdentityAvailable(candidate, sources),
      (error) => error.code === "STUDIO_ASSET_ID_COLLISION"
    );
  }
});

test("an existing identity can be checked during a same-record update only", () => {
  const sources = { assets: [{ id: "p003", type: "plant" }, { id: "m003", type: "monster" }] };
  assert.equal(assertStudioIdentityAvailable("P-003", sources, { ignoreId: "p003" }), "p003");
  assert.throws(
    () => assertStudioIdentityAvailable("p003", sources),
    (error) => error.code === "STUDIO_ASSET_ID_COLLISION"
  );
});

test("unsupported types and empty identities fail with stable error codes", () => {
  assert.throws(
    () => createStudioCharacterIdentity("character"),
    (error) => error.code === "UNSUPPORTED_CHARACTER_TYPE"
  );
  assert.throws(
    () => assertStudioIdentityAvailable(""),
    (error) => error.code === "INVALID_STUDIO_ASSET_ID"
  );
});

test("sequence values grow beyond three digits without truncation", () => {
  const sources = { assets: [{ id: "p999", type: "plant" }] };
  assert.equal(createStudioCharacterIdentity("plant", sources).id, "p1000");
});

test("the identity set includes all current IDs without filtering archived records", () => {
  const keys = collectStudioIdentityKeys({
    assets: [{ id: "monster-1", status: "archived" }, { id: "atlas-audio-abc", status: "draft" }],
    deletedAssetIds: [{ id: "m002" }]
  });
  assert.ok(keys.has("monster1"));
  assert.ok(keys.has("atlasaudioabc"));
  assert.ok(keys.has("m002"));
});
