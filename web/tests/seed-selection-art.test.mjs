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
  assert.doesNotMatch(selectionPage, /pineapple|hazelnut|mango|snow-thrower|mushroom|pumpkin/);
});

test("sprite-sheet card viewport crops the first frame from Studio artwork", () => {
  assert.match(styles, /\.seed-select-art\.is-sprite-sheet\s*\{[^}]*overflow:hidden;[^}]*aspect-ratio:1 \/ 1/s);
  assert.match(styles, /\.seed-select-art\.is-sprite-sheet img\s*\{[^}]*width:300%;[^}]*height:300%;[^}]*object-position:0 0;/s);
});

test("one-frame Studio assets render as complete images without sprite-sheet cropping", () => {
  assert.match(selectionPage, /spriteSheet: Boolean\(plant\.spriteSheet\)/);
  assert.match(selectionPage, /frameCount: Number\(plant\.frameCount\)/);
  assert.match(selectionPage, /image: plant\.path/);
});


test("seed selection uses the unified lime glass visual system and clear primary/secondary actions", () => {
  assert.match(styles, /\.seed-select-panel\s*\{[^}]*background:linear-gradient\(145deg,rgba\(250,248,224/);
  assert.match(styles, /\.seed-select-card\s*\{[^}]*background:linear-gradient\(180deg,#F7F76E 0%,#68B301 100%\)!important/s);
  assert.match(styles, /\.seed-select-start\s*\{[^}]*background:linear-gradient\(180deg,#F7F76E 0%,#68B301 100%\)/s);
  assert.match(styles, /\.seed-select-secondary\s*\{[^}]*background:linear-gradient\(145deg,rgba\(255,255,255/);
  assert.match(selectionPage, /className="seed-select-secondary"><span aria-hidden="true">←<\/span>/);
  assert.match(selectionPage, /className="seed-select-start"[^>]*>[\s\S]*<span aria-hidden="true">⚔<\/span>/);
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
  assert.match(spriteThumbnail, /Math\.min\(size \/ frameWidth, size \/ frameHeight\)/);
  assert.match(spriteThumbnail, /\(size - width\) \/ 2, \(size - height\) \/ 2/);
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
  assert.match(selectionPage, /<strong dir="ltr">\{selectedPlants\.length\} \/ \{MAX_SEEDS\}<\/strong>/);
  assert.match(selectionPage, /<span dir="ltr">\{selectedPlants\.length\} \/ \{MAX_SEEDS\}<\/span>/);
  assert.match(selectionPage, /studio-monster-catalog\.json/);
  assert.match(selectionPage, /configuredStage\?\.monsters/);
  assert.match(selectionPage, /seed-select-enemy-card/);
  assert.match(selectionPage, /monster-1-f6a634ee5961ae00bead443aea7ba9e6a4e0e16a5a929e89d24c304d38c32ecf\.png/);
  assert.match(styles, /\.seed-select-grid-reference\s*\{[^}]*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/s);
  assert.match(styles, /\.seed-select-enemy-art img\s*\{[^}]*object-fit:contain/s);
  assert.match(styles, /\.seed-select-status-reference strong[^}]*unicode-bidi:isolate/);
});


test("stage selector resolves each configured monster preview from the stage-scoped asset roster", () => {
  assert.match(selectionPage, /stageSettings\?\.monsterAssets/);
  assert.match(selectionPage, /mergedMonsterCatalog\.get\(String\(group\.id/);
  assert.match(stageRoute, /monsterPreviews=monsterAssets\.filter/);
  assert.match(stageRoute, /referencedMonsterIds/);
  assert.match(styles, /\.seed-select-enemy-grid\s*\{[^}]*grid-template-columns:repeat\(auto-fill,minmax\(230px,270px\)\)/s);
});


test("Stage 1 selector compacts its desktop cards and keeps overflow inside the plant catalog", () => {
  const theme = readFileSync(new URL("../app/game-glass-theme.css", import.meta.url), "utf8");
  assert.match(theme, /\.seed-select-shell\.seed-select-reference\s*\{[^}]*height:\s*100svh;[^}]*overflow:\s*hidden/s);
  assert.match(theme, /\.seed-select-panel\.seed-select-panel-reference\s*\{[^}]*height:\s*calc\(100svh - 66px\);[^}]*min-height:\s*0;[^}]*overflow:\s*hidden/s);
  assert.match(theme, /\.seed-select-grid-reference\s*\{[^}]*flex:\s*1 1 auto;[^}]*overflow-y:\s*auto/s);
  assert.match(theme, /\.seed-select-enemy-card\s*\{[^}]*min-height:\s*0;[^}]*padding:\s*4px 6px/s);
  assert.match(theme, /\.seed-select-grid-reference \.seed-select-card\s*\{[^}]*min-height:\s*72px !important/s);
});


test("Stage 1 desktop selector balances plant cards and gives configured monsters a real preview card", () => {
  const theme = readFileSync(new URL("../app/game-glass-theme.css", import.meta.url), "utf8");
  const rebuild = theme.slice(theme.lastIndexOf("Stage 1 selector: balanced desktop composition"));
  assert.match(rebuild, /\.seed-select-enemy-grid\s*\{[^}]*display:\s*flex;[^}]*justify-content:\s*center/s);
  assert.match(rebuild, /\.seed-select-enemy-card\s*\{[^}]*flex:\s*0 1 190px;[^}]*min-height:\s*126px/s);
  assert.match(rebuild, /\.seed-select-enemy-art\s*\{[^}]*height:\s*76px/s);
  assert.match(rebuild, /\.seed-select-grid-reference\s*\{[^}]*display:\s*flex !important;[^}]*justify-content:\s*space-evenly/s);
  assert.match(rebuild, /\.seed-select-grid-reference \.seed-select-card\s*\{[^}]*min-height:\s*142px !important;[^}]*height:\s*142px/s);
  assert.match(rebuild, /\.seed-select-grid-reference \.seed-select-card \.seed-select-cost\s*\{[^}]*display:\s*inline-flex/s);
});


test("Stage 1 selector uses 30x50 plant and monster artwork with no scrollable catalog", () => {
  const page = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../app/game-glass-theme.css", import.meta.url), "utf8");
  const redesign = theme.slice(theme.lastIndexOf("Stage 1 selector — rebuilt as a compact"));
  assert.match(page, /className="seed-select-workspace"/);
  assert.match(page, /seed-select-compact-panel/);
  assert.match(page, /seed-select-card-meta/);
  assert.match(page, /seed-select-enemy-meta/);
  assert.match(redesign, /width:\s*30px !important;[^}]*height:\s*50px !important/s);
  assert.match(redesign, /grid-template-columns:\s*repeat\(auto-fit,minmax\(112px,1fr\)\)/);
  assert.match(redesign, /overflow:\s*hidden !important/);
  assert.doesNotMatch(redesign, /overflow-y:\s*auto|overflow-x:\s*auto|overflow:\s*scroll/);
});
