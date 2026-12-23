import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const editor=readFileSync(new URL("../app/studio/battle-hud/BattleHudEditor.jsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../app/studio/battle-hud/battle-hud-editor.css",import.meta.url),"utf8");
const battle=readFileSync(new URL("../game/scenes/BattleScene.js",import.meta.url),"utf8");
const game=readFileSync(new URL("../app/game/page.js",import.meta.url),"utf8");
const phaser=readFileSync(new URL("../game/PhaserGame.jsx",import.meta.url),"utf8");
const manifest=readFileSync(new URL("../public/assets/asset-manifest.json",import.meta.url),"utf8");
test("the Studio preview embeds the real production Phaser scene and its stage assets",()=>{
 assert.match(editor,/className=\{"bh-live-battle"/);
 assert.match(editor,/studioHudPreview=1/);
 assert.match(editor,/farm-studio-battle-hud-layout/);
 assert.match(css,/\.bh-live-battle/);
 assert.match(battle,/studioQuery\.get\("studioHudPreview"\)/);
 assert.match(manifest,/farmer-idle/);
 assert.match(game,/studioHudEditorPreview/);
 assert.match(phaser,/fullscreenAvailable && !studioHudEditorPreview/);
});
test("plant cards and farmer are rendered by the game rather than editor stand-ins",()=>{
 assert.match(editor,/plant-card-/);
 assert.match(editor,/\["farmer","شخصية المزارع"/);
 assert.doesNotMatch(editor,/bh-plant-card-art|bh-plant-card-cost|bh-farmer-preview/);
 assert.match(editor,/className=\{"bh-live-battle"/);
});
