import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const selectionPage = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const gamePage = readFileSync(new URL("../app/game/page.js", import.meta.url), "utf8");
const stageRoute = readFileSync(new URL("../app/api/studio/stage-encounters/route.js", import.meta.url), "utf8");

test("stage seed cards are generated only from Studio catalogs", () => {
  assert.match(selectionPage, /studio-plant-catalog\.json/);
  assert.match(selectionPage, /api\/studio\/assets\?catalog=testing/);
  assert.match(selectionPage, /<SpriteThumbnail src=\{plant\.image\}/);
  assert.match(selectionPage, /frameCount=\{plant\.frameCount\}/);
  assert.match(selectionPage, /fit="contain"/);
  assert.match(selectionPage, /thumbnailFit="contain"/);
  assert.match(selectionPage, /image: plant\.path/);
  assert.doesNotMatch(selectionPage, /const PLANTS\s*=|STARTER_LOADOUT\s*=\s*\[/);
  assert.doesNotMatch(selectionPage, /id:\s*["\x27](?:pineapple|hazelnut|mango|snow-thrower|mushroom|pumpkin)["\x27]/i, "plant identities must come from the Studio catalog rather than hardcoded IDs");
});

test("sprite-sheet card viewport crops the first frame from Studio artwork", () => {
  assert.match(styles, /\.seed-select-art\.is-sprite-sheet\s*\{[^}]*overflow:hidden;[^}]*aspect-ratio:1 \/ 1/s);
  assert.match(styles, /\.seed-select-art\.is-sprite-sheet img\s*\{[^}]*width:300%;[^}]*height:300%;[^}]*object-position:0 0;/s);
});

test("plant and monster cards use the supplied hand-painted card frame and cost plaque", () => {
  const stageStyles = readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8");
  const gamePageSource = readFileSync(new URL("../app/game/page.js", import.meta.url), "utf8");
  assert.match(stageStyles, /width:94px!important;[^}]*height:124px!important/);
  assert.match(stageStyles, /portrait-card-frame-b\.png/);
  assert.match(stageStyles, /wooden-label-plaque\.png/);
  assert.match(stageStyles, /selection-checkmark\.png/);
  assert.ok(stageStyles.includes(".stage-loadout-enemy-card{cursor:default}"), "monster cards remain read-only");
  assert.match(selectionPage, /className="stage-loadout-card-cost stage-loadout-currency-counter"/);
  assert.match(selectionPage, /viewportWidth=\{66\} viewportHeight=\{78\}/);
  assert.match(selectionPage, /className="stage-loadout-card-name"/);
  assert.match(gamePageSource, /\.seed-packet-grid-reference \.seed-choice-card-reference\s*\{[^}]*width:100px!important;[^}]*height:200px!important/s);
  assert.match(gamePageSource, /Mushroom currency counter frame\.png/);
  assert.match(gamePageSource, /<span className="seed-choice-cost"><strong>\{plant\.cost\}<\/strong><\/span>/);
});

test("one-frame Studio assets render as complete images without sprite-sheet cropping", () => {
  assert.match(selectionPage, /spriteSheet: Boolean\(plant\.spriteSheet\)/);
  assert.match(selectionPage, /frameCount: Number\(plant\.frameCount\)/);
  assert.match(selectionPage, /image: plant\.path/);
});


test("seed selection uses the unified lime glass visual system and clear primary/secondary actions", () => {
  const theme = readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8");
  assert.match(theme, /\.stage-loadout-backdrop-image\s*\{[^}]*object-fit:\s*cover/s);
  assert.ok(selectionPage.includes('className="stage-loadout-backdrop-image" src="/assets/items/ui/background.jpeg"'));
  assert.match(theme, /filter:\s*saturate\(1\.18\) contrast\(1\.03\) brightness\(\.9\)/);
  assert.match(theme, /\.stage-loadout-backdrop\s*\{[^}]*z-index:\s*0/s);
  assert.match(theme, /\.stage-loadout-shell>:\s*not\(\.stage-loadout-backdrop\)\s*\{[^}]*z-index:\s*1/s);
  assert.doesNotMatch(theme, /(?:-webkit-)?backdrop-filter\s*:\s*blur\(/i, "selection screen must not blur the background image");
  assert.match(theme, /html body \.stage-loadout-shell:is\(\[class\*="loadout"\]\)[\s\S]*?backdrop-filter:none!important/s, "selection screen must override global blur for every loadout surface");
  assert.match(theme, /html body:has\(\.stage-loadout-shell\) \.language-toggle[\s\S]*?backdrop-filter:none!important/s, "language control must not blur the farm background");
  assert.doesNotMatch(selectionPage, /world-battlefield-showcase|world-battlefield-image|world-battlefield-atmosphere/);
  assert.match(theme, /\.stage-loadout-panel\{[^}]*border:1px solid #e8ffd17a;[^}]*background:linear-gradient\(145deg,#153f2acb,#0d392bd9\)/);
  assert.match(theme, /\.stage-loadout-tray-card\.has-plant,\.stage-loadout-card\{border-color:#a6ce70\}/);
  assert.match(theme, /\.stage-loadout-tray,\.stage-loadout-plant-panel,\.stage-loadout-enemy-panel\{[^}]*background:[\s\S]*#28563a/);
  assert.match(readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8"), /\.stage-loadout-start\s*\{[^}]*background:linear-gradient\(180deg,#e8f879,#91c83d\)/s);
  assert.match(readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8"), /\.stage-loadout-secondary\s*\{[^}]*background:linear-gradient\(180deg,#7c9bb4,#42647e\)/);
  assert.match(selectionPage, /className="stage-loadout-secondary"><span aria-hidden="true">←<\/span>/);
  assert.match(selectionPage, /className="stage-loadout-start"[^>]*>[\s\S]*<span aria-hidden="true">⚔<\/span>/);
});

test("battle view switches to a viewport-sized canvas without the surrounding page note", () => {
  assert.match(gamePage, /showBattle \? "game-shell-battle-only" : "game-shell-seed-entry"/);
  assert.match(styles, /\.game-shell-battle-only\s*\{[^}]*height:100dvh;[^}]*overflow:hidden/s);
  assert.match(styles, /\.game-shell-battle-only \.game-panel\s*\{[^}]*height:min\(100dvh,calc\(100vw \* 680 \/ 1120\)\)/s);
  assert.match(styles, /\.game-shell-battle-only \.phaser-host canvas\s*\{[^}]*height:100%!important/s);
  assert.doesNotMatch(gamePage, /prototype-note/);
});


test("Choose Your Plants centers every plant thumbnail and scales it down without distorting its aspect ratio", () => {
  const spriteThumbnail = readFileSync(new URL("../app/components/SpriteThumbnail.jsx", import.meta.url), "utf8");
  const studioThumbnail = readFileSync(new URL("../app/components/StudioAssetThumbnail.jsx", import.meta.url), "utf8");
  assert.equal((gamePage.match(/<StudioAssetThumbnail[^>]*thumbnailFit="contain"/g) || []).length, 2);
  assert.equal((gamePage.match(/<SpriteThumbnail[^>]*fit="contain"/g) || []).length, 2);
  assert.match(gamePage, /\.seed-choice-card-reference \.seed-choice-art\{[^}]*display:grid;place-items:center/);
  assert.match(gamePage, /\.seed-choice-card-reference \.seed-choice-art-media\{[^}]*object-fit:contain/);
  assert.match(spriteThumbnail, /Math\.min\(sizeWidth \* fitPadding \/ visibleWidth, sizeHeight \* fitPadding \/ visibleHeight\)/);
  assert.match(spriteThumbnail, /\[src, rows, columns, frameCount, onError, viewportWidth, viewportHeight, fitPadding\]/);
  assert.match(studioThumbnail, /\[displaySrc, firstFrame, failed, src, fallbackSrc, viewportWidth, viewportHeight, thumbnailPadding\]/);
  assert.match(spriteThumbnail, /\(sizeWidth - width\) \/ 2, \(sizeHeight - height\) \/ 2/);
  assert.match(studioThumbnail, /fit=\{thumbnailFit\}/);
});


test("Every plant thumbnail in the stage selector and package import uses a centered contained first frame", () => {
  const stageSelector = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
  const atlasPackageImport = readFileSync(new URL("../app/fx-studio/AtlasPackageImport.jsx", import.meta.url), "utf8");
  assert.match(stageSelector, /<SpriteThumbnail src=\{plant\.image\}[^>]*fit="contain"/);
  assert.match(stageSelector, /<StudioAssetThumbnail asset=\{plant\}[^>]*thumbnailFit="contain"/);
  assert.doesNotMatch(stageSelector, /<img src=\{plant\.image\} alt="" \/>/);
  assert.match(atlasPackageImport, /<StudioAssetThumbnail asset=\{asset\}[^>]*thumbnailFit="contain"/);
});


test("stage plant selection renders stable LTR counts and the configured stage monster artwork", () => {
  assert.match(selectionPage, /<strong dir="ltr">\{selectedPlants\.length\} \/ \{selectionLimit\}<\/strong>/);
  assert.match(selectionPage, /<span dir="ltr">\{selectedPlants\.length\} \/ \{selectionLimit\}<\/span>/);
  assert.match(selectionPage, /studio-monster-catalog\.json/);
  assert.match(selectionPage, /configuredStage\?\.monsters/);
  assert.match(selectionPage, /stage-loadout-enemy-card/);
  assert.match(selectionPage, /deriveStagePlantSelection/);
  assert.match(selectionPage, /const selectionLimit = selectionState\.selectionLimit/);
  assert.match(selectionPage, /const selectablePlantCount = selectionState\.unlockedCount/);
  assert.match(selectionPage, /\{plantCatalog\.map\(\(plant\) => \{/);
  assert.match(selectionPage, /const isSelected = selectedPlantIds\.includes\(plant\.id\)/);
  assert.match(selectionPage, /onClick=\{\(\) => isSelected \? removePlant\(plant\) : addPlant\(plant\)\}/);
  assert.match(selectionPage, /isSelected \? " is-selected" : ""/);
  assert.match(selectionPage, /!isSelected \? " is-at-limit" : ""/);
  assert.match(selectionPage, /isSelected \? "✓" : "\+"/);
  assert.match(readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8"), /\.stage-loadout-card\.is-selected \.stage-loadout-check[\s\S]*?selection-checkmark\.png/);
  assert.match(selectionPage, /const selectedPlants = selectionState\.selectedPlants/);
  assert.match(selectionPage, /function addPlant\(plant\)/);
  assert.match(selectionPage, /function removePlant\(plant\)/);
  assert.match(selectionPage, /setSelected\(\[\.\.\.new Set\(validSaved\)\]\.slice\(0, MAX_SEED_PACKETS\)\)/);
  assert.doesNotMatch(selectionPage, /setSelected\(\[\.\.\.new Set\(\[\.\.\.authoredDefaults/);
  assert.match(selectionPage, /تكلفة النبات بالفطر/);
  assert.match(selectionPage, /stage-loadout-card-cost"[^>]*><strong>\{plant\.cost\}<\/strong>/);
  assert.match(selectionPage, /monster-1-f6a634ee5961ae00bead443aea7ba9e6a4e0e16a5a929e89d24c304d38c32ecf\.png/);
  const theme = readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8");
  assert.match(theme, /\.stage-loadout-grid,.stage-loadout-enemy-grid\{[^}]*grid-template-columns:repeat\(auto-fill,56px\)/s);
  assert.match(theme, /@media\s*\(min-width:1051px\) and \(max-height:850px\)/);
  assert.match(theme, /\.stage-loadout-grid,.stage-loadout-enemy-grid\{max-height:146px;overflow-y:auto/);
  assert.match(readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8"), /\.stage-loadout-enemy-art img[^}]*object-fit:contain/s);
  assert.match(readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8"), /\.stage-loadout-status strong[^}]*unicode-bidi:isolate/);
});


test("stage selector resolves each configured monster preview from the stage-scoped asset roster", () => {
  assert.match(selectionPage, /stageSettings\?\.monsterAssets/);
  assert.match(selectionPage, /mergedMonsterCatalog\.get\(String\(group\.id/);
  assert.match(stageRoute, /monsterPreviews=monsterAssets\.filter/);
  assert.match(stageRoute, /referencedMonsterIds/);
  assert.match(readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8"), /\.stage-loadout-enemy-grid\s*\{[^}]*display:grid/);
});


test("Stage 1 selector is rebuilt as an isolated game loadout screen without scrollbars", () => {
  const page = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8");
  assert.match(page, /import "\.\/selection-screen\.css"/);
  assert.match(page, /stage-loadout-workspace/);
  assert.match(page, /stage-loadout-enemy-panel/);
  assert.match(page, /stage-loadout-plant-panel/);
  assert.match(page, /اختر نباتاتك/);
  assert.match(page, /dir=\{ar \? "rtl" : "ltr"\}/);
  assert.match(theme, /direction:ltr;align-items:stretch/);
  assert.doesNotMatch(page, /seed-select-/);
  assert.match(theme, /\.stage-loadout-shell\s*\{[^}]*min-height:100svh;[^}]*height:auto;[^}]*overflow:visible/s);
  assert.match(theme, /\.stage-loadout-workspace\{[^}]*overflow:visible/);
  assert.match(theme, /\.stage-loadout-grid,.stage-loadout-enemy-grid\{[^}]*overflow:visible/);
  assert.doesNotMatch(theme, /overflow:\s*scroll/);
  assert.match(theme, /\.stage-loadout-tray-slots\{[^}]*direction:ltr/);
});

test("Stage 1 game loadout screen uses a balanced two-panel layout and portrait art", () => {
  const page = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8");
  assert.match(page, /stage-loadout-enemy-panel/);
  assert.match(page, /stage-loadout-plant-panel/);
  assert.match(theme, /\.stage-loadout-workspace\{[^}]*display:grid;grid-template-columns:minmax\(0,1\.65fr\) minmax\(350px,\.95fr\)/);
  assert.match(page, /Preview only — monsters cannot be selected|للمعاينة فقط — لا يمكن اختيار الوحوش/);
  assert.doesNotMatch(page, /onClick=\{[^}]*toggleMonster|onClick=\{[^}]*selectMonster/);
  assert.match(theme, /width:66px!important;height:78px!important/);
  assert.match(theme, /object-fit:contain!important/);
  assert.match(theme, /\.stage-loadout-grid,.stage-loadout-enemy-grid\{[^}]*grid-template-columns:repeat\(auto-fill,94px\)/s);
  assert.match(theme, /@media\s*\(min-width:1051px\) and \(max-height:850px\)/);
  assert.match(theme, /\.stage-loadout-grid,.stage-loadout-enemy-grid\{max-height:146px;overflow-y:auto/);
});

test("Stage 1 plant and monster thumbnails use a portrait frame canvas", () => {
  const page = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
  const sprite = readFileSync(new URL("../app/components/SpriteThumbnail.jsx", import.meta.url), "utf8");
  const studio = readFileSync(new URL("../app/components/StudioAssetThumbnail.jsx", import.meta.url), "utf8");
  assert.equal((page.match(/viewportWidth=\x7b66\x7d viewportHeight=\x7b78\x7d/g) || []).length, 6, "collection, selected and monster cards all use the same larger portrait art viewport");
  assert.equal((page.match(/fitPadding=\x7b2\x7d/g) || []).length, 3);
  assert.equal((page.match(/thumbnailPadding=\x7b2\x7d/g) || []).length, 3);
  assert.match(sprite, /sizeWidth \* fitPadding \/ visibleWidth/);
  assert.match(studio, /thumbnailPadding\);/);
  assert.match(sprite, /viewportWidth = 96, viewportHeight = 96/);
  assert.match(sprite, /canvas\.width = sizeWidth;[\s\S]*canvas\.height = sizeHeight;/);
  assert.match(studio, /width: viewportWidth, height: viewportHeight/);
  assert.match(studio, /viewportWidth = 96, viewportHeight = 96/);
});

test("Stage 1 selector stacks selectable plants above a read-only monster preview at every breakpoint", () => {
  const page = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8");
  assert.ok(page.indexOf('className="stage-loadout-plant-panel') < page.indexOf('className="stage-loadout-enemy-panel'));
  assert.ok(page.indexOf('className="stage-loadout-enemy-panel') > page.indexOf('className="stage-loadout-plant-panel'), "monster preview follows the plant collection");
  const workspaceStart = page.indexOf('<div className="stage-loadout-workspace">');
  const plantPanel = page.indexOf('className="stage-loadout-plant-panel');
  const enemyPanel = page.indexOf('className="stage-loadout-enemy-panel');
  const workspaceEnd = page.indexOf("</div>\n\n        <div className=\"stage-loadout-loadout\">");
  assert.ok(workspaceStart < plantPanel && plantPanel < enemyPanel && enemyPanel < workspaceEnd, "both panels remain grouped in the main selection workspace");
  assert.match(page, /<article className="stage-loadout-enemy-card"/);
  assert.doesNotMatch(page, /stage-loadout-enemy-card[^>]*onClick|onClick=\{[^}]*toggleMonster/);
  assert.match(theme, /\.stage-loadout-workspace\{[^}]*display:grid;grid-template-columns:minmax\(0,1\.65fr\) minmax\(350px,\.95fr\)/);
  assert.match(theme, /\.stage-loadout-plant-panel\{[^}]*width:min\(1280px,100%\)/);
  assert.match(theme, /\.stage-loadout-enemy-panel\{[^}]*width:min\(520px,100%\)/);
});


test("Choose Your Plants uses the extracted transparent fantasy UI assets", () => {
  const assetRoot = new URL("../public/assets/ui/choose-plants/", import.meta.url);
  const names = [
    "outer-frame.png", "title-plaque.png", "monster-panel.png", "stone-panel.png",
    "portrait-card-frame-a.png", "portrait-card-frame-b.png", "start-battle-button.png",
    "wooden-label-plaque.png", "wooden-divider.png", "round-frame.png", "selection-checkmark.png",
  ];
  for (const name of names) {
    const png = readFileSync(new URL(name, assetRoot));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], name + " must be a valid PNG");
    let offset = 8;
    let hasTransparency = png[25] === 4 || png[25] === 6;
    while (offset + 12 <= png.length) {
      const chunkLength = png.readUInt32BE(offset);
      const chunkType = png.toString("ascii", offset + 4, offset + 8);
      if (chunkType === "tRNS") hasTransparency = true;
      offset += chunkLength + 12;
      if (chunkType === "IEND") break;
    }
    assert.ok(hasTransparency, name + " must retain PNG alpha transparency (RGBA or indexed tRNS)");
  }
  const theme = readFileSync(new URL("../app/stage/1/select/selection-screen.css", import.meta.url), "utf8");
  for (const name of ["outer-frame.png", "title-plaque.png", "monster-panel.png", "stone-panel.png", "portrait-card-frame-b.png", "start-battle-button.png", "wooden-label-plaque.png", "wooden-divider.png", "selection-checkmark.png"]) {
    assert.ok(theme.includes("/assets/ui/choose-plants/" + name), "screen must use " + name);
  }
});
