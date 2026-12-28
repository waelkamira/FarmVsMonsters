import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importManifestPlants } from "../game/studio/assetLibraryImport.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";

const here = new URL(".", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, here), "utf8");
const studioPage = read("../app/studio/page.js");
const projectileEditor = read("../app/fx-studio/ProjectileTrajectoryEditor.jsx");
const assetsRoute = read("../app/api/studio/assets/route.js");
const releaseLifecycle = read("../game/studio/releaseLifecycle.mjs");
const battleScene = read("../game/scenes/BattleScene.js");
const selector = read("../app/stage/1/select/page.js");
const syncScript = read("../scripts/sync-studio-test-assets.mjs");
const sourceSyncScript = read("../scripts/sync-studio-source-assets.mjs");
const catalogRecords = read("../game/studio/catalogRecords.mjs");
const atlasImportPanel = read("../app/fx-studio/AtlasImportPanel.jsx");
const atlasImportPreview = read("../app/fx-studio/AtlasImportAnimationPreview.jsx");
const atlasImportClient = read("../app/fx-studio/atlasImportClient.mjs");
const atlasCombatSettings = read("../app/fx-studio/AtlasCombatSettings.jsx");
const atlasFolderImport = read("../app/fx-studio/AtlasFolderImport.jsx");
const attachmentEditor = read("../app/components/ProjectileAttachmentEditor.jsx");

test("source-branch catalog records preserve Studio-authored plant, monster, rig, and state metadata", () => {
  const part = { id: "oak-head", name: "Oak Head", path: "/assets/parts/oak-head.png", spriteSheet: true, rows: 1, columns: 3, frameCount: 3 };
  const plant = {
    id: "oak", type: "plant", name: "Oak", path: "/assets/plants/oak.png",
    rows: 2, columns: 4, spriteSheet: true, animationProfile: { idle: { startFrame: 0, endFrame: 2, fps: 8 } },
    rigProfile: { bones: [{ id: "head", part: { assetId: "oak-head", frame: 2 } }] },
    combat: { mode: "projectile", projectile: { id: "oak-seed", path: "/assets/projectiles/oak-seed.png" } },
    fxProfile: { version: 1, profile: { projectileAttachment: { assetId: "oak-seed", anchor: { x: 0.31, y: 0.64 }, scale: 1.25, flipX: true } } },
    flipX: true, effects: ["burn"], effectAnchors: { burn: { x: 0.4, y: 0.5 } },
    projectileImpactAnchor: { x: 0.6, y: 0.3 }, stateAnimations: { burn: { path: "/assets/plants/states/oak-burn.png" } }
  };
  const projectileAsset = { id: "oak-seed", type: "plantProjectile", status: "testing", path: "/assets/projectiles/oak-seed.png", projectileProfile: { effects: [] } };
  const plantRecord = createStudioCatalogRecord(plant, [plant, part, projectileAsset], "2026-11-30T00:00:00.000Z");
  assert.equal(plantRecord.flipX, true);
  assert.deepEqual(plantRecord.rigParts, [{ id: "oak-head", name: "Oak Head", path: "/assets/parts/oak-head.png", rows: 1, columns: 3, frameCount: 3, spriteSheet: true }]);
  assert.deepEqual(plantRecord.projectileImpactAnchor, plant.projectileImpactAnchor);
  assert.deepEqual(plantRecord.stateAnimations, plant.stateAnimations);
  assert.deepEqual(plantRecord.animationProfile, plant.animationProfile);
  assert.deepEqual(plantRecord.projectile.anchor, { x: 0.31, y: 0.64 });
  assert.equal(plantRecord.projectile.assetId, "oak-seed");
  assert.equal(plantRecord.projectile.scale, 1.25);
  assert.equal(plantRecord.projectile.flipX, true);
  assert.equal(plantRecord.fxProfile.profile.projectileAttachment.path, projectileAsset.path);
  const monsterRecord = createStudioCatalogRecord({ id: "brute", type: "monster", path: "/assets/monsters/brute.png", monsterProfile: { baseArchetype: "standard" } });
  assert.deepEqual(monsterRecord.monsterProfile, { baseArchetype: "standard" });
  const backgroundRecord = createStudioCatalogRecord({ id: "field", type: "background", path: "/assets/backgrounds/field.png", filename: "field.png" });
  assert.equal(backgroundRecord.filename, "field.png");
});

test("Studio supports safe duplication for every registered asset type",()=>{
  assert.match(studioPage,/function beginCloneAsset\(asset\)/);
  assert.match(studioPage,/onClick=\{\(\)=>beginCloneAsset\(a\)\}/);
  assert.match(assetsRoute,/operation==="clone"/);
  assert.match(assetsRoute,/cloneStudioAsset\(asset,newId,body\.newName\)/);
});

test("Studio exposes archive and restore actions for every asset type",()=>{
  assert.match(studioPage,/a\.status==="archived"[\s\S]*?transitionAsset\(a,"restore"\)/);
  assert.match(studioPage,/a\.status==="draft"[\s\S]*?transitionAsset\(a,"archive"\)/);
  assert.match(assetsRoute,/registry\.assets\.findIndex\(asset=>asset\.id===id\)/);
});

test("Studio supports previewing uploaded and existing audio assets",()=>{
  assert.match(studioPage,/audioPreviewUrl/);
  assert.match(studioPage,/<audio controls preload="metadata"/);
  assert.match(studioPage,/studio-audio-preview/);
});

test("Studio dashboard summarizes assets by type and lifecycle status",()=>{
  assert.match(studioPage,/visibleAssets\.filter\(a=>a\.type==="plant"\)/);
  assert.match(studioPage,/visibleAssets\.filter\(a=>a\.type==="monster"\)/);
  for(const status of ["draft","testing","approved","published","archived"])assert.ok(studioPage.includes(`a.status==="${status}"`));
});

test("Studio asset library supports search and type/status filtering",()=>{
  assert.match(studioPage,/assetSearch/);
  assert.match(studioPage,/assetTypeFilter/);
  assert.match(studioPage,/assetStatusFilter/);
  assert.match(studioPage,/filteredAssets\.map/);
});

test("Studio can preview a selected Sprite Sheet row with adjustable playback speed",()=>{
  assert.match(studioPage,/animationRow/);
  assert.match(studioPage,/animationFps/);
  assert.match(studioPage,/animationPlaying/);
  assert.match(studioPage,/animationFps/);
  assert.match(studioPage,/setAnimationPlaying\(value=>!value\)/);
  assert.match(studioPage,/studio-animation-controls/);
  assert.match(studioPage,/backgroundPosition:/);
});

test("Studio provides a live size preview for the selected or edited plant",()=>{
  assert.match(studioPage,/editingAsset\?\.previewUrl/);
  assert.match(studioPage,/studio-live-preview-stage/);
  assert.match(studioPage,/sprite&&\(previewUrl\|\|editingAsset\?\.previewUrl/);
  assert.match(studioPage,/معاينة حركة Sprite Sheet/);
  assert.match(studioPage,/scale\(\$\{type==="plant"\|\|type==="monster"\?plantSizePercent\/100:1\}\)/);
  assert.match(studioPage,/setEditingAsset\(asset\)/);
});

test("Studio exposes plant size and applies it in the Phaser runtime",()=>{
  assert.match(studioPage,/plantSizePercent/);
  assert.match(studioPage,/حجم النبتة/);
  assert.match(assetsRoute,/sizePercent/);
  assert.match(battleScene,/studioPlant\.combat\?\.sizePercent/);
});

test("Studio facing toggle is previewed, persisted, published, and applied by Phaser",()=>{
  assert.match(studioPage,/\[flipX,setFlipX\]=useState\(false\)/);
  assert.match(studioPage,/عكس اتجاه الشخصية/);
  assert.match(studioPage,/aria-pressed=\{flipX\}/);
  assert.match(studioPage,/scaleX\(\$\{flipX\?-1:1\}\)/);
  assert.match(studioPage,/flipX:String\(flipX\)/);
  assert.match(assetsRoute,/flipX:form\.get\("flipX"\)==="true"/);
  assert.match(catalogRecords,/flipX: Boolean\(asset\.flipX\)/);
  assert.match(sourceSyncScript,/createStudioCatalogRecord/);
  assert.match(battleScene,/container\.setScale\(studioPlant\.flipX \? -1 : 1, 1\)/);
  assert.match(battleScene,/studioMonster\.flipX \? -1 : 1/);
  assert.match(battleScene,/monster01Sprite\.setFlipX\(Boolean\(studioMonster\.flipX\)\)/);
  assert.doesNotMatch(battleScene,/monster01Sprite\.setFlipX\(!studioMonster\.flipX\)/);
});

test("campaign plant unlocks are respected and the active loadout remains capped at six",()=>{
  assert.match(selector,/visibleStageEntries\.filter\(entry => entry\.unlocked !== false\)\.map\(entry => entry\.id\)/);
  assert.match(selector,/deriveStagePlantSelection/);
  assert.match(selector,/const selectionLimit = selectionState\.selectionLimit/);
  assert.match(selector,/MAX_SEED_PACKETS/);
  const selectionRules = read("../game/rules/stagePlantSelection.mjs");
  assert.match(selectionRules,/unlockedPlants\.length/);
  assert.match(selectionRules,/Math\.min\(6, Number\(maxSelections\) \|\| 0, unlockedPlants\.length\)/);
  assert.doesNotMatch(battleScene,/PLAYTEST_ALL_PLANTS|ALL_PLAYTEST_PLANT_IDS/);
  assert.match(battleScene,/normalizeSeedLoadout\(preferredLoadout/);
});

test("Studio requires behavior and projectile uploads only for new plants, preserving existing settings while editing", () => {
  assert.match(studioPage, /projectileFile/);
  assert.match(studioPage, /<select required=\{!editing\} value=\{behavior\}/);
  assert.match(studioPage, /required=\{!editing&&!hasExistingProjectile&&!projectileAssetId\}/);
  assert.match(assetsRoute, /existingProjectileIds=\[existing\?\.combat\?\.projectile\?\.id,existing\?\.fxProfile\?\.profile\?\.projectileAttachment\?\.assetId\]/);
  assert.match(assetsRoute, /const preservedExistingProjectile=existingProjectileAsset/);
  assert.match(assetsRoute, /existing\?\.fxProfile\?\.profile\?\.projectileAttachment\?\.assetId\|\|""/);
  assert.match(studioPage, /setBehavior\(asset\.combat\?\.mode\|\|"melee"\)/);
  assert.match(assetsRoute, /existing\?\.combat\?\.mode\|\|"melee"/);
  assert.match(assetsRoute, /previous\?\.mode\|\|"melee"/);
  for (const behavior of ["projectile", "melee", "contact", "blocker", "energy"]) {
    assert.ok(studioPage.includes('value="' + behavior + '"'));
  }
  assert.match(assetsRoute, /behavior==="projectile"/);
  assert.match(assetsRoute, /hasProjectile&&behavior!=="projectile"/);
  assert.match(assetsRoute, /createStudioPlantCombatProfile/);
  assert.match(assetsRoute, /removeProjectile/);
});

test("Studio gates source-branch catalog generation on successful local testing", () => {
  assert.match(assetsRoute, /if\(asset\.status!==\"draft\"&&!\(asset\.type===\"monster\"&&currentLifecycle\?\.stage===\"preparing\"\)\)return NextResponse\.json/);
  assert.match(releaseLifecycle, /asset\.type === "monster" && asset\.monsterProductionProfile\?\.lifecycle\?\.stage === "ready-to-publish" \? "approved" : "testing"/);
  assert.match(sourceSyncScript, /asset\.status === "testing"/);
  assert.match(sourceSyncScript, /createStudioCatalogRecord/);
  assert.match(sourceSyncScript, /studio-plant-catalog\.json/);
  assert.match(sourceSyncScript, /studio-monster-catalog\.json/);
  assert.match(sourceSyncScript, /studio-background-catalog\.json/);
  assert.doesNotMatch(assetsRoute, /beginProductionRelease\(token,id,"publish"/);
  assert.doesNotMatch(assetsRoute, /operation:"publish-requested"/);
});

test("local sync downloads only testing plants and writes the exact local runtime catalog path", () => {
  assert.match(syncScript, /asset\.status==="testing"/);
  assert.match(syncScript, /game\/data\/studioAssetRegistry\.json/);
  assert.match(syncScript, /await access\(/);
  assert.doesNotMatch(syncScript, /fetch\(|STUDIO_GITHUB_TOKEN|STUDIO_GITHUB_BRANCH/);
  assert.match(syncScript, /public\/assets\/studio-test\/plant-catalog\.json/);
  assert.match(syncScript, /manifest:"public\/assets\/studio-test\/plant-catalog\.json"/);
});

test("seed selection and Phaser runtime load the live authenticated Studio testing catalog", () => {
  assert.match(selector, /studio-plant-catalog\.json/);
  assert.match(selector, /api\/studio\/assets\?catalog=testing/);
  assert.match(battleScene, /studio-plant-catalog\.json/);
  assert.match(battleScene, /api\/studio\/assets\?catalog=testing/);
  assert.match(battleScene, /const testingTypes = \(this\.studioPlants \|\| \[\]\)/);
  assert.match(battleScene, /\.filter\(\(plant\) => plant\.testOnly\)/);
  assert.match(battleScene, /normalizeSeedLoadout\(preferredLoadout/);
  assert.match(battleScene, /studioPlantsByType/);
  assert.match(battleScene, /spawnStudioEnergy/);
  assert.match(battleScene, /fireThornProjectile/);
});


test("testing catalog is served directly from the Studio staging branch with proxied plant and projectile assets", () => {
  assert.match(assetsRoute, /catalog==="testing"/);
  assert.match(assetsRoute, /\["testing","draft"\]\.includes\(asset\.status\)/);
  assert.match(assetsRoute, /api\/studio\/assets\?preview=/);
  assert.match(assetsRoute, /Cache-Control.*private, no-store/);
  assert.match(studioPage, /متاح الآن للاختبار مباشرة داخل اللعبة/);
  assert.doesNotMatch(studioPage, /شغّل npm run studio:sync لمزامنتها/);
});

test("every registered asset can be opened for editing and metadata-only edits keep the current file", () => {
  assert.match(studioPage, /onClick=\{\(\)=>beginReplace\(a\)\}[^>]*>تعديل<\/button>/);
  assert.match(studioPage, /required=\{!editing\}/);
  assert.match(studioPage, /if\(file\)form\.set\("file",file\)/);
  assert.match(assetsRoute, /const hasFile=Boolean\(file&&typeof file\.arrayBuffer/);
  assert.match(assetsRoute, /if\(!hasFile&&\(!replace\|\|!existing\)\)/);
  assert.match(assetsRoute, /path:hasFile\?"\/assets\/"\+relative:existing\.path/);
  assert.match(assetsRoute, /if\(hasFile\)\{const target=path\.join\(process\.cwd\(\),"public\/assets",relative\);await mkdir\(path\.dirname\(target\),\{recursive:true\}\);await atomicWriteFile\(target,bytes\);\}/);
  assert.doesNotMatch(assetsRoute.slice(assetsRoute.indexOf("export async function POST"), assetsRoute.indexOf("export async function PATCH")), /githubPutImmutable|STUDIO_GITHUB_TOKEN/);
});

test("Studio exposes editable projectile controls with per-field Arabic explanations",()=>{
  for(const field of ["projectileSpeed","projectileHeight","projectileEffectColor","projectileRotation"]){
    assert.ok(studioPage.includes(field));
  }
  for(const label of ["سرعة القذيفة","ارتفاع مسار القذيفة","لون تأثير القذيفة","زاوية دوران القذيفة"]){
    assert.ok((studioPage + projectileEditor).includes(label));
  }
  assert.match(projectileEditor,/studio-field-help/);
  assert.match(studioPage,/studio-field-help/);
  assert.match(assetsRoute,/projectileHeight/);
  assert.match(assetsRoute,/projectileEffectColor/);
  assert.match(assetsRoute,/projectileRotation/);
  assert.match(battleScene,/projectileHeight/);
  assert.match(battleScene,/projectileEffectColor/);
  assert.match(battleScene,/projectileRotation/);
});


test("projectile trajectory preview supports a full 0–500 speed range and a slow-motion slider",()=>{
  assert.match(projectileEditor,/type="number" inputMode="numeric" min="0" max="500"/);
  assert.match(projectileEditor,/type="range" min="0" max="500"/);
  assert.match(projectileEditor,/clamp\(speed,0,500\)/);
  assert.match(projectileEditor,/Number\(speed\)\|\|0\)\/240000/);
  assert.match(projectileEditor,/الصفر يوقف القذيفة/);
});

test("published Studio plants are available in the stage collection without being auto-selected",()=>{
  assert.match(selector,/const nextPlants = useStageRoster/);
  assert.match(selector,/setPlantCatalog\(nextPlants\)/);
  assert.match(selector,/setSelected\(\[\.\.\.new Set\(validSaved\)\]\.slice\(0, MAX_SEED_PACKETS\)\)/);
  assert.doesNotMatch(selector,/authoredDefaults/);
  assert.match(selector,/const remainingPlants = selectionState\.remainingPlants/);
  assert.match(selector,/const selectedPlants = selectionState\.selectedPlants/);
});

test("Studio hides the game animation settings editor while retaining the default Phaser animation profile",()=>{
  assert.match(studioPage,/animationProfile:JSON\.stringify\(animationProfile\)/);
  assert.doesNotMatch(studioPage,/studio-animation-profile-editor/);
  assert.doesNotMatch(studioPage,/إعدادات الأنيميشن التي ستستخدمها اللعبة/);
  assert.match(assetsRoute,/createStudioAnimationProfile/);
  assert.match(assetsRoute,/config\.spriteSheet&&\(type==="plant"\|\|type==="monster"\)/);
  assert.match(catalogRecords,/animationProfile: asset\.animationProfile \|\| null/);
  assert.match(battleScene,/createStudioAnimationProfile\(plant\.animationProfile,\s*frameCount\)/);
  assert.match(battleScene,/clip\.fps/);
  assert.match(battleScene,/studioPlant\.id \+ "-idle"/);
  assert.match(battleScene,/\["attack", plant\.animationProfile\.attack\]/);
  assert.match(battleScene,/plant\.studioPlant\.animationProfile\?\.idle\?\.startFrame/);
});

test("Studio imports plant assets from grouped manifests and preserves named Phaser Atlas animation metadata",()=>{
  assert.match(assetsRoute,/importManifestPlants\(/);
  const source = { url:"/assets/plants/fern.png", group:"plants", frameCount:12, atlasMetadataPath:"/assets/plants/fern.json", atlasClips:{idle:{startFrame:0,endFrame:3}}, animationProfile:{idle:{startFrame:0,endFrame:3,fps:8,loop:true}} };
  const imported = importManifestPlants({assets:[]},{groups:{plants:[source]}},{plants:[]}).registry.assets[0];
  for (const key of ["frameCount","atlasMetadataPath","atlasClips","animationProfile"]) assert.deepEqual(imported[key],source[key]);
});

test("Studio preview proxy bounds the fetch and response-body read, returning 504 on timeout",()=>{
  assert.match(assetsRoute,/const controller=new AbortController\(\)/);
  assert.match(assetsRoute,/setTimeout\(\(\)=>controller\.abort\(\),30_000\)/);
  assert.match(assetsRoute,/signal:controller\.signal/);
  assert.match(assetsRoute,/Buffer\.from\(await response\.arrayBuffer\(\)\)/);
  assert.match(assetsRoute,/status:timedOut\?504:502/);
});

test("Studio GET never hydrates the registry, and explicit import preserves existing asset state",()=>{
  const start=assetsRoute.indexOf("export async function GET(req)");
  const end=assetsRoute.search(/export async function POST\(req(?:,|\))/);
  assert.doesNotMatch(assetsRoute.slice(start,end),/hydratePlantLibrary|saveLocalRegistry|writeFile\(|githubPut/);
  const original={id:"fern",type:"monster",status:"testing",monsterProfile:{health:77}};
  const result=importManifestPlants({assets:[original]},{groups:{plants:[{url:"/assets/plants/fern.png",group:"plants"}]}},{plants:[]});
  assert.deepEqual(result.registry.assets[0],original);
  assert.equal(result.imported,0);
});


test("single-image Studio plants receive visible procedural attack motion and impact-timed damage", () => {
  assert.match(battleScene, /setData\("studioPlantArtwork", true\)/);
  assert.match(battleScene, /setData\("studioPlantSpriteSheet", sheet\)/);
  assert.match(battleScene, /playStudioStaticPlantAttack\(plant, attackArtwork, applyStudioHit/);
  assert.match(battleScene, /playStudioStaticPlantAttack\(plant, sprite,/);
  assert.match(battleScene, /const fallback = plant\?\.studioPlant\?\.combat\?\.mode === "projectile" \? ATTACK\.shoot : ATTACK\.whip/);
  assert.match(battleScene, /this\.time\.delayedCall\(tuning\.durationMs \* fireAt/);
  assert.match(battleScene, /studioPlantArtwork/);
  assert.match(battleScene, /setOrigin\(0\.5, 1\)\.setDisplaySize\(width, displayHeight\)/);
});

test("Atlas import exposes type-specific plant and monster combat behavior through the shared preview", () => {
  assert.ok(atlasCombatSettings.includes('isMonster ? "سلوك الوحش في المعركة" : "سلوك النبتة في المعركة"'));
  assert.ok(atlasCombatSettings.includes('aria-label={isMonster ? "سلوك الوحش في المعركة" : "سلوك النبتة في المعركة"}'));
  assert.ok(atlasImportPreview.includes("<AtlasCombatSettings {...characterCombatSettings} />"));
  assert.ok(atlasFolderImport.includes("characterCombatSettings={{"));
});

test("Atlas combat settings keep every projectile input controlled from initial render", () => {
  for (const field of [
    'projectileSpeed: 280',
    'projectileHeight: 0',
    'projectileSizePercent: 100',
    'projectileCollisionRadius: 24',
    'projectileRotation: 0',
    'projectileTrajectoryType: "arc"',
    'projectileEffectColor: "#ffc247"'
  ]) {
    assert.ok(atlasCombatSettings.includes(field), `Missing controlled default: ${field}`);
  }
  assert.ok(atlasImportPreview.includes("<AtlasCombatSettings {...characterCombatSettings} />"));
  assert.ok(atlasFolderImport.includes("characterCombatSettings={{"));
});

test("Atlas import exposes and persists Studio-equivalent combat settings through the single shared import route", () => {
  for (const behavior of ["projectile", "melee", "contact", "blocker", "energy"]) assert.ok(atlasCombatSettings.includes('value="' + behavior + '"'));
  for (const field of ["energyCost", "hp", "cooldownMs", "damage", "range", "energyAmount", "energyIntervalMs", "statusEffectId", "projectileSpeed", "projectileHeight", "projectileSizePercent", "projectileCollisionRadius", "projectileRotation", "projectileTrajectoryType", "projectileEffectColor"]) {
    assert.ok(atlasCombatSettings.includes(field), "Atlas combat editor is missing " + field);
  }
  assert.match(atlasImportPanel, /<AtlasFolderImport/);
  assert.match(atlasFolderImport, /characterCombatSettings=\{\{/);
  assert.match(atlasFolderImport, /projectileEditorManaged: true/);
  assert.match(atlasImportPreview, /<AtlasCombatSettings \{\.\.\.characterCombatSettings\} \/>/);
  assert.match(atlasCombatSettings, /!projectileEditorManaged && settings\.behavior === "projectile"/);
  assert.match(atlasFolderImport, /const workspaceCombatSettings =/);
  assert.match(atlasImportClient, /form\.set\("combatSettings", JSON\.stringify\(candidate\.combatSettings\)\)/);
  assert.match(assetsRoute, /JSON\.parse\(String\(form\.get\("combatSettings"\)\|\|"\{\}"\)\)/);
  assert.match(assetsRoute, /createStudioPlantCombatProfile\(\{\.\.\.atlasCombatInput/);
  assert.match(assetsRoute, /atlasBehavior/);
});

test("Atlas import drafts and saved Studio editors share the normalized projectile attachment editor", () => {
  const singleImage = read("../app/studio/single-image/page.jsx");
  const projectileLibrary = read("../app/fx-studio/FxProjectileLibrary.jsx");
  assert.match(singleImage, /<FxProjectileLibrary[\s\S]*?asset=\{asset\}/);
  assert.match(singleImage, /projectileEditorManaged: true/);
  assert.match(atlasFolderImport, /<FxProjectileLibrary[\s\S]*?draftMode[\s\S]*?onDraftChange=/);
  assert.match(projectileLibrary, /projectileAttachment:\{assetId:projectileId/);
  assert.match(projectileLibrary, /<ProjectileTrajectoryEditor[\s\S]*?launchX=/);
  assert.match(projectileLibrary, /anchorValue/);
  assert.match(assetsRoute, /submittedProjectileLoadout\.fxProfile/);
  assert.match(assetsRoute, /submittedProjectileLoadout\.combat/);
  assert.match(assetsRoute, /anchor:\{x,y\},scale,flipX:submitted\.flipX===true/);
  assert.match(battleScene, /bodyBounds\.left \+ bodyBounds\.width \* attachment\.anchor\.x/);
  assert.match(battleScene, /bodyBounds\.top \+ bodyBounds\.height \* attachment\.anchor\.y/);
  assert.match(battleScene, /attachmentScale = Math\.max\(0\.25, Math\.min\(2\.5, Number\(attachment\?\.scale \?\? 1\)\)\)/);
  assert.match(battleScene, /sprite\.setFlipX\(attachment\?\.flipX === true\)/);
  assert.match(atlasImportClient, /form\.set\("projectileLoadout", JSON\.stringify\(/);
  assert.match(atlasImportClient, /form\.set\("projectileAttachment", JSON\.stringify\(\s*candidate\.projectileAttachment\s*\|\|\s*candidate\.fxProfile\?\.profile\?\.projectileAttachment/);
  assert.match(atlasImportClient, /form\.set\("unifiedMonsterCombatProfile", JSON\.stringify\(candidate\.unifiedCombatProfile\)\)/);
});

test("Studio opens Atlas plants in the shared saved-character editor while retaining the legacy editor for non-Atlas plants",()=>{
  assert.match(studioPage,/asset\?\.type==="plant"&&asset\.atlasFormat&&Array\.isArray\(asset\.atlasFrames\)&&asset\.atlasAnimations/);
  assert.match(studioPage,/target\.type==="plant"&&target\.atlasFormat&&Array\.isArray\(target\.atlasFrames\)&&target\.atlasAnimations/);
  assert.match(studioPage,/href="\/studio\/single-image">تحرير النباتات والوحوش/);
});
