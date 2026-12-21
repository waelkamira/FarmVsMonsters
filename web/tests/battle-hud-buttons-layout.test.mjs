import test from "node:test";
import assert from "node:assert/strict";
import { BATTLE_HUD_BUTTONS, BATTLE_HUD_BUTTON_X, BATTLE_HUD_TOUCH_TARGET_SIZE, layoutBattleHudButtons } from "../game/scenes/BattleHudButtons.js";

test("battle HUD keeps a single registry for all secondary actions",()=>{
  assert.equal(BATTLE_HUD_BUTTON_X,1060);
  assert.equal(BATTLE_HUD_BUTTONS.length,9);
  assert.equal(BATTLE_HUD_TOUCH_TARGET_SIZE,76);
  const keys=BATTLE_HUD_BUTTONS.map(({key})=>key);
  assert.deepEqual(keys,["pauseControl","settingsControl","speedControl","audioButton","collectionMenuControl","inventoryControl","quickPlantsButton","quickAdventuresButton","quickMonstersButton"]);
  assert.equal(new Set(keys).size,keys.length);
});

test("the reference layout exposes pause, speed, and settings at the top right",()=>{
  const makeControl=()=>({active:true,visible:true,setPosition(x,y){this.x=x;this.y=y;return this;},setDepth(d){this.depth=d;return this;},setVisible(v){this.visible=v;return this;},disableInteractive(){this.interactive=false;return this;}});
  const scene=Object.fromEntries(BATTLE_HUD_BUTTONS.map(({key})=>[key,makeControl()]));
  scene.battleMenuControl=makeControl(); scene.audioMenu=makeControl();
  assert.deepEqual(layoutBattleHudButtons(scene),["pauseControl","speedControl","settingsControl"]);
  assert.deepEqual([scene.pauseControl.x,scene.speedControl.x,scene.settingsControl.x],[936,1005,1074]);
  for(const key of ["pauseControl","speedControl","settingsControl"]){assert.equal(scene[key].visible,true);assert.equal(scene[key].y,52);assert.equal(scene[key].depth,82);}
  for(const key of ["audioButton","collectionMenuControl","inventoryControl","quickPlantsButton","quickAdventuresButton","quickMonstersButton","battleMenuControl"]) assert.equal(scene[key].visible,false,key);
  assert.deepEqual(scene.audioMenuBounds,{left:770,right:1080,top:190,bottom:480});
});

test("layout tolerates controls that are not present yet",()=>{
  const scene={}; assert.deepEqual(layoutBattleHudButtons(scene),[]);
  assert.deepEqual(scene.audioButtonBounds,{left:1020,right:1100,top:0,bottom:70});
});

test("BattleScene loads and places the transparent HUD artwork",async()=>{
  const {readFileSync}=await import("node:fs");
  const scene=readFileSync(new URL("../game/scenes/BattleScene.js",import.meta.url),"utf8");
  for(const key of ["selected-plant-frame","plant-list-frame","loadout-dock","pause-button-frame","speed-button-frame","settings-button-frame","wave-progress-frame","base-health-frame","shovel","magic-card","plant-card-ready","plant-card-selected"]) assert.ok(scene.includes("/assets/battle-hud/"+key+".webp"),key);
  assert.match(scene,/const packetX = 77/);
  assert.match(scene,/const packetStartY = 292/);
  assert.match(scene,/const packetGap = 69/);
  assert.match(scene,/card\.setScale\(0\.72\)/);
  assert.match(scene,/portrait\.setDisplaySize\(43, 48\)/);
  assert.match(scene,/battleInstructionHint = this\.add\.text\([\s\S]*?606/);
});
