import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const plantRoute = await readFile(new URL("../app/api/studio/plant-package-import/route.js", import.meta.url), "utf8");
const cutoutRoute = await readFile(new URL("../app/api/studio/cutout-import/route.js", import.meta.url), "utf8");
const identity = await readFile(new URL("../game/studio/studioAssetIdentity.mjs", import.meta.url), "utf8");

test("legacy plant package imports allocate internal Studio IDs and retain package IDs externally", () => {
  assert.match(plantRoute, /createStudioCharacterIdentity/);
  assert.match(plantRoute, /externalId:\s*packageExternalId/);
  assert.match(plantRoute, /id:\s*studioAssetId/);
  assert.doesNotMatch(plantRoute, /createImmutableAssetPath\("plants",\s*validatedAssets\.id/);
  assert.match(identity, /createStudioCharacterIdentity/);
});

test("cutout monster imports allocate internal Studio IDs and retain package IDs externally", () => {
  assert.match(cutoutRoute, /createStudioCharacterIdentity/);
  assert.match(cutoutRoute, /packageExternalId\s*=\s*String\(validated\.externalId\s*\|\|\s*validated\.id\)/);
  assert.match(cutoutRoute, /id:\s*studioAssetId/);
  assert.doesNotMatch(cutoutRoute, /createImmutableAssetPath\("monsters",\s*validated\.id/);
});
