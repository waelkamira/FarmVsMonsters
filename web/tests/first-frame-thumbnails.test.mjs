import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolvePlantSpriteMetadata, resolveSpriteThumbnailGrid, resolveThumbnailSources } from "../game/studio/spriteSheetGrid.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const thumbnail = read("../app/components/SpriteThumbnail.jsx");
const atlasThumbnail = read("../app/components/StudioAssetThumbnail.jsx");
const projectileLibrary = read("../app/fx-studio/FxProjectileLibrary.jsx");
const monsterBehavior = read("../app/studio/single-image/MonsterBehaviorEditor.jsx");
const plantPackageImport = read("../app/fx-studio/AtlasPackageImport.jsx");
const fxWorkspace = read("../app/fx-studio/FxStudioWorkspace.jsx");
const studioPage = read("../app/studio/page.js");
const globalStyles = read("../app/globals.css");
const gamePage = read("../app/game/page.js");
const stageSelectPage = read("../app/stage/1/select/page.js");
const assetRoute = read("../app/api/studio/assets/route.js");
const game = read("../app/game/page.js");
const stageSelect = read("../app/stage/1/select/page.js");
const detail = read("../app/studio/assets/[id]/page.js");
const studio = read("../app/studio/page.js");
const roster = read("../app/studio/StageRosterManager.jsx");
const atlasPreview = read("../game/studio/atlasPreview.mjs");
const battle = read("../game/scenes/BattleScene.js");
const plantCatalog = JSON.parse(read("../public/assets/studio-plant-catalog.json"));
const monsterCatalog = JSON.parse(read("../public/assets/studio-monster-catalog.json"));
const registry = JSON.parse(read("../game/data/studioAssetRegistry.json"));
const manifest = JSON.parse(read("../public/assets/asset-manifest.json"));

test("Studio thumbnails crop frame zero from one canonical source image", () => {
  assert.match(thumbnail, /if \(!isSpriteSheet\) \{\s*return <img/);
  assert.match(thumbnail, /backgroundPosition: "left top"/);
  assert.match(thumbnail, /backgroundSize: `\$\{grid\.columns \* 100\}% \$\{grid\.rows \* 100\}%`/);
  assert.doesNotMatch(thumbnail, /thumbnailSrc|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(assetRoute, /thumbnailFile|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(studio, /createFirstFrameThumbnail|thumbnailFile|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(detail, /thumbnailSrc|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(roster, /thumbnailPath|thumbnailUrl/);
  assert.deepEqual(resolveSpriteThumbnailGrid(9, 3, 3), { rows: 3, columns: 3 });
  assert.deepEqual(resolveSpriteThumbnailGrid(1, 1, 1), { rows: 1, columns: 1 });
  assert.deepEqual(resolveSpriteThumbnailGrid(81, 9, 9), { rows: 9, columns: 9 });
});


test("Studio image thumbnails fill their frame without adding a white backing", () => {
  assert.match(globalStyles, /\.studio-route-layout \.studio-thumb[\s\S]*?object-fit:cover !important/);
  assert.match(globalStyles, /\.studio-shell \[class\*="thumb"\] > img[\s\S]*?object-fit:cover !important/);
  assert.match(globalStyles, /background-color:transparent !important/);
  assert.doesNotMatch(globalStyles, /\.studio-route-layout \[class\*="thumb"\][\s\S]*?background-color:#fff !important/);
});

test("Shared thumbnails infer sprite sheets from row and column metadata when frameCount is absent", () => {
  assert.match(atlasThumbnail, /asset\?\.spriteSheet === true/);
  assert.match(atlasThumbnail, /Number\(asset\?\.frameCount\) > 1 \|\| rows \* columns > 1/);
  assert.match(atlasThumbnail, /Number\(asset\?\.frameCount\) \|\| rows \* columns/);
  assert.match(fxWorkspace, /<StudioAssetThumbnail asset=\{asset\}/);
  assert.doesNotMatch(fxWorkspace, /resolveSpriteThumbnailGrid/);
  assert.match(projectileLibrary, /<StudioAssetThumbnail asset=\{saved\}/);
  assert.match(projectileLibrary, /<ProjectileTrajectoryEditor imageUrl=\{activeProjectile\.previewUrl\|\|activeProjectile\.path\}/);
  assert.match(monsterBehavior, /<StudioAssetThumbnail asset=\{projectileAssets\.find/);
  assert.match(plantPackageImport, /<StudioAssetThumbnail asset=\{asset\}/);
});

test("Atlas thumbnails use the first packed frame across Studio asset surfaces", () => {
  assert.match(atlasThumbnail, /const firstFrame = frames\[0\]/);
  assert.match(atlasThumbnail, /drawStudioAtlasThumbnailFrame/);
  assert.match(studioPage, /<StudioAssetThumbnail asset=\{a\}/);
  assert.doesNotMatch(studioPage, /studio-thumb-sprite/);
  assert.doesNotMatch(studioPage, /<img className="studio-thumb" src=\{a\.previewUrl/);
  assert.match(fxWorkspace, /<StudioAssetThumbnail asset=\{asset\}/);
  assert.match(roster, /<StudioAssetThumbnail asset=\{asset\}/);
  assert.match(detail, /<StudioAssetThumbnail asset=\{asset\}/);
  assert.match(gamePage, /<StudioAssetThumbnail asset=\{plant\}/);
  assert.match(gamePage, /atlasFrames: asset\.atlasFrames/);
  assert.match(stageSelectPage, /<StudioAssetThumbnail asset=\{plant\}/);
  assert.match(stageSelectPage, /atlasFrames: plant\.atlasFrames/);
});

test("Studio keeps transparent thumbnail backings and navigation in the global bar", () => {
  assert.doesNotMatch(studioPage, /className="studio-head-actions"/);
  assert.match(studioPage, /className="studio-head"/);
  assert.match(globalStyles, /\.studio-route-layout \[class\*="thumb"\]/);
  assert.match(globalStyles, /\.fx-standalone \[class\*="thumb"\]/);
  assert.match(globalStyles, /background-color:transparent !important/);
  assert.doesNotMatch(globalStyles, /\.studio-route-layout \[class\*="thumb"\][\s\S]*?background-color:#fff !important/);
});
test("plant and monster catalogs are clean and future entries must own unique source paths", () => {
  assert.deepEqual(plantCatalog.plants, []);
  assert.deepEqual(monsterCatalog.monsters, []);
  assert.ok(Array.isArray(registry.assets));
  assert.deepEqual(registry.assets.filter((asset) => asset.status === "published"), []);
  assert.equal(new Set(registry.assets.map((item) => item.id)).size, registry.assets.length);
  assert.equal(new Set(registry.assets.map((item) => item.path)).size, registry.assets.length);
  for (const catalog of [plantCatalog.plants, monsterCatalog.monsters]) {
    assert.equal(new Set(catalog.map((item) => item.id)).size, catalog.length);
    assert.equal(new Set(catalog.map((item) => item.path)).size, catalog.length);
  }
});

test("player selection reads Studio-published and testing catalogs without built-in identity mappings", () => {
  assert.match(read("../game/studio/stagePlaytestData.mjs"), /api\/studio\/stage-encounters/);
  assert.doesNotMatch(game, /id: "mushroom"|id: "pineapple"|id: "pumpkin"/);
  assert.match(stageSelect, /studio-plant-catalog\.json/);
  assert.match(stageSelect, /api\/studio\/assets\?catalog=testing/);
  assert.match(stageSelect, /image: plant\.path/);
  assert.match(stageSelect, /spriteSheet: Boolean\(plant\.spriteSheet\)/);
  assert.match(stageSelect, /<SpriteThumbnail src=\{plant\.image\}/);
  assert.match(stageSelect, /fit="contain"/);
  assert.match(stageSelect, /thumbnailFit="contain"/);
  assert.doesNotMatch(stageSelect, /const PLANTS\s*=|STARTER_LOADOUT\s*=\s*\[/);
});

test("Studio detail and stage roster continue to preview uploaded images and sprite sheets", () => {
  assert.match(detail, /<StudioAssetThumbnail asset=\{asset\} src=\{mediaUrl\}/);
  assert.doesNotMatch(detail, /<SpriteThumbnail/);
  assert.match(studio, /studio-live-preview-sprite/);
  assert.match(studio, /setAnimationPlaying/);
  assert.match(roster, /<StudioAssetThumbnail asset=\{asset\}/);
  assert.doesNotMatch(roster, /stage-roster-first-frame|stage-roster-image-probe/);
  assert.match(roster, /resolveThumbnailSources\(asset\)/);
  assert.doesNotMatch(roster, /resolveThumbnailSources\(\{\.\.\.asset,path:/);
});

test("Phaser no longer preloads any experimental plant or Monster 01 artwork", () => {
  const preload = battle.slice(battle.indexOf("  preload() {"), battle.indexOf("  create() {"));
  assert.doesNotMatch(preload, /\/assets\/plants\//);
  assert.doesNotMatch(preload, /\/assets\/characters\/monsters\/01/);
  assert.match(battle, /studioPlantsByType/);
  assert.match(battle, /studioMonstersById/);
});

test("sprite metadata and preview URL helpers remain generic for new Studio assets", () => {
  assert.deepEqual(resolvePlantSpriteMetadata({}, { rows: 3, columns: 4, frameCount: 12, spriteSheet: true }), {
    rows: 3, columns: 4, frameCount: 12, spriteSheet: true
  });
  const path = "/assets/studio-test/plant-sheet.png";
  assert.deepEqual(resolveThumbnailSources({ id: "studio-plant", path, previewUrl: "/api/studio/assets?preview=" + encodeURIComponent(path) }), {
    primarySrc: "/api/studio/assets?preview=" + encodeURIComponent(path), fallbackSrc: path
  });
  assert.deepEqual(resolveThumbnailSources(null), { primarySrc: "", fallbackSrc: "" });
  assert.deepEqual(resolveThumbnailSources(undefined), { primarySrc: "", fallbackSrc: "" });
  assert.equal(manifest.assets.some((asset) => /plants\/|characters\/monsters\/01/.test(asset.url)), false);
});


test("Studio first-frame thumbnails maximize the frame inside every thumbnail card", () => {
  assert.match(thumbnail, /Math\.min\(sizeWidth \* fitPadding \/ visibleWidth, sizeHeight \* fitPadding \/ visibleHeight\)/);
  assert.match(atlasPreview, /Math\.min\(canvasWidth \* padding \/ sourceWidth, canvasHeight \* padding \/ sourceHeight\)/);
  assert.match(roster, /stage-roster-unified-thumbnail/);
});


test("sprite-sheet thumbnails occupy the full thumbnail frame instead of collapsing as empty inline spans", () => {
  assert.ok(thumbnail.includes('className={className + " is-sprite-sheet"}'));
  assert.ok(thumbnail.includes('display: "block"'));
  assert.ok(thumbnail.includes('width: "100%"'));
  assert.ok(thumbnail.includes('height: "100%"'));
});
