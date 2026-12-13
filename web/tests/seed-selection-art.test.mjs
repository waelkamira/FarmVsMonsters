import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const selectionPage = readFileSync(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const gamePage = readFileSync(new URL("../app/game/page.js", import.meta.url), "utf8");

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
  const cutoutImport = readFileSync(new URL("../app/studio/cutout-import/page.jsx", import.meta.url), "utf8");
  const plantImport = readFileSync(new URL("../app/studio/plant-package-import/page.jsx", import.meta.url), "utf8");
  assert.match(stageSelector, /<SpriteThumbnail src=\{plant\.image\}[^>]*fit="contain"/);
  assert.match(stageSelector, /<StudioAssetThumbnail asset=\{plant\}[^>]*thumbnailFit="contain"/);
  assert.doesNotMatch(stageSelector, /<img src=\{plant\.image\} alt="" \/>/);
  assert.match(cutoutImport, /<StudioAssetThumbnail asset=\{asset\}[^>]*thumbnailFit="contain"/);
  assert.match(plantImport, /<StudioAssetThumbnail asset=\{asset\}[^>]*thumbnailFit="contain"/);
});
