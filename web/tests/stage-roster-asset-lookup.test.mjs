import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findStageRosterAsset } from "../game/studio/stageRosterAssetLookup.mjs";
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
  assert.match(roster, /findStageRosterAsset\(assets,currentKind,entry\.id\)/);
  assert.match(roster, /findStageRosterAsset\(assets,"farmer",stageSettings\.farmerId\)/);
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
  assert.equal((campaign.match(/<StageRosterManager[^>]*initialAssets=\\{assets\\}/g) || []).length, 2,
    "both Stage 1 and later-stage roster editors must receive the parent asset library");
  assert.match(roster, /initialAssets=\[\]/);
  assert.match(roster, /useState\(\(\)=>Array\.isArray\(initialAssets\)\?initialAssets:\[\]\)/);
  assert.match(roster, /setAssets\(nextAssets\.length\?nextAssets:\(Array\.isArray\(initialAssets\)\?initialAssets:\[\]\)\)/);
});
