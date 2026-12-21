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

test("stage roster controls default to one and keep hiding separate from asset deletion",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.match(manager,/quantity,setQuantity\]=useState\(1\)/);
 assert.match(manager,/count:quantity/);
 assert.match(manager,/createDefaultStageSettings=\(\)=>\(\{monsters:\[\],plants:\[\],farmerId:null,background:BUILTIN_BACKGROUNDS\[0\]\.path,published:false\}\)/);
 assert.match(manager,/background:"\/assets\/backgrounds\/farm-battlefield-clean\.svg"/);
 assert.match(manager,/isMonster\?\{key:makeKey\(\),wave,spawnIntervalMs:interval,firstSpawnDelayMs:delay,hpMultiplier:hp,speedMultiplier:speed,damageMultiplier:damage,attackIntervalMultiplier:attack\}:\{visible:true,unlocked:true\}/);
 assert.match(manager,/monsters:\(stageConfig\.monsters\|\|\[\]\)\.map\(\(\{visible,unlocked,\.\.\.monster\}\)=>monster\)/);
 assert.match(manager,/entry\.enabled===false/);
 assert.match(manager,/التحكم هنا خاص بالمرحلة المحددة/);
 assert.match(manager,/spawnIntervalMs/);
 assert.match(manager,/async function testStage\(\)/);
 assert.match(manager,/await persistConfig\(\);\s*await prepareStageDraftAssets\(\);\s*router\.push\("\/stage\/1\/select\?stage="\+stage\+"&studioPlaytest=1"\)/);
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
 assert.match(manager,/farmerChoices=assets\.filter\(asset=>asset\.type==="farmer"/);
 assert.match(manager,/مزارع المرحلة<select value=\{stageSettings\.farmerId\|\|""\}/);
 assert.match(manager,/updateStageSettings\(\{farmerId:e\.target\.value\|\|null\}\)/);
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
 assert.match(api,/stageEncounterWriteError\(error\)/);
 assert.doesNotMatch(api,/catch\(error\)\{return NextResponse\.json\(\{error:error\.message/);
});

test("stage persistence UI reports pending, saved, synced and stale-save states",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 assert.match(manager,/Pending local save · Not yet persisted/);
 assert.match(manager,/Save failed · Local draft preserved/);
 assert.match(manager,/Saved locally · Remote sync not confirmed/);
 assert.match(manager,/Remote save result unverified · Reload remote settings before retrying/);
 assert.match(manager,/Syncing to studio\/assets/);
 assert.match(manager,/Synced to studio\/assets/);
 assert.match(manager,/fetch\("\/api\/studio\/source-sync"/);
 assert.match(manager,/stageReferences=\{farmerId:stageSettings\.farmerId\|\|null,plants:\(stageSettings\.plants\|\|\[\]\)/);
 assert.match(manager,/getStageDraftAssetsToPrepare\(stageReferences,assets\)/);
 assert.match(manager,/const configToSave=\{version:config\.version,stages:Object\.fromEntries/);
 assert.match(manager,/requestStageEncounterSave\(configToSave,sha\)/);
 assert.doesNotMatch(manager,/const configToSave=\{\.\.\.config,stages:/);
 assert.match(manager,/needsRemoteVerification/);
 assert.match(manager,/reconcileUnverifiedStageSave\(cd,draft\)/);
 assert.doesNotMatch(manager,/for\(let attempt=0;attempt<3;attempt\+\+\)/);
 assert.match(manager,/await load\(\)/);
 assert.match(manager,/storage==="github"\?"حفظ ومزامنة الإعدادات":"حفظ ومزامنة المسودة"/);
});

test("stage source sync rolls back local publication after a failed remote synchronization",()=>{
 const route=read("app/api/studio/stage-release/route.js");
 assert.match(route,/previousStageConfigRaw=await readFile\(stageConfigPath,"utf8"\)/);
 assert.match(route,/await atomicWriteFile\(stageConfigPath,previousStageConfigRaw\)/);
 assert.match(route,/STAGE_SYNC_FAILED/);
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
 assert.match(manager,/previewUrl\|\|asset\?\.path/);
 assert.match(manager,/stage-roster-asset-grid/);
 assert.match(manager,/<AssetImage asset=\{asset\} kind=\{kind\}/);
 assert.match(manager,/assetById\.get\(entry\.id\)/);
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
 assert.match(manager,/studioPlaytest=1/);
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
 assert.match(read("app/game/page.js"),/api\/studio\/assets\?catalog=testing/);
 assert.match(battle,/process\.env\.NODE_ENV !== "production"/);
 assert.match(read("app/game/page.js"),/api\/studio\/assets\?catalog=testing/);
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
 assert.match(configModule,/background/);
 assert.match(api,/export async function GET\(req\)/);
 assert.match(api,/if\(isStudio\)/);
 assert.match(api,/filter\(\(\[,stage\]\)=>stage\.published===true\)/);
 assert.match(api,/plants:stage\.plants\.filter\(plant=>plant\.visible!==false&&plant\.enabled!==false\)/);
 assert.doesNotMatch(manager,/async function publishStage\(\)/);
 assert.match(manager,/حفظ ومزامنة المسودة/);
 assert.match(manager,/مراجعة ونشر المرحلة/);
 assert.doesNotMatch(manager,/تفعيل محلياً/);
 assert.match(manager,/إظهار للاعب/);
 assert.match(manager,/إبقاء النبتة مقفولة/);
 assert.match(manager,/خلفية المرحلة/);
 assert.match(selection,/const stageRosterConfigured = true/);
 assert.match(selection,/visibleStageEntries\.filter\(entry => entry\.unlocked !== false\)/);
 assert.match(selection,/disabled=\{!unlocked \|\| selectedPlants\.length >= selectionLimit\}/);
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
 assert.match(api,/if\(driver==="github"\)/);
 assert.match(api,/writeStageEncounterGitHub/);
 assert.match(api,/config:saved\.config/);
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
 assert.match(api,/Synced to Studio source branch/);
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

test("stage editing stays local until the one-click review action publishes to players",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const manager=read("app/studio/StageRosterManager.jsx");
 const release=read("app/api/studio/stage-release/route.js");
 const review=read("app/studio/stages/review/StageReleaseReviewClient.jsx");
 const reviewPage=read("app/studio/stages/review/page.js");
 assert.match(manager,/مراجعة ونشر المرحلة/);
 assert.match(manager,/نشر المرحلة الآن/);
 assert.match(manager,/حفظ ومزامنة المسودة/);
 assert.match(manager,/fetch\("\/api\/studio\/source-sync"/);
 assert.ok(api.includes("await writeLocal(config,body.sha)"));
 assert.ok(release.includes("confirmedTested!==true||body.confirmedReport!==true"));
 assert.ok(release.includes("scripts/sync-studio-source-assets.mjs"));
 assert.ok(release.includes('branch:"main"'));
 assert.ok(release.includes("actions/workflows/studio-release.yml/dispatches"));
 assert.ok(release.includes('operation:"publish"'));
 assert.ok(release.includes("source_sha:source.sha"));
 assert.ok(release.includes('publishedConfig(token,"main")'));
 assert.doesNotMatch(release,/method:"PUT"/);
 assert.match(review,/لا تزامن المرحلة إلا بعد حفظ التعديلات ولعبها بنفسك/);
 assert.match(reviewPage,/<Suspense/);
 assert.match(review,/لقد لعبت المرحلة بنفسي/);
 assert.match(review,/راجعت كل البيانات والتغييرات أعلاه/);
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

test("stage draft saves are separate from Studio source sync validation",()=>{
 const api=read("app/api/studio/stage-encounters/route.js");
 const release=read("app/api/studio/stage-release/route.js");
 assert.match(api,/await writeLocal\(config,body\.sha\)/);
 assert.doesNotMatch(api,/publishAction/);
 assert.ok(release.includes("studioAssetRegistry.json"));
 assert.match(release,/missingPlants/);
 assert.ok(release.includes("scripts/sync-studio-source-assets.mjs"));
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

test("stage source sync validates Studio registry plant and monster entries",()=>{
 const route=read("app/api/studio/stage-release/route.js");
 assert.ok(route.includes("studioAssetRegistry.json"));
 const post=route.slice(route.indexOf("export async function POST(req)"));
 assert.doesNotMatch(post,/studio-plant-catalog\.json/);
 assert.doesNotMatch(post,/studio-monster-catalog\.json/);
 assert.match(route,/missingPlants/);
 assert.match(route,/missingMonsters/);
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


test("stage review sync validates Studio assets without publishing to production",()=>{
 const release=read("app/api/studio/stage-release/route.js");
 assert.ok(release.includes("studioAssetRegistry.json"));
 const post=release.slice(release.indexOf("export function createStageReleasePostHandler"));
 assert.doesNotMatch(post,/studio-plant-catalog\.json/);
 assert.doesNotMatch(post,/studio-monster-catalog\.json/);
 assert.match(release,/missingPlants/);
 assert.match(release,/missingMonsters/);
 assert.match(release,/confirmedTested/);
 assert.ok(release.includes("studio/assets"));
 assert.match(release,/published:true/);
 assert.match(release,/studio-release\.yml\/dispatches/);
 assert.doesNotMatch(release,/STUDIO_PUBLISH_BRANCH/);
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
  assert.deepEqual(registry.assets.filter(asset=>asset.type==="monster"&&asset.status!=="testing"&&asset.status!=="archived"),[]);
 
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

test("stage background selector is backed by registered Studio background assets",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 const studio=read("app/studio/page.js");
 const types=read("game/studio/assetTypes.mjs");
 assert.match(manager,/backgroundChoices=useMemo/);
 assert.match(manager,/asset\.type==="background"/);
 assert.match(manager,/backgroundChoices\.map\(item/);
 assert.match(studio,/\["background","خلفية مرحلة"/);
 assert.match(types,/background:\{folder:"backgrounds"/);
});

test("selected Studio stage background is previewed in the stage roster editor",()=>{
 const manager=read("app/studio/StageRosterManager.jsx");
 const styles=read("app/studio/stage-roster.css");
 assert.match(manager,/stage-roster-background-preview/);
 assert.match(manager,/selectedBackground\.previewUrl\|\|selectedBackground\.path/);
 assert.match(styles,/\.stage-roster-background-preview img/);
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
