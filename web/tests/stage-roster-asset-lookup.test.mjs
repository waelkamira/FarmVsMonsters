import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { findStageRosterAsset } from "../game/studio/stageRosterAssetLookup.mjs";
import { importManifestFarmers } from "../game/studio/assetLibraryImport.mjs";
import { resolveThumbnailSources } from "../game/studio/spriteSheetGrid.mjs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

test("stage thumbnails resolve their original asset record independently of picker eligibility", () => {
  const archivedPlant = {
    id: "p002",
    type: "plant",
    status: "archived",
    path: "/assets/plants/p002.webp",
    previewUrl: "/api/studio/assets?preview=%2Fassets%2Fplants%2Fp002.webp"
  };
  const assets = [archivedPlant];
  assert.equal(findStageRosterAsset(assets, "plant", "p002"), archivedPlant);
  assert.equal(findStageRosterAsset(assets, "plant", " P002 "), archivedPlant);
  assert.equal(findStageRosterAsset(assets, "monster", "p002"), null);
});

test("plant level aliases resolve to the original Studio plant artwork without losing its image URLs", () => {
  const plant = { id: "p002", type: "plant", path: "/assets/plants/p002.webp", previewUrl: "/preview/p002" };
  assert.deepEqual(findStageRosterAsset([plant], "plant", "p002-level-3"), plant);
});

test("monster and farmer previews resolve by normalized IDs from the complete asset list", () => {
  const monster = { id: "M007", type: "monster", path: "/assets/monsters/m007.webp" };
  const farmer = { id: "Farmer-Default", type: "farmer", path: "/assets/characters/farmer/idle.png" };
  assert.equal(findStageRosterAsset([monster], "monster", "m007"), monster);
  assert.equal(findStageRosterAsset([farmer], "farmer", "farmer-default"), farmer);
});

test("both stage roster editors use the shared source-record lookup for artwork", () => {
  const roster = read("../app/studio/StageRosterManager.jsx");
  const campaign = read("../app/studio/StageCampaignManager.jsx");
  assert.match(roster, /findStageRosterAsset\(availableAssets,currentKind,entry\.id\)/);
  assert.match(roster, /findStageRosterAsset\(availableAssets,"farmer",stageSettings\.farmerId\)/);
  assert.match(campaign, /findStageRosterAsset\(assets,type,entry\.id\)/);
  assert.match(campaign, /findStageRosterAsset\(assets,"farmer",selectedStage\?\.farmerId\)/);
  assert.match(campaign, /const selectedFarmerSources=selectedFarmer\?resolveThumbnailSources\(selectedFarmer\)/);
  assert.equal((campaign.match(/fallbackSrc=\{selectedFarmerSources\.fallbackSrc\}/g) || []).length, 2,
    "both farmer thumbnails in the 24-stage campaign must use the shared fallback URL");
});

test("sprite-sheet stage thumbnails detect image load failures and retry the original asset URL", () => {
  const studioThumbnail = read("../app/components/StudioAssetThumbnail.jsx");
  const spriteThumbnail = read("../app/components/SpriteThumbnail.jsx");
  assert.match(studioThumbnail, /handleSpriteImageError/);
  assert.match(studioThumbnail, /currentSrc:\s*fallbackSrc/);
  assert.match(studioThumbnail, /const image = new window\.Image\(\)/);
  assert.match(studioThumbnail, /onError=\{handleSpriteImageError\}/);
  assert.match(studioThumbnail, /<SpriteThumbnail src=\{displaySrc\}/);
  assert.match(spriteThumbnail, /onError=\{onError\}/);
  assert.match(spriteThumbnail, /backgroundImage:\s*`url\("\$\{src\}"\)`/);
});

test("stage thumbnail resolution preserves the original public URL as a fallback", () => {
  const asset = {
    id: "p002",
    type: "plant",
    previewUrl: "/api/studio/assets?preview=%2Fassets%2Fplants%2Fp002.webp",
    path: "/assets/plants/p002.webp"
  };
  assert.deepEqual(resolveThumbnailSources(asset), {
    primarySrc: asset.previewUrl,
    fallbackSrc: asset.path
  });
  const roster = read("../app/studio/StageRosterManager.jsx");
  const campaign = read("../app/studio/StageCampaignManager.jsx");
  assert.match(roster, /resolveThumbnailSources\(asset\)/);
  assert.match(campaign, /resolveThumbnailSources\(asset\)/);
  assert.doesNotMatch(roster, /resolveThumbnailSources\(\{\.\.\.asset,path:/);
  assert.doesNotMatch(campaign, /resolveThumbnailSources\(\{\.\.\.asset,path:/);
});

test("the campaign passes its already-loaded asset library into the embedded stage roster editor", () => {
  const campaign = read("../app/studio/StageCampaignManager.jsx");
  const roster = read("../app/studio/StageRosterManager.jsx");
  assert.equal(campaign.split("initialAssets={assets}").length - 1, 2,
    "both Stage 1 and later-stage roster editors must receive the parent asset library");
  assert.match(roster, /const EMPTY_ASSETS=\[\]/);
  assert.match(roster, /initialAssets=EMPTY_ASSETS/);
  assert.match(roster, /useState\(\(\)=>Array\.isArray\(initialAssets\)\?initialAssets:\[\]\)/);
  assert.match(roster, /const resolvedAssets=nextAssets\.length\?nextAssets:/);
  assert.match(roster, /setAssets\(resolvedAssets\)/);
});


test("real Stage 1 roster assets and the built-in farmer resolve to existing thumbnail files", () => {
  const registry = JSON.parse(read("../game/data/studioAssetRegistry.json"));
  const stageConfig = JSON.parse(read("../game/data/stageEncounterConfig.json"));
  const stage = stageConfig.stages["1"];
  assert.ok(stage, "Stage 1 configuration must exist");

  const references = [
    ...(stage.monsters || []).map((entry) => ["monster", entry.id]),
    ...(stage.plants || []).map((entry) => ["plant", entry.id])
  ];
  assert.ok(references.length > 0, "Stage 1 must contain real roster references");

  for (const [kind, id] of references) {
    const asset = findStageRosterAsset(registry.assets, kind, id);
    assert.ok(asset, `Stage 1 ${kind} ${id} must resolve to a registry asset`);
    const sources = resolveThumbnailSources(asset);
    assert.ok(sources.primarySrc, `Stage 1 ${kind} ${id} must have a thumbnail source`);
    assert.ok(asset.path, `Stage 1 ${kind} ${id} must retain its public asset path`);
    assert.ok(existsSync(new URL(`../public${asset.path}`, import.meta.url)),
      `Stage 1 ${kind} ${id} public image must exist: ${asset.path}`);
  }

  const manifest = JSON.parse(read("../public/assets/asset-manifest.json"));
  const farmerImport = importManifestFarmers({ version: 1, assets: [], deletedAssetIds: [] }, manifest, "2026-12-29T00:00:00.000Z");
  assert.equal(farmerImport.imported, 1, "The existing Studio importer must create the built-in farmer record");
  const farmer = findStageRosterAsset(farmerImport.registry.assets, "farmer", "farmer-default");
  assert.ok(farmer, "The built-in farmer must resolve from the Studio importer output");
  assert.equal(farmer.status, "published");
  for (const state of ["idle", "run", "walk", "jump", "plant", "collect", "uproot", "attack", "hit", "death"]) {
    const sheet = farmer.farmerAnimationSheets?.[state];
    assert.ok(sheet?.path, `Farmer ${state} animation must have a source path`);
    assert.ok(existsSync(new URL(`../public${sheet.path}`, import.meta.url)),
      `Farmer ${state} animation file must exist: ${sheet.path}`);
  }
});

test("stage roster ignores stale asset responses when its initial library changes", () => {
  const roster = read("../app/studio/StageRosterManager.jsx");
  assert.match(roster, /const loadRequestId=useRef\(0\)/);
  assert.match(roster, /const requestId=\+\+loadRequestId\.current/);
  assert.match(roster, /if\(requestId!==loadRequestId\.current\)return/);
  assert.match(roster, /finally\{if\(requestId===loadRequestId\.current\)setLoading\(false\);\}/);
  assert.match(roster, /loadRequestId\.current\+=1/);
  assert.match(roster, /const assetRequest=Array\.isArray\(initialAssets\)&&initialAssets\.length/);
});
