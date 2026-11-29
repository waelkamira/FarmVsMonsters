import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolvePlantSpriteMetadata, resolveSpriteThumbnailGrid, resolveThumbnailSources } from "../game/studio/spriteSheetGrid.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const thumbnail = read("../app/components/SpriteThumbnail.jsx");
const assetRoute = read("../app/api/studio/assets/route.js");
const catalog = read("../app/components/CatalogThumb.js");
const game = read("../app/game/page.js");
const stageSelect = read("../app/stage/1/select/page.js");
const detail = read("../app/studio/assets/[id]/page.js");
const studio = read("../app/studio/page.js");
const roster = read("../app/studio/StageRosterManager.jsx");
const battle = read("../game/scenes/BattleScene.js");
const styles = read("../app/globals.css");
const plantCatalog = JSON.parse(read("../public/assets/studio-plant-catalog.json"));
const monsterCatalog = JSON.parse(read("../public/assets/studio-monster-catalog.json"));
const assetManifest = JSON.parse(read("../public/assets/asset-manifest.json"));

test("plant and monster thumbnails are cropped from their one canonical source image", () => {
  assert.match(thumbnail, /if \(!isSpriteSheet\) \{\s*return <img/);
  assert.match(thumbnail, /backgroundPosition: "left top"/);
  assert.match(thumbnail, /backgroundSize: `\$\{grid\.columns \* 100\}% \$\{grid\.rows \* 100\}%`/);
  assert.doesNotMatch(thumbnail, /thumbnailSrc|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(assetRoute, /thumbnailFile|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(studio, /createFirstFrameThumbnail|thumbnailFile|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(detail, /thumbnailSrc|thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(roster, /thumbnailPath|thumbnailUrl/);
  assert.doesNotMatch(read("../game/studio/assetDeletion.mjs"), /thumbnailPath/);
  assert.doesNotMatch(read("../game/studio/assetVersions.mjs"), /thumbnailPath/);
  assert.doesNotMatch(read("../scripts/sync-studio-source-assets.mjs"), /thumbnailPath/);
  assert.deepEqual(resolveSpriteThumbnailGrid(9, 3, 3), { rows: 3, columns: 3 });
  assert.deepEqual(resolveSpriteThumbnailGrid(1, 1, 1), { rows: 1, columns: 1 });
  assert.deepEqual(resolveSpriteThumbnailGrid(81, 9, 9), { rows: 9, columns: 9 });
});

test("published plant and monster catalogs keep one unique canonical image per character", () => {
  for (const catalog of [plantCatalog, monsterCatalog]) {
    const ids = catalog.plants || catalog.monsters || [];
    assert.equal(new Set(ids.map((item) => item.id)).size, ids.length, "duplicate character IDs are forbidden");
    assert.equal(new Set(ids.map((item) => item.path)).size, ids.length, "each character must own one unique source image path");
    for (const item of ids) {
      assert.ok(item.path, `missing canonical source image for ${item.id}`);
      assert.equal("thumbnailPath" in item, false, "catalog entries must not reference generated thumbnail files");
    }
  }
  assert.equal(monsterCatalog.monsters.find((item) => item.id === "01")?.path, "/assets/characters/monsters/01/01.png");
});

test("plant encyclopedia reads Studio image paths and crops frames from registry metadata", () => {
  assert.match(read("../app/plants/page.js"), /fetch\("\\/assets\\/studio-plant-catalog\\.json"/);
  assert.match(read("../app/plants/page.js"), /src=\{plant\.path\} rows=\{plant\.rows \|\| 1\}/);
  assert.match(catalog, /<SpriteThumbnail src=\{image\} rows=\{rows\} columns=\{columns\} frameCount=\{frameCount\}/);
  assert.match(catalog, /SPRITE_SHEET_MONSTERS/);
  assert.doesNotMatch(catalog, /LOCAL_PLANT_ICONS|SPRITE_SHEET_PLANTS|electric-mushroom|radish/);
  assert.doesNotMatch(styles, /catalog-thumb-sprite-sheet/);
});

test("pre-battle seed packet cards use only stage assets from Studio", () => {
  assert.match(game, /fetch\("\\/assets\\/studio-plant-catalog\\.json"/);
  assert.match(game, /fetch\("\\/api\\/studio\\/assets\?catalog=testing"/);
  assert.match(game, /canonicalPlantId\(item\.id\) === canonicalPlantId\(entry\.id\)/);
  assert.doesNotMatch(game, /PLANT_PACKETS|STARTER_LOADOUT|radish|electric-mushroom/);
  assert.match(game, /<SpriteThumbnail src=\{plant\.image\}/);
  assert.match(stageSelect, /image: plant\.path/);
  assert.match(stageSelect, /spriteSheet: Boolean\(plant\.spriteSheet\)/);
  assert.match(styles, /\.seed-choice-art-media\.is-sprite-sheet\s*\{[^}]*background-repeat:no-repeat;[^}]*background-position:left top;/s);
});

test("Studio detail cards crop frame zero while the editor retains full animation preview", () => {
  assert.match(detail, /<SpriteThumbnail src=\{mediaUrl\}/);
  assert.match(detail, /asset\.type !== "audio" && asset\.spriteSheet === true && mediaFrameCount > 1/);
  assert.match(studio, /studio-live-preview-sprite/);
  assert.match(studio, /setAnimationPlaying/);
  assert.doesNotMatch(studio, /createFirstFrameThumbnail|thumbnailFile/);
  assert.match(roster, /stage-roster-first-frame/);
  assert.match(roster, /backgroundPosition:"left top"/);
});

test("battlefield plant rendering registers and selects first frames for remaining sprite sheets", () => {
  assert.doesNotMatch(battle, /radish-level-1|radish/);
  assert.match(battle, /drawCatalogPlant\(type, x, y, row = 2\)/);
  assert.match(battle, /drawStudioCatalogPlant\(studioPlant, x, y, row\)/);
  assert.match(battle, /canonicalPlantId\(type\)/);
  assert.doesNotMatch(battle, /pineapple-level-1|hazelnut-level-1|mango-level-1|snow-thrower-level-1/);
});

test("Studio API preserves published 3x3 grids for stage plant artwork", () => {
  const affected = ["bamboo-level-1", "pepper-flamethrower-level-1", "bamboo-throwing-level-1"];
  for (const id of affected) {
    const plant = plantCatalog.plants.find((item) => item.id === id);
    const source = assetManifest.assets.find((item) => item.key === "plants-" + id);
    assert.ok(plant, `missing published catalog entry for ${id}`);
    assert.ok(source, `missing image manifest entry for ${id}`);
    assert.deepEqual(resolvePlantSpriteMetadata(source, plant), {
      rows: 3, columns: 3, frameCount: 9, spriteSheet: true
    }, `Studio hydration must retain the 3x3 frame grid for ${id}`);
  }
  assert.equal(plantCatalog.plants.some((item) => item.id === "radish-level-1"), false);
  assert.doesNotMatch(roster, /"electric-mushroom":\s*["']\/assets\/plants\/Electric-mushroom-level-1\.png/);
  assert.match(roster, /asset\?\.id==="electric-mushroom"&&\/Electric-mushroom-level-1\\\.png\/i\.test\(asset\?\.path\|\|""\)/);
  assert.match(roster, /asset\?\.id==="electric-mushroom"\?"⚡🍄"/);
});

test("Studio roster falls back from the preview proxy to the same canonical source image", () => {
  for (const id of ["bamboo-level-1", "pepper-flamethrower-level-1", "coconut-level-1", "bamboo-throwing-level-1"]) {
    const path = `/assets/plants/${id}-source.png`;
    assert.deepEqual(resolveThumbnailSources({
      id, path, previewUrl: `/api/studio/assets?preview=${encodeURIComponent(path)}`
    }), { primarySrc: `/api/studio/assets?preview=${encodeURIComponent(path)}`, fallbackSrc: path });
  }
  assert.deepEqual(resolveThumbnailSources({path:"/assets/plants/static.png"}), {
    primarySrc:"/assets/plants/static.png", fallbackSrc:""
  });
  assert.deepEqual(resolveThumbnailSources({
    thumbnailPath:"/assets/thumbnails/legacy.png",
    thumbnailUrl:"/api/studio/assets?preview=%2Fassets%2Fthumbnails/legacy.png",
    previewUrl:"/api/studio/assets?preview=%2Fassets%2Fplants/plant-sheet.png",
    path:"/assets/plants/plant-sheet.png"
  }), {
    primarySrc:"/api/studio/assets?preview=%2Fassets%2Fplants/plant-sheet.png",
    fallbackSrc:"/assets/plants/plant-sheet.png"
  });
  assert.deepEqual(resolvePlantSpriteMetadata({}, {rows:3,columns:4,frameCount:12,spriteSheet:true}), {
    rows:3,columns:4,frameCount:12,spriteSheet:true
  });
});

test("Studio roster resolves built-in image paths before proxy fallback", () => {
  assert.match(roster, /resolveThumbnailSources\(\{\.\.\.asset,path:assetImage\(asset\)\}\)/);
  assert.match(roster, /assetImage\(asset\)/);
  assert.doesNotMatch(roster, /BUILT_INS|BUILTIN_IMAGES|radish|electric-mushroom/);
});
