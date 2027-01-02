import {resolveStageMonsterGroupSpawnStep, findNextConfiguredMonsterWave, resolveMonsterLaneStep} from "../game/rules/combatSimulation.mjs";
import {validateStageEncounterConfig} from "../game/studio/stageEncounterConfig.mjs";
import {getStageAssetReferences} from "../game/studio/stageMonsterReferences.mjs";
import {planDeletion} from "../game/studio/assetDeletion.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname,resolve} from "node:path";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const read=path=>readFileSync(resolve(root,path),"utf8");

test("Studio exposes dedicated stage monster and plant management screens",()=>{
 const studio=read("app/studio/page.js");
 const navigation=read("app/studio/StudioNavigation.jsx");
 assert.match(navigation,/href: "\/studio\/stages\/monsters"/);
 assert.match(navigation,/href: "\/studio\/stages\/plants"/);
 assert.match(read("app/studio/stages/monsters/page.js"),/kind="monster"/);
 assert.match(read("app/studio/stages/plants/page.js"),/kind="plant"/);
});

test("stage roster controls inherit recipe defaults and keep hiding separate from asset deletion",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.match(manager,/const stageRecipe=getStageDifficultyRecipe\(stage\)/);
 assert.match(manager,/quantity:isMonster\?stageRecipe\.monster\.count:stageRecipe\.plant\.count/);
 assert.match(manager,/const setQuantity=value=>setEntryDraftField\("quantity",value\)/);
 assert.doesNotMatch(manager,/useEffect\(\(\)=>\{\s*setQuantity/);
 assert.match(manager,/count:quantity/);
 assert.doesNotMatch(manager,/backgroundChoices|selectedBackground|stageSettings\.background|updateStageSettings\(\{background/);
 assert.match(manager,/isMonster\?\{key:makeKey\(\),wave,spawnIntervalMs:interval,firstSpawnDelayMs:delay,hpMultiplier:hp,speedMultiplier:speed,damageMultiplier:damage,attackIntervalMultiplier:attack\}:\{visible:true,unlocked:true,hpMultiplier:plantHp,damageMultiplier:plantDamage,attackCountMultiplier:plantAttackCount/);
 assert.match(manager,/monsters:\(stageConfig\.monsters\|\|\[\]\)\.map\(\(\{visible,unlocked,\.\.\.monster\}\)=>monster\)/);
 assert.match(manager,/entry\.enabled===false/);
 assert.match(manager,/التحكم هنا خاص بالمرحلة المحددة/);
 assert.match(manager,/spawnIntervalMs/);
 assert.match(manager,/async function testStage\(\)/);
 assert.match(manager,/await persistConfig\(\);\s*await prepareStageDraftAssets\(\);\s*previewWindow\.navigate\(\)/);
 assert.match(manager,/disabled=\{busy\|\|loading\}/);
 assert.match(manager,/hpMultiplier/);
});

test("battle consumes configured monster counts, timings, strength and plant limits",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/stage-encounter-config/);
 assert.match(battle,/new URLSearchParams\(window\.location\.search\)\.get\("stage"\)/);
 assert.match(battle,/stages\?\.\[String\(this\.stageNumber\)\]/);
 assert.match(battle,/this\.totalWaves = this\.stageWaveCount/);
 assert.match(battle,/this\.stageNumber === 1 && this\.wave === this\.totalWaves/);
 assert.doesNotMatch(battle,/if \(this\.stageNumber !== 1\)\s*\{\s*this\.endGame\(true\)/);
 assert.match(battle,/getStageWaveSize/);
 assert.match(battle,/totalConfiguredMonsters/);
  assert.match(battle,/resolveStageMonsterGroupSpawnStep\(\{/);
  assert.match(read("game/rules/combatSimulation.mjs"),/spawnIntervalMs/);
 assert.match(battle,/stageEntry\.hpMultiplier/);
 assert.match(battle,/stageEntry\.speedMultiplier/);
 assert.match(battle,/stagePlantRosterConfigured/);
 assert.match(battle,/stagePlantEntry\.count/);
});

test("stage seed selection respects only enabled plants for a configured stage",()=>{
 const selection=read("app/stage/1/select/page.js");
 assert.match(selection,/const stageRosterConfigured = true/);
 assert.match(selection,/entry\.enabled !== false/);
 assert.match(selection,/new URLSearchParams\(window\.location\.search\)\.get\("stage"\)/);
 assert.match(selection,/stages\?\.\[String\(activeStage\)\]/);
 assert.match(selection,/if \(studioPlaytest\) \{\s*const selectedIds = selectedPlants\.map/);
 assert.match(selection,/router\.push\("\/game\?stage=" \+ stageNumber \+ "&studioPlaytest=1&studioStageSelection="/);
 assert.match(selection,/const saved = isStudioPlaytest \? null : JSON\.parse/);
 assert.match(selection,/setStagePlantsConfigured\(useStageRoster\)/);
 assert.match(selection,/farmVsMonsters\.selectedPlants\.stage\.\" \+ activeStage/);
 assert.match(selection,/window\.localStorage\.setItem\("farmVsMonsters\.selectedPlants\.stage\." \+ stageNumber, savedSelection\)/);
 assert.match(selection,/selectedPlants\.length < 1/);
});

test("configured first spawn delay uses Studio group timing and final wave has no boss trigger",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.doesNotMatch(battle,/spawnTimer|firstStageMonster|firstMonsterSpawnDelayMs|nextWaveSpawnDelayMs/);
 assert.match(battle,/resolveStageMonsterGroupSpawnStep/);
 assert.match(read("game/rules/combatSimulation.mjs"),/firstSpawnDelayMs/);
 assert.match(battle,/this\.stageWaveElapsedMs = groupStep\.elapsedMs/);
 assert.match(battle,/stageMonsterRosterConfigured = true/);
 assert.doesNotMatch(battle,/dragon|beginDragonEncounter/i);
 assert.doesNotMatch(battle,/this\.wave === 5 && this\.spawnedThisWave === 2/);
});


test("BattleScene loads the selected stage farmer atlas and authored animation ranges",()=>{
 const battle=read("game/scenes/BattleScene.js");
 const api=read("app/api/studio/stage-encounters/route.js");
 assert.match(api,/farmerAssets/);
 assert.match(battle,/stagePayload\.farmerAssets/);
 assert.match(battle,/selectedFarmer\.atlasFormat === "sprite-sheet-json"/);
 assert.match(battle,/custom-trimmed-atlas-json/);
 assert.match(battle,/stageFarmerCustomTrimmedAtlas === true/);
 assert.match(battle,/added\.setTrim\(Number\(frame\.logicalWidth\)/);
 assert.match(battle,/if \(!this\.anims\.exists\(key\)\) return/);
 assert.match(battle,/const stateKeys = \{ walk: "farmer-walk", attack: "farmer-attack", hurt: "farmer-hit", death: "farmer-death" \}/);
 assert.match(battle,/this\.stageFarmerAtlasAnimations = selectedFarmer\.atlasAnimations/);
 assert.match(battle,/authoredClip\?\.frames/);
 assert.match(battle,/stageFarmerAtlasFrames\.findIndex/);
 assert.match(battle,/stageFarmerAtlasAnimations = null/);
 assert.match(battle,/stageFarmerAtlasFrames = \[\]/);
 assert.match(battle,/farmerTextureUrl = selectedFarmer\?\.previewUrl \|\| selectedFarmer\?\.path/);
 assert.match(battle,/stageFarmerScaleMultiplier/);
 assert.match(battle,/stageFarmerFlipX/);
 assert.match(read("app/fx-studio/AtlasFolderImport.jsx"),/selectedCharacter\.type === "farmer"/);
 assert.match(read("app/api/studio/assets/route.js"),/farmerProfile/);
 assert.match(api,/atlasFormat==="sprite-sheet-json"/);
 assert.match(api,/atlasFormat==="custom-trimmed-atlas-json"/);
 assert.match(battle,/generateFrameNumbers\(texture, \{ frames \}\)/);
});

test("farmer deletion removes its Atlas and owned audio files but is blocked while assigned to a stage",()=>{
 const farmer={id:"farmer-one",type:"farmer",status:"draft",path:"/assets/farmers/farmer-one.png",atlasMetadataPath:"/assets/farmers/farmer-one.json"};
 const audio={id:"farmer-one-walk",type:"audio",status:"draft",path:"/assets/audio/farmer-one-walk.ogg",ownerAssetId:"farmer-one"};
 const assigned=planDeletion("farmer-one",{assets:[farmer,audio],stageConfig:{stages:{"2":{farmerId:"farmer-one"}}}});
 assert.equal(assigned.canDelete,false);
 assert.ok(assigned.affectedStages.some(stage=>stage.stageId==="2"));
 const unassigned=planDeletion("farmer-one",{assets:[farmer,audio],stageConfig:{stages:{"2":{farmerId:null}}}});
 assert.equal(unassigned.canDelete,true);
 assert.ok(unassigned.filesToDelete.includes(farmer.path));
 assert.ok(unassigned.filesToDelete.includes(farmer.atlasMetadataPath));
 assert.ok(unassigned.filesToDelete.includes(audio.path));
});

test("farmer references participate in stage deletion safety and draft preparation",()=>{
 const refs=read("game/studio/stageMonsterReferences.mjs");
 const deletion=read("game/studio/assetDeletion.mjs");
 const draft=read("game/studio/stageDraftAssets.mjs");
 assert.match(refs,/stage\?\.farmerId/);
 assert.match(deletion,/kind: "farmer"/);
 assert.match(draft,/type: "farmer"/);
});

test("farmers are manageable Studio assets and selected farmers must be release-ready",()=>{
 const studio=read("app/studio/page.js");
 const gate=read("game/studio/stageReleaseGate.mjs");
 const catalog=read("game/studio/catalogRecords.mjs");
 assert.match(studio,/\["farmer","مزارع","🧑‍🌾"\]/);
 assert.match(gate,/requireRecord\(\{ id: stage\.farmerId \}, "farmer", missingFarmers\)/);
 assert.match(catalog,/\["plant", "monster", "farmer", "background"\]/);
});

test("each stage supports one optional farmer selected from the farmer library",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 const configModule=read("game/studio/stageEncounterConfig.mjs");
 const api=read("app/api/studio/stage-encounters/route.js");
 const atlas=read("app/fx-studio/AtlasFolderImport.jsx");
 assert.match(manager,/farmerChoices=availableAssets\.filter\(asset=>asset\.type==="farmer"/);
 assert.match(manager,/stage-roster-farmer-library/);
 assert.match(manager,/لا يوجد مزارع موحّد جاهز للاختيار بعد/);
 assert.match(manager,/\{kind!=="monster"&&<section className="stage-roster-picker stage-roster-farmer-library"/);
 assert.match(manager,/farmerChoices\.map\(asset=>/);
 assert.match(manager,/aria-pressed=\{stageSettings\.farmerId===asset\.id\}/);
 assert.match(manager,/updateStageSettings\(\{farmerId:stageSettings\.farmerId===asset\.id\?null:asset\.id\}\)/);
 assert.doesNotMatch(manager,/مزارع المرحلة<select/);
 assert.match(configModule,/farmerId/);
 assert.match(api,/INVALID_STAGE_FARMER_REFERENCES/);
 assert.match(read("app/api/studio/assets/route.js"),/FARMER_ATLAS_FORMAT_UNSUPPORTED/);
 assert.deepEqual(getStageAssetReferences({stages:{"3":{farmerId:"farmer-one"}}},"farmer-one"),[{stageId:"3",kind:"farmer",enabled:true}]);
 assert.match(atlas,/option value="farmer">مزارع/);
 const legacy=validateStageEncounterConfig({version:1,stages:{1:{monsters:[],plants:[],background:"/assets/backgrounds/farm-battlefield-clean.svg",published:false}}});
 assert.equal(Object.hasOwn(legacy.stages["1"],"farmerId"),false);
 const valid=validateStageEncounterConfig({version:1,stages:{1:{monsters:[],plants:[],farmerId:"farmer-one",background:"/assets/backgrounds/farm-battlefield-clean.svg",published:false}}});
 assert.equal(valid.stages["1"].farmerId,"farmer-one");
 assert.throws(()=>validateStageEncounterConfig({version:1,stages:{1:{monsters:[],plants:[],farmerId:"bad id",background:"/assets/backgrounds/farm-battlefield-clean.svg"}}}),/farmerId is invalid/);
});

test("stage encounter PATCH configuration validation rejects malformed updates without changing stored data",()=>{
 const existing={version:1,stages:{1:{monsters:[{id:"monster-1",count:2,wave:1,enabled:true}],plants:[{id:"nut-shooter-level-1",count:1,visible:true,enabled:true,unlocked:true}],background:"/assets/backgrounds/farm-battlefield-clean.svg",published:false,monstersConfigured:true,plantsConfigured:true}}};
 const stored=structuredClone(existing);
 assert.throws(()=>validateStageEncounterConfig(null),/Stage configuration must be a JSON object/);
 assert.throws(()=>validateStageEncounterConfig({}),/Unsupported stage configuration version/);
 assert.throws(()=>validateStageEncounterConfig({version:1,stages:{}}),/at least one stage/);
 assert.throws(()=>validateStageEncounterConfig({version:1,stages:{1:{monsters:"bad",plants:[]}}}),/monster and plant arrays/);
 assert.throws(()=>validateStageEncounterConfig({version:1,stages:{1:{monsters:[{id:"bad id",count:1,wave:1,enabled:true}],plants:[],background:"/assets/backgrounds/test.svg",published:false,monstersConfigured:true,plantsConfigured:true}}}),/invalid id/);
 assert.deepEqual(existing,stored);
 const valid=validateStageEncounterConfig(existing);
 assert.equal(valid.stages["1"].monsters[0].id,"monster-1");
 assert.equal(valid.stages["1"].monsters[0].count,2);
});

test("stage encounter PATCH route rejects missing config and safe unexpected errors",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 assert.match(api,/!Object\.prototype\.hasOwnProperty\.call\(body,"config"\)/);
 assert.match(api,/validateStageEncounterConfig\(body\.config\)/);
 assert.match(api,/INVALID_STAGE_CONFIG/);
 assert.match(api,/console\.error\("\[stage-encounters\] Failed to save stage settings\."/);
 assert.match(api,/STAGE_SAVE_FAILED/);
 assert.match(api,/LOCAL_WORKSPACE_REQUIRED/);
 assert.doesNotMatch(api,/catch\(error\)\{return NextResponse\.json\(\{error:error\.message/);
});

test("stage persistence UI reports pending, local-only, and stale-save states without remote-sync status",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.match(manager,/Pending local save · Not yet persisted/);
 assert.match(manager,/Save failed · Local draft preserved/);
 assert.match(manager,/Saved locally · Not synchronized/);
 assert.match(manager,/Remote save result unverified · Reload remote settings before retrying/);
 assert.doesNotMatch(manager,/Syncing to studio\/assets|Synced to studio\/assets|Syncing with Studio source branch|Synced remotely/);
 assert.doesNotMatch(manager,/fetch\("\/api\/studio\/source-sync"/);
 assert.match(manager,/stageReferences=\{farmerId:stageSettings\.farmerId\|\|null,plants:\(stageSettings\.plants\|\|\[\]\)/);
 assert.match(manager,/getStageDraftAssetsToPrepare\(stageReferences,availableAssets\)/);
 assert.match(manager,/const configToSave=\{version:config\.version,schemaVersion:config\.schemaVersion\|\|"1\.0",stages:Object\.fromEntries/);
 assert.match(manager,/requestStageEncounterSave\(configToSave,sha\)/);
 assert.doesNotMatch(manager,/const configToSave=\{\.\.\.config,stages:/);
 assert.match(manager,/needsRemoteVerification/);
 assert.match(manager,/reconcileUnverifiedStageSave\(cd,draft\)/);
 assert.doesNotMatch(manager,/for\(let attempt=0;attempt<3;attempt\+\+\)/);
 assert.match(manager,/await load\(\)/);
 assert.match(manager,/storage!=="local"\?"افتح مساحة Studio المحلية للحفظ":"حفظ محلي فقط"/);
});

test("stage publish endpoint validates prerequisites and only marks a local stage draft for the centralized release",()=>{
 const route=read("app/api/studio/stage-release/route.js");
 const post=route.slice(route.indexOf("export function createStageReleasePostHandler"));
 assert.match(post,/evaluateStagePublishPrerequisites/);
 assert.match(post,/writeLocalJsonAtomically/);
 assert.match(post,/published:true/);
 assert.doesNotMatch(post,/studio-release\.yml\/dispatches/);
 assert.match(route,/publishedConfig\(token,"main"\)/);
});

test("all configured stages can finish directly after their final wave",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/won = Boolean\(won\)/);
 assert.doesNotMatch(battle,/if \(won && this\.stageNumber === 1\)/);
 assert.match(battle,/A local victory is a playtest result/);
});


test("configured stages support ten waves through Studio group schedules",()=>{
 const groups=[
  {wave:6,count:2,firstSpawnDelayMs:0,spawnIntervalMs:900},
  {wave:10,count:1,firstSpawnDelayMs:300,spawnIntervalMs:500}
 ];
 assert.equal(findNextConfiguredMonsterWave(groups,1,10),6);
 assert.equal(findNextConfiguredMonsterWave(groups,7,10),10);
 const step=resolveStageMonsterGroupSpawnStep({
  groups:[groups[0]],
  progress:[{spawned:0}],
  elapsedMs:0,
  deltaMs:16
 });
 assert.equal(step.dueSpawns.length,1);
 assert.equal(step.dueSpawns[0].groupIndex,0);
});

test("configured first-spawn delays are measured from the beginning of each wave",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.doesNotMatch(battle,/spawnTimer|firstStageMonster/);
 assert.match(battle,/resolveStageMonsterGroupSpawnStep/);
 assert.match(battle,/stageWaveElapsedMs = 0/);
 assert.match(read("game/rules/combatSimulation.mjs"),/firstSpawnDelayMs/);
 assert.match(battle,/this\.stageWaveElapsedMs = groupStep\.elapsedMs/);
 assert.match(battle,/spawnMonster\(this\.spawnedThisWave, stageEntry\)/);
});


test("stage roster management shows real plant and monster artwork for library and configured entries",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.doesNotMatch(manager,/BUILTIN_IMAGES|BUILT_INS|BUILTIN_SHEETS|BUILTIN_MONSTER_SHEETS/);
 assert.match(manager,/resolveThumbnailSources\(asset\)/);
 assert.doesNotMatch(manager,/resolveThumbnailSources\(\{\.\.\.asset,path:/);
 assert.match(manager,/stage-roster-asset-grid/);
 assert.match(manager,/setSelectedId\(asset\.id\);add\(asset\.id\)/);
 assert.match(manager,/typeof assetId!=="string"\|\|!assetId\.trim\(\)/);
 assert.match(manager,/className="stage-roster-picker"[\s\S]*onClick=\{\(\)=>add\(\)\}/);
 assert.doesNotMatch(manager,/اختر \{isMonster\?"الوحش":"النبتة"\}<select/);
 assert.match(manager,/<AssetImage asset=\{asset\} kind=\{(?:kind|currentKind)\}/);
 assert.match(manager,/findStageRosterAsset\(availableAssets,currentKind,entry\.id\)/);
 assert.match(manager,/return available;/);
 assert.doesNotMatch(manager,/radish|electric-mushroom/);
 const styles=read("app/studio/stage-roster.css");
 assert.match(styles,/\.stage-roster-image/);
 assert.match(styles,/\.stage-roster-asset-card\.is-selected/);
});

test("stage roster saves remain connected to the same runtime encounter API",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 const battle=read("game/scenes/BattleScene.js");
 const selection=read("app/stage/1/select/page.js");
 assert.match(manager,/fetch\("\/api\/studio\/stage-encounters"/);
 assert.match(manager,/method:"PATCH"/);
 assert.match(battle,/this\.load\.json\("stage-encounter-config", "\/api\/studio\/stage-encounters"\)/);
 assert.match(selection,/fetch\("\/api\/studio\/stage-encounters"/);
});

test("Studio stage playtests bypass the campaign-only second seed picker",()=>{
 const gamePage=read("app/game/page.js");
 assert.match(gamePage,/const stageParam = new URLSearchParams\(locationSearch\)\.get\("stage"\)/);
 assert.match(gamePage,/const isStagePlaytest = stageParam !== null && Number\.isInteger\(Number\(stageParam\)\) && Number\(stageParam\) >= 1/);
 assert.match(gamePage,/useSyncExternalStore\(subscribeToLocation, getLocationSearchSnapshot/);
 assert.match(gamePage,/const showBattle = battleStarted \|\| \(isStagePlaytest && \(!studioPlaytestRequested \|\| authorizedStudioPlaytest\)\)/);
 assert.doesNotMatch(gamePage,/would overwrite Studio-selected plants/);
});

test("battle seed bank uses the configured stage roster instead of campaign unlocks",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/const stageAllowedTypes = this\.stagePlantRosterConfigured/);
 assert.match(battle,/stageAllowedTypes\.has\(type\)/);
 assert.match(battle,/import \{ canonicalPlantId \} from "\.\.\/studio\/plantIdentity\.mjs"/);
 assert.match(battle,/canonicalPlantId\(entry\.id\)/);
 assert.match(battle,/const stageAllowedTypes = this\.stagePlantRosterConfigured/);
 assert.match(battle,/requestedLoadout\.filter\(\(type\) => availableTypes\.has\(type\)\)/);
 assert.doesNotMatch(battle,/if \(!this\.stagePlantRosterConfigured && !this\.isStudioPlaytest\) \{/);
});


test("configured stage rosters override campaign locks and control plant presence and unlock state",()=>{
 const battle=read("game/scenes/BattleScene.js");
 const selection=read("app/stage/1/select/page.js");
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.match(read("game/studio/stagePlaytestWindow.mjs"),/studioPlaytest=1/);
 assert.match(selection,/get\("studioPlaytest"\) === "1" && studioSession\?\.authenticated === true/);
 assert.match(selection,/fetch\("\/api\/studio\/session"/);
 assert.match(read("app/game/page.js"),/fetch\("\/api\/studio\/session"/);
 assert.match(read("app/game/page.js"),/blockStudioPlaytest/);
 assert.doesNotMatch(selection,/const publishedStage/);
 assert.match(selection,/const safeUnlocked = useStageRoster/);
 assert.match(selection,/\? \[\.\.\.new Set\(stageUnlockedIds\)\]/);
 assert.match(selection,/entry\.unlocked !== false/);
 assert.match(selection,/entry\.visible !== false && entry\.enabled !== false/);
 assert.match(selection,/plant\.required && !studioPlaytest/);
 assert.match(selection,/if \(studioPlaytest\) \{\s*const selectedIds = selectedPlants\.map/);
 assert.match(selection,/studioStageSelection=/);
 assert.match(battle,/get\("studioPlaytest"\) === "1"/);
 assert.match(battle,/if \(this\.isStudioPlaytest\)/);
 assert.match(battle,/unlocked\.has\(type\)/);
 assert.doesNotMatch(battle,/!this\.stagePlantRosterConfigured && !this\.isStudioPlaytest && !studioPlant/);
 assert.match(battle,/this\.stagePlantRosterConfigured && \(!stagePlantEntry \|\| stagePlantEntry\.unlocked === false\)/);
 assert.match(battle,/process\.env\.NODE_ENV !== "production"/);
 assert.match(read("game/studio/stagePlaytestData.mjs"),/api\/studio\/assets\?catalog=testing/);
 assert.match(battle,/process\.env\.NODE_ENV !== "production"/);
 assert.match(read("game/studio/stagePlaytestData.mjs"),/api\/studio\/assets\?catalog=testing/);
 assert.doesNotMatch(battle,/if \(!this\.stagePlantRosterConfigured && !this\.isStudioPlaytest\)/);
 assert.doesNotMatch(battle,/ALL_PLAYTEST_PLANT_IDS/);
});

test("stage publication controls player-visible plants, per-stage unlocks and battlefield background",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const configModule=read("game/studio/stageEncounterConfig.mjs");
 const manager=read("app/studio/StageRosterManager.jsx");
 const selection=read("app/stage/1/select/page.js");
 const battle=read("game/scenes/BattleScene.js");
 assert.match(configModule,/validateStageEncounterConfig/);
 assert.match(configModule,/STAGE_FIELDS/);
 assert.match(configModule,/item\.visible/);
 assert.match(configModule,/item\.enabled/);
 assert.match(configModule,/unknown field/);
 assert.match(configModule,/stage\.background !== undefined/);
 assert.match(api,/export async function GET\(req\)/);
 assert.match(api,/if\(isStudio\)/);
 assert.match(api,/filter\(\(\[,stage\]\)=>stage\.published===true\)/);
 assert.match(api,/plants:stage\.plants\.filter\(plant=>plant\.visible!==false&&plant\.enabled!==false\)/);
 assert.doesNotMatch(manager,/async function publishStage\(\)/);
 assert.match(manager,/حفظ المسودة محلياً/);
 assert.match(manager,/مراجعة المرحلة قبل الإصدار/);
 assert.doesNotMatch(manager,/تفعيل محلياً/);
 assert.match(manager,/إظهار للاعب/);
 assert.match(manager,/إبقاء النبتة مقفولة/);
 assert.doesNotMatch(manager,/خلفية المرحلة/);
 assert.match(selection,/const stageRosterConfigured = true/);
 assert.match(selection,/visibleStageEntries\.filter\(entry => entry\.unlocked !== false\)/);
 assert.match(selection,/disabled=\{!unlocked \|\| \(!isSelected && selectedPlants\.length >= selectionLimit\)\}/);
 assert.match(selection,/Locked in this stage/);
 assert.match(battle,/this\.stageMonsterRosterConfigured = true;/);
 assert.match(battle,/this\.stagePlantRosterConfigured = true;/);
 assert.match(battle,/entry\.unlocked !== false/);
 assert.match(battle,/stage-background/);
 assert.match(battle,/backgroundKey/);
});


test("stage config development storage ignores GitHub environment settings",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 assert.match(api,/function getStorageDriver\(\)/);
 assert.match(api,/return getStudioStorageDriver\(\)/);
 assert.match(api,/const driver=getStorageDriver\(\)/);
 assert.match(api,/if\(driver!=="local"\)/);
 assert.doesNotMatch(api,/writeStageEncounterGitHub|writeGithub\(/);
 assert.match(api,/config:verified\.config/);
 assert.doesNotMatch(api,/const verified=await readGithub\(workingBranch\(\)\)/);
});

test("stage selection visibly marks locked plants instead of presenting every card as unlocked",()=>{
 const selection=read("app/stage/1/select/page.js");
 assert.match(selection,/const unlocked = unlockedIds\.includes\(plant\.id\)/);
 assert.doesNotMatch(selection,/const unlocked = true/);
});


test("production stage config cannot silently fall back to the stale local campaign defaults",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const store=read("game/studio/stageEncounterGitHubStore.mjs");
 assert.match(api,/return getStudioStorageDriver\(\)/);
 assert.match(store,/Stage configuration not found on the Studio source branch/);
 assert.match(api,/LOCAL_WORKSPACE_REQUIRED/);
});

test("stage seed selection blocks battle start when authoritative stage settings fail to load",()=>{
 const selection=read("app/stage/1/select/page.js");
 assert.match(selection,/const \[stageSettingsReady, setStageSettingsReady\] = useState\(false\)/);
 assert.match(selection,/const \[stageSettingsError, setStageSettingsError\] = useState\("".*\)/);
 assert.match(selection,/if \(!response\.ok\) \{[\s\S]*throw new Error/);
 assert.match(selection,/setStageSettingsError\(error\?\.message/);
 assert.match(selection,/disabled=\{!stageSettingsReady \|\| Boolean\(stageSettingsError\) \|\| plantCatalog\.length === 0 \|\| selectedPlants\.length === 0\}/);
});


test("Studio reads drafts from the working branch while players read the release branch",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 assert.match(api,/const workingBranch=\(\)=>process\.env\.STUDIO_GITHUB_BRANCH\|\|"studio\/assets"/);
 assert.match(api,/const releaseBranch=\(\)=>process\.env\.STUDIO_PUBLISH_BRANCH\|\|"main"/);
 assert.match(api,/const result=driver==="github"/);
 assert.match(api,/isStudio\s*\?await readGithub\(workingBranch\(\)\)/);
 assert.match(api,/config:normalizeConfig\(bundledStageConfig\)/);
 assert.doesNotMatch(api,/readGithub\(isStudio\?workingBranch\(\):releaseBranch\(\)\)/);
 assert.match(api,/plants:stage\.plants\.filter\(plant=>plant\.visible!==false&&plant\.enabled!==false\)/);
});

test("stage editing saves a private Studio draft and review never publishes players",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const manager=read("app/studio/StageRosterManager.jsx");
 const release=read("app/api/studio/stage-release/route.js");
 const review=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 const reviewPage=read("app/studio/stages/review/page.js");
 assert.match(manager,/مراجعة المرحلة قبل الإصدار/);
 assert.match(manager,/حفظ المسودة محلياً/);
 assert.doesNotMatch(manager,/fetch\("\/api\/studio\/source-sync"/);
 assert.doesNotMatch(api,/writeGithub\(config,body\.sha\)/);
 assert.match(api,/sourceBranch:"local"/);
 assert.match(release,/evaluateStagePublishPrerequisites/);
 assert.match(release,/published:true/);
 assert.doesNotMatch(release,/studio-release\.yml\/dispatches/);
 assert.match(review,/مركز إصدار جميع تعديلات Studio/);
 assert.match(review,/href="\/studio\/release"/);
 assert.doesNotMatch(review,/publishStage|method:"POST"|نشر المرحلة للاعبين/);
 assert.match(reviewPage,/<Suspense/);
});


test("stage playtest is restricted to the configured visible roster instead of every catalog plant",()=>{
 const selection=read("app/stage/1/select/page.js");
 const battle=read("game/scenes/BattleScene.js");
 assert.match(selection,/const useStageRoster = stageRosterConfigured;/);
 assert.match(selection,/const nextPlants = useStageRoster/);
 assert.match(selection,/visibleStageEntries\.filter\(entry => entry\.unlocked !== false\)/);
 assert.match(battle,/const stageAllowedTypes = this\.stagePlantRosterConfigured/);
 assert.match(battle,/entry\.unlocked !== false/);
 assert.match(battle,/const stageAllowedTypes = this\.stagePlantRosterConfigured[\s\S]*?this\.stagePlantEntries\.filter\(entry => entry\.unlocked !== false\)\.map/);
});

test("stage draft saves stay local while player publication stays centralized",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const release=read("app/api/studio/stage-release/route.js");
 const center=read("app/api/studio/release-center/route.js");
 assert.match(api,/await writeLocal\(config,body\.sha\)/);
 assert.doesNotMatch(api,/writeGithub\(config,body\.sha\)/);
 assert.doesNotMatch(api,/publishAction/);
 assert.match(release,/evaluateStagePublishPrerequisites/);
 assert.doesNotMatch(release,/studio-release\.yml\/dispatches/);
 assert.match(center,/studio-release\.yml\/dispatches/);
});


test("stage preview and player battle use the same stage-specific seed loadout and unlock flags",()=>{
 const selection=read("app/stage/1/select/page.js");
 const battle=read("game/scenes/BattleScene.js");
 assert.match(selection,/const safeUnlocked = useStageRoster[\s\S]*stageUnlockedIds/);
 assert.doesNotMatch(selection,/isStudioPlaytest \? authoredStageIds : stageUnlockedIds/);
 assert.match(selection,/selectedPlants\.stage\." \+ stageNumber/);
 assert.doesNotMatch(selection,/setItem\("farmVsMonsters\.selectedPlants", savedSelection\)/);
 assert.match(battle,/farmVsMonsters\.selectedPlants\.stage\." \+ this\.stageNumber/);
 assert.match(battle,/stagePlantEntries\.filter\(entry => entry\.unlocked !== false\)/);
 assert.doesNotMatch(battle,/stagePlantEntries\.filter\(entry => this\.isStudioPlaytest \|\| entry\.unlocked !== false\)/);
});

test("stage review reads registry and catalogs from the Studio draft branch",()=>{
 const route=read("app/api/studio/stage-release/route.js");
 assert.match(route,/readBranchJson\(token,SOURCE_BRANCH,"web\/game\/data\/studioAssetRegistry\.json"/);
 assert.match(route,/readBranchJson\(token,SOURCE_BRANCH,"web\/public\/assets\/studio-plant-catalog\.json"/);
 assert.match(route,/readBranchJson\(token,SOURCE_BRANCH,"web\/public\/assets\/studio-monster-catalog\.json"/);
 assert.match(route,/publishedConfig\(token,"main"\)/);
 assert.match(route,/evaluateStagePublishPrerequisites/);
});


test("a configured stage unlock flag bypasses campaign progression only for plants assigned and unlocked in that stage",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/if \(this\.stagePlantRosterConfigured && \(!stagePlantEntry \|\| stagePlantEntry\.unlocked === false\)\)/);
 assert.doesNotMatch(battle,/if \(!this\.stagePlantRosterConfigured && !this\.isStudioPlaytest/);
 assert.match(battle,/stagePlantEntries\.filter\(entry => entry\.unlocked !== false\)/);
});

test("unified attack start grounds a jumping monster before the Atlas strike",()=>{
 const battle=read("game/scenes/BattleScene.js");
 const combatStart=battle.indexOf("  updateUnifiedCombatMonster(monster");
 const combatEnd=battle.indexOf("  updateMonsters(dt, delta)",combatStart);
 const combat=battle.slice(combatStart,combatEnd);
 const attackStart=combat.indexOf('if (event.type === "attack-start")');
 const jumpOffsetDeclaration=combat.indexOf("let jumpOffset = 0;");
 assert.notEqual(attackStart,-1);
 assert.notEqual(jumpOffsetDeclaration,-1);
 const attackBranch=combat.slice(attackStart,jumpOffsetDeclaration);
 assert.match(attackBranch,/monster\.monster01Sprite\.y = 0/);
 assert.doesNotMatch(attackBranch,/jumpOffset/);
});


test("stage publication preparation does not bypass the centralized production release workflow",()=>{
 const release=read("app/api/studio/stage-release/route.js");
 assert.match(release,/evaluateStagePublishPrerequisites/);
 assert.match(release,/publishedConfig\(token,"main"\)/);
 assert.match(release,/writeLocalJsonAtomically/);
 assert.match(release,/published:true/);
 assert.doesNotMatch(release,/studio-release\.yml\/dispatches/);
});


test("local development battle consumes unpublished stage drafts while production still filters them",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const battle=read("game/scenes/BattleScene.js");
 const selection=read("app/stage/1/select/page.js");
 assert.match(api,/if\(driver==="local"\)[\s\S]*localPlaytest:true/);
 assert.match(api,/filter\(\(\[,stage\]\)=>stage\.published===true\)/);
 assert.match(battle,/this\.isLocalStagePlaytest = stageConfigPayload\.localPlaytest === true/);
 assert.match(battle,/this\.stageMonsterRosterConfigured = true;/);
 assert.match(battle,/this\.stagePlantRosterConfigured = true;/);
 assert.match(selection,/const useStageRoster = stageRosterConfigured;/);
});

test("missing or unpublished stage data never restores built-in plant or monster rosters",()=>{
 const battle=read("game/scenes/BattleScene.js");
 const selection=read("app/stage/1/select/page.js");
 assert.match(battle,/this\.stageMonsterRosterConfigured = true;/);
 assert.match(battle,/this\.stagePlantRosterConfigured = true;/);
 assert.match(selection,/const stageRosterConfigured = true;/);
 assert.match(selection,/const useStageRoster = stageRosterConfigured;/);
 assert.doesNotMatch(battle,/PHASE_ONE_WAVE_SIZES|PHASE_ONE_TOTAL_MONSTERS/);
 assert.doesNotMatch(battle,/!this\.stagePlantRosterConfigured && !this\.isStudioPlaytest && !studioPlant/);
});

test("the Studio monster registry contains authored local assets without published monster fallbacks",()=>{
  const registry=JSON.parse(read("game/data/studioAssetRegistry.json"));
  assert.ok(registry.assets.filter(asset=>asset.type==="monster").every(asset=>asset.id&&asset.path));
  assert.deepEqual(registry.assets.filter(asset=>asset.type==="monster"&&asset.status==="published"),[]);
 
  const catalog=JSON.parse(read("public/assets/studio-monster-catalog.json"));
  assert.deepEqual(catalog.monsters,[]);
  const battle=read("game/scenes/BattleScene.js");
  assert.doesNotMatch(battle,/this\.load\.image\("monster-01"/);
  assert.match(battle,/studioMonster\.flipX/);
});

test("an empty or not-yet-loaded wave cannot trigger instant victory",()=>{
 const battle=read("game/scenes/BattleScene.js");
 const start=battle.indexOf("  checkWaveProgress() {");
 const end=battle.indexOf("\n  playVictoryMusic()",start);
 const method=battle.slice(start,end);
 assert.match(method,/this\.waveSize <= 0/);
 assert.match(method,/!Number\.isFinite\(this\.waveSize\)/);
 assert.match(method,/if \(this\.gameOver \|\| !Number\.isFinite\(this\.waveSize\) \|\| this\.waveSize <= 0/);
});


test("monster additions always create independent groups, with duplicate controls and per-wave filtering",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.match(manager,/updateEntries\(\[\.\.\.entries,newEntry\]\)/);
 assert.doesNotMatch(manager,/const existing=entries\.find/);
 assert.match(manager,/function duplicate\(index\)/);
 assert.match(manager,/key:makeKey\(\)/);
 assert.match(manager,/displayedEntries=entries\.map\(\(entry,index\)=>\(\{entry,index\}\)\)\.filter/);
 assert.match(manager,/waveEntries=entries\.filter/);
 assert.match(manager,/بدء المجموعة بعد \(ثانية\)/);
 assert.match(manager,/الفاصل \(ثانية\)/);
 assert.match(manager,/إعدادات القوة المتقدمة/);
 assert.match(manager,/نسخ المجموعة/);
});


test("configured monster groups spawn independently on absolute wave-start schedules",()=>{
 const groups=[
  {id:"01",count:2,firstSpawnDelayMs:0,spawnIntervalMs:1000},
  {id:"01",count:2,firstSpawnDelayMs:500,spawnIntervalMs:500}
 ];
 const first=resolveStageMonsterGroupSpawnStep({
  groups,progress:[{spawned:0},{spawned:0}],elapsedMs:0,deltaMs:500
 });
 assert.deepEqual(first.dueSpawns.map(item=>[item.groupIndex,item.spawnOrdinal]),[[0,0],[1,0]]);
 assert.deepEqual(first.progress,[{spawned:1},{spawned:1}]);
 assert.equal(first.allScheduled,false);
 const second=resolveStageMonsterGroupSpawnStep({
  groups,progress:first.progress,elapsedMs:first.elapsedMs,deltaMs:500
 });
 assert.deepEqual(second.dueSpawns.map(item=>[item.groupIndex,item.spawnOrdinal]),[[0,1],[1,1]]);
 assert.equal(second.allScheduled,true);
});

test("monster groups with later start times overlap earlier groups without waiting for them to finish",()=>{
 const groups=[
  {count:3,firstSpawnDelayMs:0,spawnIntervalMs:2000},
  {count:2,firstSpawnDelayMs:500,spawnIntervalMs:500}
 ];
 const step=resolveStageMonsterGroupSpawnStep({
  groups,progress:[{spawned:0},{spawned:0}],elapsedMs:0,deltaMs:1000
 });
 assert.deepEqual(step.dueSpawns.map(item=>[item.groupIndex,item.scheduledAtMs]),[[0,0],[1,500],[1,1000]]);
 assert.deepEqual(step.progress,[{spawned:1},{spawned:2}]);
 assert.equal(step.allScheduled,false);
});

test("configured wave schedules pause during intermission and cannot finish before every group has spawned",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/const groupDeltaMs = Math\.max\(0, deltaMs - intermissionBeforeStep\)/);
 assert.match(battle,/this\.waveIntermissionMs = Math\.max\(0, this\.waveIntermissionMs - deltaMs\)/);
 const step=resolveStageMonsterGroupSpawnStep({
  groups:[{count:2,firstSpawnDelayMs:0,spawnIntervalMs:1000}],
  progress:[{spawned:0}],elapsedMs:0,deltaMs:500
 });
 assert.equal(step.dueSpawns.length,1);
 assert.equal(step.allScheduled,false);
});


test("wave completion waits for every configured group and counts all configured monsters without truncation",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/const everyGroupScheduled = groups\.every/);
 assert.match(battle,/if \(!everyGroupScheduled\) return/);
 assert.match(battle,/if \(!isWaveComplete\(this\.spawnedThisWave, this\.waveSize, this\.monsters\.length\)\) return/);
 assert.match(battle,/return this\.getStageWaveEntries\(wave\)\.reduce/);
 assert.doesNotMatch(battle,/Math\.min\(500, this\.getStageWaveEntries\(wave\)/);
});


test("configured stage wave progression starts at the first populated wave and skips empty waves",()=>{
 const groups=[
  {id:"01",wave:3,count:2,enabled:true},
  {id:"01",wave:5,count:1,enabled:true},
  {id:"01",wave:4,count:7,enabled:false}
 ];
 assert.equal(findNextConfiguredMonsterWave(groups,1,5),3);
 assert.equal(findNextConfiguredMonsterWave(groups,4,5),5);
 assert.equal(findNextConfiguredMonsterWave(groups,6,5),null);
 assert.equal(findNextConfiguredMonsterWave([{id:"01",count:1}],1,1),1);
});

test("configured battle defaults legacy entries without a wave number to wave one",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/Number\(entry\.wave \|\| 1\) === wave/);
 assert.match(battle,/findNextConfiguredMonsterWave\(this\.stageMonsterEntries, 1, this\.stageWaveCount\)/);
 assert.match(battle,/findNextConfiguredMonsterWave\(this\.stageMonsterEntries, this\.wave \+ 1, this\.totalWaves\)/);
});

test("unified combat stops at its authored range and never snaps the monster to the plant center",()=>{
 const battle=read("game/scenes/BattleScene.js");
 const combatStart=battle.indexOf("  updateUnifiedCombatMonster(monster");
 const combatEnd=battle.indexOf("  updateMonsters(dt, delta)",combatStart);
 const combat=battle.slice(combatStart,combatEnd);
 assert.match(combat,/distance > maxRange/);
 assert.match(combat,/moveLocal = Math\.min\(moveLocal, \(distance - maxRange\) \/ lanePixelStep\)/);
 assert.match(combat,/monster\.localX = isCharmed/);
 assert.doesNotMatch(combat,/monster\.localX\s*=\s*this\.worldToLane\(target\)\.localX/);
});

test("only Battle HUD can author battlefield backgrounds; stage roster pages cannot select or save one",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 const grid=read("app/studio/battle-grid/BattleGridEditor.jsx");
 const hud=read("app/studio/battle-hud/BattleHudEditor.jsx");
 const hudApi=read("app/api/studio/battle-hud/route.js");
 const campaignManager=read("app/studio/StageCampaignManager.jsx");
 assert.doesNotMatch(manager,/backgroundChoices|selectedBackground|stageSettings\.background|updateStageSettings\(\{background/);
 assert.doesNotMatch(grid,/uploadBackground|saveBackgroundDraft|testBackgroundInGame|saveBattleHudDraft/);
 assert.match(grid,/hudPayload\?\.layout\?\.background/);
 assert.match(hud,/uploadBackground/);
 assert.match(hudApi,/layout\.background=/);
 assert.match(hudApi,/const backgrounds=Object\.fromEntries\(Object\.entries\(state\.layouts\)\.map\(\(\[key,value\]\)=>\[key,previewAssetPath\(value\?\.background,preview\)\]\)\)/);
 assert.match(campaignManager,/payload\.backgrounds&&typeof payload\.backgrounds==="object"/);
});

test("legacy stage background data is optional and cannot participate in release decisions",()=>{
 const configModule=read("game/studio/stageEncounterConfig.mjs");
 const gate=read("game/studio/stageReleaseGate.mjs");
 const releaseApi=read("app/api/studio/stage-release/route.js");
 const review=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 assert.match(configModule,/stage\.background !== undefined/);
 assert.doesNotMatch(gate,/stage\.background|STAGE_BACKGROUND_NOT_PUBLISHED|BUILTIN_STAGE_BACKGROUNDS/);
 assert.doesNotMatch(releaseApi,/BACKGROUND_CATALOG_PATH|backgroundPath|backgroundRecord|background:/);
 assert.doesNotMatch(review,/draft\.background|published\.background|sr-background/);
});


test("local stage draft saves use the shared lock and SHA compare-and-swap",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.match(api,/readLocalJsonSnapshot/);
 assert.match(api,/withLocalStudioStateLock/);
 assert.match(read("app/api/studio/assets/route.js"),/withLocalStudioStateLock\(operation\)/);
 assert.match(api,/body\.sha!==current\.sha/);
 assert.match(api,/writeLocal\(config,body\.sha\)/);
 assert.match(api,/verified\.sha!==savedSha/);
 assert.match(read("game/studio/stageEncounterSave.mjs"),/JSON\.stringify\(\{\s*config,\s*sha\s*\}\)/);
});

import { maxWaveForStage, normalizeStageNumber, normalizeWaveNumber } from "../game/studio/stageRosterInput.mjs";

test("stage and wave selectors reject decimal, out-of-range, and stale wave values", () => {
  assert.equal(normalizeStageNumber(1.6), 2);
  assert.equal(normalizeStageNumber(0), 1);
  assert.equal(normalizeStageNumber(101), 100);
  assert.equal(maxWaveForStage(1), 5);
  assert.equal(maxWaveForStage(2), 10);
  assert.equal(normalizeWaveNumber(8, 1), 5);
  assert.equal(normalizeWaveNumber(4.6, 2), 5);
  assert.equal(normalizeWaveNumber(0, 2), 1);
});

test("battle stage rosters discard entries without a loaded Studio asset and never spawn a built-in monster fallback",()=>{
 const battle=read("game/scenes/BattleScene.js");
 assert.match(battle,/this\.stageMonsterEntries = this\.stageMonsterEntries\.filter\(\(entry\) => \{[\s\S]*this\.studioMonstersById\[entry\.id\][\s\S]*this\.textures\.exists\(studioMonster\.textureKey\)/);
 assert.match(battle,/this\.stagePlantEntries = this\.stagePlantEntries\.filter\(\(entry\) => \{[\s\S]*this\.studioPlantsByType\[canonicalPlantId\(entry\.id\)\][\s\S]*this\.textures\.exists\(studioPlant\.textureKey\)/);
 const spawnStart=battle.indexOf("  spawnMonster(spawnIndex = this.spawnedThisWave, stageEntryOverride = null) {");
 const spawnEnd=battle.indexOf("\n  knockBackPlant(plant, monster) {",spawnStart);
 const spawn=battle.slice(spawnStart,spawnEnd);
 assert.match(spawn,/if \(!studioMonster \|\| !studioMonster\.textureKey \|\| !this\.textures\.exists\(studioMonster\.textureKey\)\)/);
 assert.match(spawn,/return false;/);
 assert.doesNotMatch(spawn,/monster-01", 0/);
 assert.doesNotMatch(spawn,/this\.monsterArchetypeFor/);
 assert.match(spawn,/return true;/);
});


test("projectile runtime accepts Studio projectiles only and has no built-in plant path", () => {
  const battle = read("game/scenes/BattleScene.js");
  const start = battle.indexOf("  fireThornProjectile(plant, target) {");
  const end = battle.indexOf("  effectIdsForPlantType(type) {", start);
  const projectile = battle.slice(start, end);
  assert.match(projectile, /plant\.studioPlant\?\.combat\?\.mode === "projectile"/);
  assert.match(projectile, /speed: profile\.projectileSpeed/);
  assert.match(projectile, /damage: profile\.damage/);
  assert.match(projectile, /collisionRadius: profile\.projectileCollisionRadius/);
  assert.doesNotMatch(projectile, /pineapple|hazelnut|mango|snow-thrower|PINEAPPLE_CONFIG|HAZELNUT_CONFIG|MANGO_CONFIG|SNOW_THROWER_CONFIG/);
  const updateStart = battle.indexOf("  updateProjectiles(dt) {");
  const updateEnd = battle.indexOf("  incomingMonsterDamageMultiplier(monster) {", updateStart);
  const update = battle.slice(updateStart, updateEnd);
  assert.match(update, /if \(!shot\.studioPlantId\)/);
  assert.doesNotMatch(update, /pineapple|hazelnut|mango|snow-thrower|legacyBomb|pineappleTarget|PHASE_ONE_PLANTS/);
});


test("campaign publication status is derived from the production branch and checks all required asset types",()=>{
 const route=read("app/api/studio/stage-release/route.js");
 assert.match(route,/searchParams\.get\("all"\)==="1"/);
 assert.match(route,/publishedConfig\(token,"main"\)/);
 assert.match(route,/for\(let number=1;number<=24;number\+\+\)/);
 assert.match(route,/plantsPublished/);
 assert.match(route,/monstersPublished/);
 assert.match(route,/farmerPublished/);
 assert.match(route,/stage:stage\?\{\.\.\.stage\}:null/);
 assert.match(route,/latestRun:latestRun\?/);
 assert.match(route,/isStudioReleaseActive/);
 assert.match(route,/STUDIO_RELEASE_IN_PROGRESS/);
 assert.match(route,/const published=previousPublished&&stage\?\.published===true&&plantsPublished&&monstersPublished&&farmerPublished/);
 assert.match(route,/previousPublished=published/);
});

test("per-stage publish endpoint enforces the 24-stage limit, farmer roster, readiness, and previous-stage gate",()=>{
 const route=read("app/api/studio/stage-release/route.js");
 assert.match(route,/Number\(stageId\)>24/);
 assert.match(route,/evaluateStagePublishPrerequisites/);
 assert.match(route,/STAGE_RELEASE_BLOCKED/);
 assert.match(route,/PREVIOUS_STAGE_NOT_PUBLISHED/);
 assert.match(route,/writeLocalJsonAtomically/);
 assert.doesNotMatch(route,/studio-release\.yml\/dispatches/);
 const gate=read("game/studio/stageReleaseGate.mjs");
 assert.match(gate,/STAGE_FARMER_REQUIRED/);
 assert.match(gate,/PREVIOUS_STAGE_NOT_PUBLISHED/);
});


import { getStageDifficultyRecipe } from "../game/studio/stageDifficultyRecipes.mjs";

test("stage one applies its own inherited recipe to newly added roster entries without changing other stages", () => {
 const recipe = getStageDifficultyRecipe(1);
 assert.equal(recipe.stage, 1);
 assert.equal(recipe.difficulty, "prototype");
 assert.equal(recipe.targetWaveCount, 5);
 assert.deepEqual(recipe.monster, {
  count: 3, wave: 1, spawnIntervalMs: 5000, firstSpawnDelayMs: 0,
  hpMultiplier: 1, speedMultiplier: 1, damageMultiplier: 1, attackIntervalMultiplier: 1
 });
 assert.deepEqual(recipe.plant, {
  count: 1, visible: true, unlocked: true, enabled: true,
  hpMultiplier: 1, damageMultiplier: 1, attackCountMultiplier: 1, attackIntervalMultiplier: 1,
  energyCostMultiplier: 1, cooldownMultiplier: 1, rangeMultiplier: 1, rangeStageBonus: 0,
  projectileSpeedMultiplier: 1, energyAmountMultiplier: 1, energyIntervalMultiplier: 1
 });
 assert.equal(getStageDifficultyRecipe(2).stage, 2);
 assert.equal(getStageDifficultyRecipe(2).monster.count, 3);
 assert.ok(getStageDifficultyRecipe(2).plant.damageMultiplier > 1);
 const manager = read("app/studio/StageRosterManager.jsx");
 assert.match(manager, /getStageDifficultyRecipe\(stage\)/);
 assert.match(manager, /quantity:isMonster\?stageRecipe\.monster\.count:stageRecipe\.plant\.count/);
 assert.match(manager, /الموجات المستهدفة:/);
 assert.match(manager, /وصفة المرحلة \{stage\} · إعدادات موروثة تلقائياً عند الإضافة/);
 assert.match(manager, /const visibleWaveCount=Math.max\(stageRecipe.targetWaveCount\|\|maxWaveForStage\(stage\),configuredWaveCount,wave\)/);
 assert.match(manager, /Array.from\(\{length:visibleWaveCount\}/);
 const campaign = read("app/studio/StageCampaignManager.jsx");
 assert.match(campaign, /selectedMonsterTotal/);
 assert.match(campaign, /selectedPlantLimit/);
 assert.match(campaign, /selectedWarnings/);
 assert.match(campaign, /selectedStageId!==null/);
 assert.match(campaign, /selectedPlantRoleCounts/);
 assert.doesNotMatch(campaign, /4\.2%/);
});


test("stage one recipe leaves the existing monster and plant roster unchanged", () => {
 const config = JSON.parse(read("game/data/stageEncounterConfig.json"));
 const stageOne = config.stages["1"];
 assert.deepEqual(stageOne.monsters.map(({id,wave,count,spawnIntervalMs}) => ({id,wave,count,spawnIntervalMs})), [
  {id:"01",wave:1,count:3,spawnIntervalMs:5000},
  {id:"01",wave:2,count:5,spawnIntervalMs:5000},
  {id:"01",wave:3,count:6,spawnIntervalMs:5000},
  {id:"01",wave:4,count:7,spawnIntervalMs:5000},
  {id:"01",wave:5,count:9,spawnIntervalMs:5000}
 ]);
 assert.deepEqual(stageOne.plants.map(({id,count}) => ({id,count})), [
  {id:"fire-pepper",count:22},
  {id:"p002",count:6},
  {id:"p008",count:5},
  {id:"p009",count:7}
 ]);
});
