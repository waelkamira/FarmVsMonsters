import {NextResponse, NextRequest} from "next/server.js";
import {access,mkdir,readFile,unlink} from "node:fs/promises";
import path from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {verifyStudioSession} from "../../../../game/studio/signedSession.mjs";
import {assertStudioIdentityAvailable,createStudioCharacterIdentity,normalizeStudioIdentity} from "../../../../game/studio/studioAssetIdentity.mjs";
import {ensureStudioLibrarySortOrders,nextStudioAssetSortOrder,sortStudioAssetsByLibraryOrder} from "../../../../game/studio/studioAssetOrdering.mjs";
import {STUDIO_ASSET_TYPES,STUDIO_ID_PATTERN,STUDIO_MAX_UPLOAD_BYTES,STUDIO_RESERVED_PLANT_IDS,validateStudioAssetBytes} from "../../../../game/studio/assetTypes.mjs";
import {createStudioPlantCombatProfile} from "../../../../game/studio/plantProfiles.mjs";
import {assertExpectedContentSha} from "../../../../game/studio/registryConcurrency.mjs";
import {createImmutableAssetPath} from "../../../../game/studio/immutableAssetPath.mjs";
import {resolveStudioReleaseAsset,applyProductionDeletionTombstones,findAssetDeletionTombstone,transitionStudioAssetStatus} from "../../../../game/studio/releaseLifecycle.mjs";
import {cloneStudioAsset,createStudioAssetRevision,restoreStudioAssetRevision} from "../../../../game/studio/assetVersions.mjs";
import {validateStudioAssetRevisionAvailability} from "../../../../game/studio/assetVersionAvailability.server.mjs";
import {getAssetDependents} from "../../../../game/studio/assetDependencies.mjs";
import {getStageAssetReferences} from "../../../../game/studio/stageMonsterReferences.mjs";
import {createStudioAnimationProfile} from "../../../../game/studio/animationProfiles.mjs";
import {createSkeletalRigProfile} from "../../../../game/studio/skeletalAnimation.mjs";
import {createStudioMonsterProfile} from "../../../../game/studio/monsterProfiles.mjs";
import {createSingleImageMonsterProfile,SINGLE_IMAGE_MONSTER_STATES} from "../../../../game/studio/singleImageMonsterProfile.mjs";
import {createMonsterStatusEffectProfile} from "../../../../game/studio/monsterStatusEffects.mjs";
import {normalizeMonsterBehavior,MAX_SOUNDS_PER_STEP,MAX_STEPS_PER_EVENT} from "../../../../game/studio/monsterEventRuntime.mjs";
import {getAtlasAudioStates,getAtlasAnimationFrameStartMs} from "../../../../game/studio/atlasAudioCues.mjs";
import {createMonsterLifecycle,applyConfigChange,legacyStatusForStage,computeMonsterConfigHash,transitionMonsterStage,createTestRecord,attachTestRecord,isTestRecordValidFor,getRequiredMonsterTestScenarios,createMonsterProductionConfig} from "../../../../game/studio/monsterLifecycle.mjs";
import {REQUIRED_PLANT_TEST_SCENARIOS,computePlantTestConfigHash,createPlantTestRecord,isPlantTestRecordValidFor} from "../../../../game/studio/plantTestLifecycle.mjs";
import {isKnownEffectId} from "../../../../game/vfx/effects/effectLibrary.mjs";
import soundAssets from "../../../../game/data/sound-assets.json" with { type: "json" };
import effectSoundAssets from "../../../../game/data/effect-sound-assets.json" with { type: "json" };
import {isRetiredEnemyAsset} from "../../../../game/studio/retiredMonsterFilter.mjs";
import {serializeFxProfileForCatalog} from "../../../../game/studio/fxProfileSerialization.mjs";
import {getEffect} from "../../../../game/vfx/effects/effectLibrary.mjs";
import {auditStudioAssetRegistry,safeAssetPath} from "../../../../game/studio/assetReadiness.mjs";
import {createProductionAssetDeletionPlan,getAssetDependencyConflict,requestProductionAssetDeletion,removeAssetManifestReferencesFromBranch,removeManifestAssetReferences,synchronizeAssetAudit,productionDeletionMessages,planDeletion,verifyLocalAssetDeletion,detachDeletedCharacterFromProjectiles} from "../../../../game/studio/assetDeletion.mjs";
import {validateEffectSelection} from "../../../../game/vfx/effects/effectAssignments.mjs";
import {validateEffectAnchors} from "../../../../game/vfx/effects/effectAnchors.mjs";
import {validateProjectileImpactAnchor} from "../../../../game/studio/projectileImpactAnchor.mjs";
import {validateCharacterStateAnimation} from "../../../../game/studio/characterStateAnimations.mjs";
import {getStudioStorageDriver,canWriteStudioStorage} from "../../../../game/studio/storageDriver.mjs";
import {getLocalGitStatus} from "../../../../game/studio/localGitStatus.mjs";
import {importManifestAssets,importManifestPlants,importManifestMonsters,importManifestFarmers} from "../../../../game/studio/assetLibraryImport.mjs";
import {createStudioReleaseBranchName} from "../../../../game/studio/releaseLifecycle.mjs";
import {approveCutoutAnimationProfile} from "../../../../game/studio/cutoutAnimationReview.mjs";
import {atomicWriteFile} from "../../../../game/studio/atomicFile.mjs";
import {withFileRollback,withFileTransaction} from "../../../../game/studio/fileTransaction.mjs";
import {createDeletionPlanToken,verifyDeletionPlanToken} from "../../../../game/studio/deletionPlanToken.mjs";
import {readLocalRegistrySnapshot,writeLocalRegistryAtomically} from "../../../../game/studio/localRegistryStore.mjs";
import {withLocalStudioStateLock} from "../../../../game/studio/localJsonStore.mjs";
import {updateStudioAuthoringProfile} from "../../../../game/studio/authoringProfiles.mjs";
import {parseAtlasImport,validateAtlasStudioData,getAtlasReimportConflicts,resolveAtlasReimportEdits} from "../../../../game/studio/atlasImporter.mjs";
import {validateAtlasImageBytes} from "../../../../game/studio/atlasImageValidation.server.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="fvm_studio_session";
const REGISTRY_PATH="web/game/data/studioAssetRegistry.json";
const PUBLISHED_CATALOG_PATH="web/public/assets/studio-plant-catalog.json";
const PUBLISHED_MONSTER_CATALOG_PATH="web/public/assets/studio-monster-catalog.json";
const PUBLISHED_BACKGROUND_CATALOG_PATH="web/public/assets/studio-background-catalog.json";
const ASSET_AUDIT_PATH="web/public/assets/asset-audit.json";
const previewCache=new Map();
let localRegistryMutationTail=Promise.resolve();
function withLocalRegistryLock(operation){const run=()=>withLocalStudioStateLock(operation).catch(error=>NextResponse.json({error:error.message||"بيانات Studio المحلية قيد التعديل.",code:error.code||"STUDIO_WRITE_FAILED"},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500}));const result=localRegistryMutationTail.then(run,run);localRegistryMutationTail=result.catch(()=>{});return result;}
function withStudioRegistryWriteLock(operation){
 if(getStudioStorageDriver()==="local")return withLocalRegistryLock(operation);
 return Promise.resolve().then(operation).catch(error=>NextResponse.json({error:error.message||"تعذر حفظ تعديلات Studio في GitHub.",code:error.code||undefined},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500}));
}
async function readAtlasIdentityCatalogRecords(){
 const records=[];
 const catalogs=[
  {file:"public/assets/studio-plant-catalog.json",key:"plants"},
  {file:"public/assets/studio-monster-catalog.json",key:"monsters"},
  {file:"public/assets/studio-background-catalog.json",key:"backgrounds"}
 ];
 for(const catalog of catalogs){
  try{
   const document=JSON.parse(await readFile(path.join(process.cwd(),catalog.file),"utf8"));
   if(Array.isArray(document[catalog.key]))records.push(...document[catalog.key]);
  }catch(error){if(error.code!=="ENOENT")throw error;}
 }
 return records;
}
function authorized(req){return verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "",req.cookies.get(COOKIE)?.value||"");}
function ext(type){return {"image/png":".png","image/jpeg":".jpg","image/webp":".webp","image/gif":".gif","audio/mpeg":".mp3","audio/wav":".wav","audio/ogg":".ogg","audio/mp4":".m4a"}[type]||"";}
function hasAnimatedImagePayload(type,bytes){if(!Buffer.isBuffer(bytes))return false;if(type==="image/png")return bytes.includes(Buffer.from("acTL"));if(type==="image/webp")return bytes.includes(Buffer.from("ANIM"))||bytes.includes(Buffer.from("ANMF"));return false;}
function getRigPartAssets(assets,asset){const bones=Array.isArray(asset?.rigProfile?.bones)?asset.rigProfile.bones:[];const ids=[...new Set(bones.map(bone=>bone?.part?.assetId).filter(Boolean))];return ids.map(id=>assets.find(item=>item.id===id));}
function getRigPartFrameCount(part){if(!part?.spriteSheet)return 1;const capacity=Math.max(1,Number(part.rows||1)*Number(part.columns||1));const count=Number(part.frameCount)||capacity;return Math.max(1,Math.min(capacity,Number.isInteger(count)?count:capacity));}
function serializeFxProjectileAttachment(assets,asset){const attachment=asset?.fxProfile?.profile?.projectileAttachment;if(!attachment?.assetId)return null;const linked=assets.find(item=>item.id===attachment.assetId&&["projectile","plantProjectile","monsterProjectile"].includes(item.type)&&item.status!=="archived"&&safeAssetPath(item.path));if(!linked)return null;const assetPath=getStudioStorageDriver()==="github"?"/api/studio/assets?preview="+encodeURIComponent(linked.path):linked.path;return {...attachment,path:assetPath,effects:linked.projectileProfile?.effects||attachment.effects,projectileProfile:linked.projectileProfile||null};}
function serializeAssetFxProfile(assets,asset){return serializeFxProfileForCatalog(asset?.fxProfile,serializeFxProjectileAttachment(assets,asset));}
function serializeRigParts(assets,asset){const github=getStudioStorageDriver()==="github";return getRigPartAssets(assets,asset).filter(part=>part&&["item","plant","monster","effect"].includes(part.type)&&part.status!=="archived"&&safeAssetPath(part.path)).map(part=>({id:part.id,name:part.name,type:part.type,path:github?"/api/studio/assets?preview="+encodeURIComponent(part.path):part.path,rows:part.spriteSheet?(part.rows||1):1,columns:part.spriteSheet?(part.columns||1):1,frameCount:getRigPartFrameCount(part),spriteSheet:Boolean(part.spriteSheet)}));}
function serializeAtlasAudioAssets(assets,asset){
 const github=getStudioStorageDriver()==="github";
 return Object.entries(asset?.atlasAudioAssets||{}).flatMap(([state,ids])=>(Array.isArray(ids)?ids:[ids]).map(id=>{
  const audio=(assets||[]).find(item=>item?.id===id&&item.type==="audio"&&item.ownerAssetId===asset.id&&item.ownerAudioState===state&&item.status!=="archived");
  if(!audio||!safeAssetPath(audio.path))return null;
  const cue=asset?.atlasAudioCues?.find(entry=>entry?.assetId===audio.id)||audio.atlasAudioCue||{};
  return {...cue,state,assetId:audio.id,key:(asset.type==="monster"?"studio-monster-sound-":"studio-plant-sound-")+audio.id,path:github?"/api/studio/assets?preview="+encodeURIComponent(audio.path):audio.path};
 }).filter(Boolean));
}
async function saveAtlasImport(form,registry,registrySha,id,type,existing){
 const config=STUDIO_ASSET_TYPES[type],image=form.get("atlasImage"),metadataFile=form.get("atlasMetadata"),animationFile=form.get("atlasAnimationMetadata");
 const name=String(form.get("name")||"").trim().slice(0,80);
 if(!name)return NextResponse.json({error:"اسم الشخصية مطلوب قبل الاستيراد.",code:"ATLAS_CHARACTER_NAME_REQUIRED"},{status:400});
 if(!["plant","monster","farmer"].includes(type)||!config)return NextResponse.json({error:"Atlas import currently supports plants, monsters, and farmers."},{status:400});
 if(!STUDIO_ID_PATTERN.test(id)||id.length>64)return NextResponse.json({error:"Invalid character ID."},{status:400});
 const replaceExisting=String(form.get("replaceAtlas")||"false")==="true";
 if(existing&&!replaceExisting)return NextResponse.json({error:"An asset with this ID already exists. Confirm re-import to preserve its Studio edits in a new revision.",code:"ATLAS_REIMPORT_CONFIRMATION_REQUIRED",asset:{id:existing.id,type:existing.type,name:existing.name,revision:existing.revision||1}},{status:409});
 if(existing&&existing.type!==type)return NextResponse.json({error:"هذا المعرّف مستخدم لشخصية من نوع مختلف ("+existing.type+"). اختر النوع نفسه أو معرّفاً جديداً؛ لا يمكن تحويل نبات إلى وحش أو العكس أثناء إعادة الاستيراد.",code:"ATLAS_ASSET_TYPE_MISMATCH",asset:{id:existing.id,type:existing.type}},{status:409});
 if(!existing&&registry.assets.some(asset=>asset.id===id))return NextResponse.json({error:"يوجد أصل بهذا المعرّف في سجل Studio، لكن تعذر تحميله كأصل قابل لإعادة الاستيراد. حدّث مكتبة Studio ثم أعد المحاولة.",code:"ATLAS_ASSET_REGISTRY_CONFLICT"},{status:409});
 if(replaceExisting&&!existing)return NextResponse.json({error:"The asset selected for Atlas re-import does not exist."},{status:404});
 const deletionTombstone=findAssetDeletionTombstone(registry,id);
 if(deletionTombstone)return NextResponse.json({error:"لا يمكن استيراد شخصية بمعرّف سبق حذفه. سجل الحذف يحجز الهوية نهائياً؛ أنشئ الشخصية بهوية جديدة.",code:"STUDIO_ASSET_ID_TOMBSTONED",asset:{id,type:deletionTombstone.type||type}},{status:409});
 if(!image||typeof image.arrayBuffer!=="function"||image.size<1||!metadataFile||typeof metadataFile.arrayBuffer!=="function"||metadataFile.size<1)return NextResponse.json({error:"Choose both an Atlas image and its JSON metadata."},{status:400});
 if(image.size>STUDIO_MAX_UPLOAD_BYTES||!["image/png","image/webp"].includes(image.type))return NextResponse.json({error:"Atlas images must be PNG or WebP up to 8 MB."},{status:415});
 const isJsonFile=(file)=>file&&file.size<=STUDIO_MAX_UPLOAD_BYTES&&/\.json$/i.test(String(file.name||""))&&(!file.type||["application/json","text/json"].includes(file.type));
 if(!isJsonFile(metadataFile))return NextResponse.json({error:"Atlas metadata must be a .json file up to 8 MB."},{status:415});
 if(animationFile&&animationFile.size>0&&!isJsonFile(animationFile))return NextResponse.json({error:"Separate animation metadata must be a .json file up to 8 MB."},{status:415});
 const submittedAudioFiles=form.getAll("atlasAudio").filter(file=>file&&typeof file.arrayBuffer==="function");
 if(submittedAudioFiles.some(file=>file.size<1))return NextResponse.json({error:"Audio files cannot be empty."},{status:400});
 const audioFiles=submittedAudioFiles;
 let audioStates=[],audioCues=[];
 if(audioFiles.length){
  if(audioFiles.length>16)return NextResponse.json({error:"A character bundle may contain at most 16 audio files."},{status:400});
  try{audioStates=JSON.parse(String(form.get("atlasAudioStates")||"[]"));}catch{return NextResponse.json({error:"Audio state mapping is invalid JSON."},{status:400});}
  const allowedStates=new Set(getAtlasAudioStates(type));
  if(!Array.isArray(audioStates)||audioStates.length!==audioFiles.length||audioStates.some(state=>!allowedStates.has(state))){
   return NextResponse.json({error:"Each audio file must map to a supported movement or monster event for this character type."},{status:400});
  }
  try{
   const rawCues=String(form.get("atlasAudioCues")||"");
   audioCues=rawCues?JSON.parse(rawCues):audioStates.map(state=>({state,frameIndex:0,atMs:0,loop:state==="walk"}));
  }catch{return NextResponse.json({error:"Audio cue metadata is invalid JSON."},{status:400});}
  if(!Array.isArray(audioCues)||audioCues.length!==audioFiles.length)return NextResponse.json({error:"Audio cue metadata must match the selected audio files."},{status:400});
  const invalidCueIndexes=audioCues.map((cue,index)=>({cue,index})).filter(({cue,index})=>
   String(cue?.state||audioStates[index])!==audioStates[index]||
   !Number.isFinite(Number(cue?.atMs))||Number(cue.atMs)<0||Number(cue.atMs)>10000||
   (cue?.frameIndex!=null&&(!Number.isInteger(Number(cue.frameIndex))||Number(cue.frameIndex)<0))||
   (cue?.volume!=null&&(!Number.isFinite(Number(cue.volume))||Number(cue.volume)<0||Number(cue.volume)>1))||
   (cue?.rate!=null&&(!Number.isFinite(Number(cue.rate))||Number(cue.rate)<0.5||Number(cue.rate)>2))||
   (cue?.weight!=null&&(!Number.isFinite(Number(cue.weight))||Number(cue.weight)<0.01||Number(cue.weight)>100))||
   (cue?.probability!=null&&(!Number.isFinite(Number(cue.probability))||Number(cue.probability)<0||Number(cue.probability)>1))||
   (cue?.loop!=null&&typeof cue.loop!=="boolean")||
   (cue?.priority!=null&&(!Number.isInteger(Number(cue.priority))||Number(cue.priority)<0||Number(cue.priority)>10))||
   (cue?.cooldownMs!=null&&(!Number.isFinite(Number(cue.cooldownMs))||Number(cue.cooldownMs)<0||Number(cue.cooldownMs)>10000))||
   (cue?.durationMs!=null&&(!Number.isFinite(Number(cue.durationMs))||Number(cue.durationMs)<20||Number(cue.durationMs)>10000))||
   (cue?.group!=null&&(typeof cue.group!=="string"||!/^[a-z0-9][a-z0-9._:-]{0,63}$/.test(cue.group)))
  );
  if(invalidCueIndexes.length)return NextResponse.json({error:"إعدادات أصوات Atlas غير صالحة.",details:invalidCueIndexes.map(({index})=>"الصوت "+(index+1)+": بيانات التوقيت أو مستوى الصوت غير صالحة.")},{status:400});
  const counts=new Map();
  for(let index=0;index<audioStates.length;index+=1){
   const key=audioStates[index]+":"+Math.max(0,Number(audioCues[index]?.atMs)||0);
   counts.set(key,(counts.get(key)||0)+1);
  }
  if([...counts.values()].some(count=>count>MAX_SOUNDS_PER_STEP))return NextResponse.json({error:"Each event timing supports at most "+MAX_SOUNDS_PER_STEP+" sound variations."},{status:400});
  const totalAudioBytes=audioFiles.reduce((sum,file)=>sum+file.size,0);
  if(totalAudioBytes>64*1024*1024)return NextResponse.json({error:"Combined audio size exceeds 64 MB."},{status:413});
 }
 const imageBytes=Buffer.from(await image.arrayBuffer()),signature=validateStudioAssetBytes(image.type,imageBytes);
 if(!signature.valid)return NextResponse.json({error:signature.reason},{status:415});
 const metadataBytes=Buffer.from(await metadataFile.arrayBuffer()),animationBytes=animationFile&&animationFile.size>0?Buffer.from(await animationFile.arrayBuffer()):null;
 let metadata,externalAnimations;
 try{
  metadata=JSON.parse(metadataBytes.toString("utf8"));
  externalAnimations=animationBytes?JSON.parse(animationBytes.toString("utf8")):null;
 }catch(error){return NextResponse.json({error:"Atlas metadata is invalid JSON: "+error.message,code:"INVALID_JSON"},{status:400});}
 let dimensions;
 try {
  dimensions=await validateAtlasImageBytes(image.type,imageBytes);
 }catch(error){
  return NextResponse.json({error:error.message||"Atlas image is damaged or cannot be decoded.",code:error.code||"INVALID_IMAGE_DATA"},{status:415});
 }
 let parsed;
 try{parsed=parseAtlasImport({imageDimensions:dimensions,metadata,animations:externalAnimations,sourceName:metadataFile.name});}
 catch(error){return NextResponse.json({error:error.message||"Atlas metadata is not supported.",code:error.code||"INVALID_STRUCTURE",
  ...(error.format?{format:error.format}:{}),...(error.declaredDimensions?{declaredDimensions:error.declaredDimensions}:{}),
  ...(error.actualDimensions?{actualDimensions:error.actualDimensions}:{}),...(error.outOfBoundsFrames?{outOfBoundsFrames:error.outOfBoundsFrames}:{}),
  ...(error.invalidLogicalFrames?{invalidLogicalFrames:error.invalidLogicalFrames}:{}),...(error.frameCount!=null?{frameCount:error.frameCount}:{}),
  ...(error.stateCount!=null?{stateCount:error.stateCount}:{}),...(error.states?{states:error.states}:{}),...(error.fps!=null?{fps:error.fps}:{})
 },{status:400});}
 if(type==="farmer"){const supportedGrid=parsed.format==="sprite-sheet-json"&&Number(parsed.frameConfig?.frameWidth)>0&&Number(parsed.frameConfig?.frameHeight)>0;const supportedTrimmed=parsed.format==="custom-trimmed-atlas-json"&&Array.isArray(parsed.frames)&&parsed.frames.length>0&&parsed.frames.every(frame=>Number.isFinite(frame.offsetX)&&Number.isFinite(frame.offsetY)&&Number(frame.logicalWidth)>0&&Number(frame.logicalHeight)>0)&&parsed.animations&&typeof parsed.animations==="object";if(!supportedGrid&&!supportedTrimmed)return NextResponse.json({error:"صيغة أطلس المزارع غير مدعومة. استخدم Sprite Sheet شبكياً أو Custom Trimmed Atlas صالحاً.",code:"FARMER_ATLAS_FORMAT_UNSUPPORTED"},{status:415});}
 const rawAnimationDraft=String(form.get("atlasAnimationDraft")||"");
 if(rawAnimationDraft){
  try{
   const draft=JSON.parse(rawAnimationDraft);
   const validatedDraft=validateAtlasStudioData({
    atlasFrames:parsed.frames,
    atlasAnimations:draft,
    atlasFrameConfig:parsed.frameConfig,
    atlasCombat:parsed.atlasCombat,
    sourceName:metadataFile.name
   });
   parsed={...parsed,animations:validatedDraft.atlasAnimations,atlasCombat:validatedDraft.atlasCombat};
  }catch(error){return NextResponse.json({error:"تعديلات بطاقات الحركات غير صالحة: "+(error.message||"بيانات غير صالحة."),code:error.code||"INVALID_ANIMATION_SEQUENCE"},{status:400});}
 }
 const rawAtlasCombatDraft=String(form.get("atlasCombatDraft")||"");
 if(rawAtlasCombatDraft){
  let atlasCombatDraft;
  try{atlasCombatDraft=JSON.parse(rawAtlasCombatDraft);}catch{return NextResponse.json({error:"إعدادات قتال Atlas المرسلة ليست JSON صالحاً.",code:"INVALID_COMBAT_CONFIG"},{status:400});}
  try{
   const validatedDraft=validateAtlasStudioData({
    atlasFrames:parsed.frames,
    atlasAnimations:parsed.animations,
    atlasFrameConfig:parsed.frameConfig||{},
    atlasCombat:atlasCombatDraft,
    sourceName:metadataFile.name
   });
   parsed={...parsed,atlasCombat:validatedDraft.atlasCombat};
  }catch(error){return NextResponse.json({error:"تعديلات قتال Atlas غير صالحة: "+(error.message||"بيانات غير صالحة."),code:error.code||"INVALID_COMBAT_CONFIG"},{status:400});}
 }
 const atlasEditResolution=String(form.get("atlasEditResolution")||"")||null;
 const atlasConflicts=existing?getAtlasReimportConflicts(existing,parsed):[];
 if(atlasConflicts.length&&!atlasEditResolution)return NextResponse.json({
  error:"تتطلب إعادة استيراد Atlas قراراً بشأن إعدادات Studio الحالية.",code:"ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED",
  conflicts:atlasConflicts,choices:[{value:"keep",label:"الإبقاء على تعديلات Studio"},{value:"apply",label:"تطبيق بيانات JSON الجديدة"}]
 },{status:409});
 let resolvedAtlasEdits;
 try{resolvedAtlasEdits=resolveAtlasReimportEdits(existing,parsed,atlasEditResolution);}
 catch(error){return NextResponse.json({error:error.message||"تعذر دمج تعديلات Atlas.",code:error.code||"INVALID_ATLAS_EDIT_RESOLUTION"},{status:error.code==="ATLAS_MANUAL_EDITS_CONFIRMATION_REQUIRED"?409:400});}
 if(rawAnimationDraft&&atlasEditResolution!=="keep"){
  const priorEdits=resolvedAtlasEdits.atlasUserEdits||{};
  resolvedAtlasEdits.atlasUserEdits={
   ...priorEdits,
   atlasAnimations:{...(priorEdits.atlasAnimations||{}),userEdited:true,updatedAt:new Date().toISOString()}
  };
 }
 if(rawAtlasCombatDraft&&atlasEditResolution!=="keep"){
  const priorEdits=resolvedAtlasEdits.atlasUserEdits||{};
  resolvedAtlasEdits.atlasUserEdits={
   ...priorEdits,
   atlasCombat:{...(priorEdits.atlasCombat||{}),userEdited:true,updatedAt:new Date().toISOString()}
  };
 }

 for(let index=0;index<audioCues.length;index+=1){
  const cue=audioCues[index],clip=resolvedAtlasEdits.atlasAnimations?.[audioStates[index]];
  if(cue?.frameIndex!=null&&type==="monster"&&clip?.frames?.length){
   if(Number(cue.frameIndex)>=clip.frames.length)return NextResponse.json({error:"موضع الصوت خارج إطارات الحركة المحددة: "+String(audioFiles[index].name||"audio")},{status:400});
   const expectedAtMs=getAtlasAnimationFrameStartMs(clip,Number(cue.frameIndex),parsed.frameConfig?.fps||10);
   if(Math.abs(expectedAtMs-Number(cue.atMs))>0.5)return NextResponse.json({error:"توقيت الصوت لا يطابق بداية الإطار المختار: "+String(audioFiles[index].name||"audio")},{status:400});
  }
  if(type==="plant"&&(Number(cue?.atMs)!==0||(Number(cue?.frameIndex)||0)>0)){
   return NextResponse.json({error:"أصوات النباتات تعمل عند بداية الحركة فقط؛ التوقيت الداخلي غير مدعوم في Runtime النباتات."},{status:400});
  }
 }
 const extension=ext(image.type),imageRelative=createImmutableAssetPath(config.folder,id,extension,imageBytes);
 const metadataRelative=createImmutableAssetPath(config.folder+"/atlas",id,".json",metadataBytes);
 const animationRelative=animationBytes?createImmutableAssetPath(config.folder+"/atlas",id+"-animations",".json",animationBytes):null;
 const imagePath="/assets/"+imageRelative,atlasMetadataPath="/assets/"+metadataRelative;
 const now=new Date().toISOString(),frameCount=parsed.frames.length;
 const audioUploads=[];
 const audioIdsByState={};
 if(audioFiles.length){
  for(let index=0;index<audioFiles.length;index+=1){
   const file=audioFiles[index],state=audioStates[index],cue=audioCues[index]||{};
   const extensionFromName="."+String(file.name||"").split(".").pop().toLowerCase();
   const mimeByExtension={".mp3":"audio/mpeg",".wav":"audio/wav",".ogg":"audio/ogg",".m4a":"audio/mp4"};
   const mimeAliases={"audio/x-wav":"audio/wav","audio/mp3":"audio/mpeg","audio/x-m4a":"audio/mp4"};
   const rawMime=String(file.type||"");
   const mime=mimeAliases[rawMime]||((!rawMime||rawMime==="application/octet-stream")?mimeByExtension[extensionFromName]:rawMime);
   const expectedExtension=({"audio/mpeg":".mp3","audio/wav":".wav","audio/ogg":".ogg","audio/mp4":".m4a"})[mime];
   if(file.size>STUDIO_MAX_UPLOAD_BYTES||!expectedExtension||!String(file.name||"").toLowerCase().endsWith(expectedExtension)){
    return NextResponse.json({error:"Audio files must be MP3, WAV, OGG, or M4A up to 8 MB: "+String(file.name||"audio")},{status:415});
   }
   const bytes=Buffer.from(await file.arrayBuffer()),audioSignature=validateStudioAssetBytes(mime,bytes);
   if(!audioSignature.valid)return NextResponse.json({error:String(file.name||"Audio")+": "+audioSignature.reason},{status:415});
   const variationIndex=audioUploads.filter(item=>item.state===state).length+1;
   const ownerHash=createHash("sha256").update(id).digest("hex").slice(0,12);
   const contentHash=createHash("sha256").update(bytes).digest("hex").slice(0,12);
   const audioId="atlas-"+ownerHash+"-"+state+"-"+variationIndex+"-"+contentHash;
   const audioTombstone=findAssetDeletionTombstone(registry,audioId);
   if(audioTombstone)return NextResponse.json({error:"معرّف ملف الصوت محجوز في سجل حذف سابق ولا يمكن استعادته عبر استيراد Atlas.",code:"STUDIO_ASSET_ID_TOMBSTONED",asset:{id:audioId,type:audioTombstone.type||"audio"}},{status:409});
   const audioExtension=ext(mime),relative=createImmutableAssetPath("audio",audioId,audioExtension,bytes);
   const audioPath="/assets/"+relative;
   const collision=registry.assets.find(asset=>asset.id===audioId&&asset.type!=="audio");
   if(collision)return NextResponse.json({error:"تعارض معرّف ملف الصوت المولّد مع أصل غير صوتي: "+audioId,code:"ATLAS_AUDIO_ASSET_ID_CONFLICT",asset:{id:audioId}},{status:409});
   const previous=registry.assets.find(asset=>asset.id===audioId&&asset.type==="audio")||null;
   if(previous&&previous.ownerAssetId!==id)return NextResponse.json({error:"معرّف الصوت المولّد مرتبط بشخصية أخرى ولا يمكن نقله تلقائياً.",code:"ATLAS_AUDIO_ASSET_OWNER_CONFLICT",asset:{id:audioId,ownerAssetId:previous.ownerAssetId}},{status:409});
   const audioRecord=createStudioAssetRevision(previous,{
    ...(previous||{}),id:audioId,type:"audio",name:name+" - "+state+(audioUploads.filter(item=>item.state===state).length?" "+(audioUploads.filter(item=>item.state===state).length+1):""),
    filename:String(file.name||audioId).slice(0,120),path:audioPath,category:"character-movement",
    ownerAssetId:id,ownerAudioState:state,atlasAudioCue:{...cue,state},status:"draft",createdAt:previous?.createdAt||now,updatedAt:now,
    releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null
   });
   audioUploads.push({state,cue,relative,bytes,record:audioRecord});
   audioIdsByState[state]??=[];
   audioIdsByState[state].push(audioId);
  }
 }

 let monsterBehavior=null,monsterProductionProfile=existing?.monsterProductionProfile||null;
 const preservedAudioIds=new Set();
 if(audioUploads.length && type==="monster"){
  const sourceBehavior=existing?.monsterProductionProfile?.behavior||existing?.monsterBehavior||{};
  const baseBehavior={...sourceBehavior,attacks:Array.isArray(sourceBehavior.attacks)?sourceBehavior.attacks:[]};
  const events={...(baseBehavior.events||{})};
  for(const [eventId,event] of Object.entries(events)){
   for(const step of Array.isArray(event?.steps)?event.steps:[]){
    if(step?.id!=="atlas-audio-"+eventId&&!String(step?.id||"").startsWith("atlas-audio-"+eventId+"-"))continue;
    for(const sound of Array.isArray(step?.sounds)?step.sounds:[]){
     if(!sound?.assetId)continue;
     const audioAsset=registry.assets.find(asset=>asset.id===sound.assetId&&asset.type==="audio");
     const ownedByThisGeneratedCue=audioAsset?.ownerAssetId===id&&audioAsset?.ownerAudioState===eventId;
     if(!ownedByThisGeneratedCue)preservedAudioIds.add(sound.assetId);
    }
   }
  }
  for(const state of new Set(audioStates)){
   const rawEvent=events[state];
   const existingEvent=rawEvent&&typeof rawEvent==="object"&&!Array.isArray(rawEvent)?rawEvent:{enabled:true,steps:[]};
   const priorSteps=Array.isArray(existingEvent.steps)?existingEvent.steps:[];
   const generatedPrefix="atlas-audio-"+state+"-";
   const priorGenerated=priorSteps.filter(step=>(step?.id==="atlas-audio-"+state||String(step?.id||"").startsWith(generatedPrefix))&&step?.kind==="sound");
   const priorManualSounds=priorGenerated.flatMap(step=>(step.sounds||[]).filter(sound=>{
    if(!sound?.assetId)return true;
    const audioAsset=registry.assets.find(asset=>asset.id===sound.assetId&&asset.type==="audio");
    const isOwned=audioAsset?.ownerAssetId===id&&audioAsset?.ownerAudioState===state;
    if(isOwned)return false;
    preservedAudioIds.add(sound.assetId);
    return true;
   }));
   const steps=priorSteps.filter(step=>step?.id!=="atlas-audio-"+state&&!String(step?.id||"").startsWith(generatedPrefix));
   const grouped=new Map();
   for(const item of audioUploads.filter(entry=>entry.state===state)){
    const atMs=Math.max(0,Math.min(10000,Number(item.cue?.atMs)||0));
    const key=String(atMs);
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(item);
   }
   if(priorManualSounds.length){
    if(!grouped.has("0"))grouped.set("0",[]);
    grouped.get("0").push(...priorManualSounds.map(sound=>({manualSound:sound,cue:{}})));
   }
   if(steps.length+grouped.size>MAX_STEPS_PER_EVENT)return NextResponse.json({error:"عدد خطوات الحدث "+state+" يتجاوز الحد الأقصى بعد إضافة توقيتات الصوت."},{status:400});
   let cueIndex=0;
   for(const [atMsKey,items] of [...grouped.entries()].sort((a,b)=>Number(a[0])-Number(b[0]))){
    const atMs=Number(atMsKey);
    if(items.length>MAX_SOUNDS_PER_STEP)return NextResponse.json({error:"الحدث "+state+" عند "+atMs+" ms يحتوي أكثر من "+MAX_SOUNDS_PER_STEP+" بدائل صوت."},{status:400});
    const cues=items.map((item,index)=>{
     if(item.manualSound)return item.manualSound;
     const cue=item.cue||{},record=item.record;
     return {
      key:"studio-monster-sound-"+record.id,path:record.path,assetId:record.id,
      weight:cue.weight??1,volume:cue.volume??1,rate:cue.rate??1,probability:cue.probability??1
     };
    });
    const firstCue=items.find(item=>!item.manualSound)?.cue||{};
    steps.push({
     id:generatedPrefix+(cueIndex++),kind:"sound",atMs,sounds:cues,
     loop:firstCue.loop===true,
     cooldownMs:firstCue.cooldownMs??(state==="walk"?0:250),
     priority:firstCue.priority??(state==="death"?9:5),
     group:firstCue.group||("atlas-"+createHash("sha256").update(id+":"+state+":"+atMs).digest("hex").slice(0,12)),
     durationMs:firstCue.durationMs??null
    });
   }
   events[state]={...existingEvent,enabled:existingEvent.enabled!==false,steps};
  }
  const knownSoundKeys=new Set([
   ...(soundAssets.assets||[]).map(item=>item.key),
   ...(effectSoundAssets.assets||[]).map(item=>item.key),
   ...registry.assets.filter(asset=>asset.type==="audio"&&asset.status!=="archived").map(asset=>"studio-monster-sound-"+asset.id),
   ...audioUploads.map(item=>"studio-monster-sound-"+item.record.id)
  ]);
  const normalized=normalizeMonsterBehavior({...baseBehavior,events},{soundKeys:key=>knownSoundKeys.has(key)});
  if(!normalized.valid)return NextResponse.json({error:"تعذر ربط أصوات الحركات بإعدادات الوحش.",details:normalized.errors},{status:400});
  monsterBehavior=normalized.behavior;
  monsterProductionProfile={
   ...(existing?.monsterProductionProfile||{}),version:3,behavior:monsterBehavior,
   lifecycle:createMonsterLifecycle({stage:"draft"}),configHash:null
  };
 }
 const gameScalePercent=form.has("gameScalePercent")?Number(form.get("gameScalePercent")):Number(existing?.combat?.sizePercent??100);
 if(!Number.isInteger(gameScalePercent)||gameScalePercent<100||gameScalePercent>1000)return NextResponse.json({error:"حجم النبتة أو الوحش داخل اللعبة يجب أن يكون بين 1× و10× (100% إلى 1000%).",code:"INVALID_CHARACTER_GAME_SCALE"},{status:400});
 let submittedCombatSettings={};
 try{submittedCombatSettings=JSON.parse(String(form.get("combatSettings")||"{}"));}catch{return NextResponse.json({error:"إعدادات القتال المرسلة غير صالحة."},{status:400});}
 if(!submittedCombatSettings||typeof submittedCombatSettings!=="object"||Array.isArray(submittedCombatSettings))return NextResponse.json({error:"إعدادات القتال المرسلة غير صالحة."},{status:400});
 let submittedProjectileLoadout={};
 try{submittedProjectileLoadout=JSON.parse(String(form.get("projectileLoadout")||"{}"));}catch{return NextResponse.json({error:"بيانات مسار القذيفة غير صالحة."},{status:400});}
 if(!submittedProjectileLoadout||typeof submittedProjectileLoadout!=="object"||Array.isArray(submittedProjectileLoadout))return NextResponse.json({error:"بيانات مسار القذيفة غير صالحة."},{status:400});
 const atlasBehavior=String(form.get("behavior")||submittedCombatSettings.behavior||existing?.combat?.mode||"melee");
 const atlasCombatInput={...(existing?.combat||{}),...submittedCombatSettings,...(submittedProjectileLoadout.combat||{}),behavior:atlasBehavior,sizePercent:gameScalePercent};
 let atlasCombatProfile=null;
 if(atlasBehavior!=="projectile"){
  try{atlasCombatProfile=createStudioPlantCombatProfile({...atlasCombatInput,projectile:null});}
  catch(error){return NextResponse.json({error:error.message||"إعدادات القتال غير صالحة."},{status:400});}
 }else if(existing?.combat?.projectile){
  try{atlasCombatProfile=createStudioPlantCombatProfile({...atlasCombatInput,projectile:existing.combat.projectile});}
  catch(error){return NextResponse.json({error:error.message||"إعدادات القتال غير صالحة."},{status:400});}
 }
 let atlasFxProfile=submittedProjectileLoadout.fxProfile||existing?.fxProfile||{version:1,profile:{}};
 const atlasProjectileAssetId=String(form.has("projectileAssetId")?form.get("projectileAssetId"):(atlasBehavior==="projectile"?(existing?.fxProfile?.profile?.projectileAttachment?.assetId||""):"")).trim();
 if(atlasProjectileAssetId){
  const expectedProjectileType=type==="monster"?"monsterProjectile":"plantProjectile";
  const linkedProjectile=registry.assets.find(asset=>asset.id===atlasProjectileAssetId&&(asset.type===expectedProjectileType||asset.type==="projectile"));
  if(!linkedProjectile)return NextResponse.json({error:"القذيفة المحددة غير موجودة أو لا تطابق نوع الشخصية."},{status:404});
  if(linkedProjectile.status==="archived")return NextResponse.json({error:"لا يمكن ربط قذيفة مؤرشفة."},{status:409});
  if(!linkedProjectile.path?.startsWith("/assets/")||linkedProjectile.path.includes(".."))return NextResponse.json({error:"مسار القذيفة المحددة غير صالح."},{status:400});
  let submitted={};
  try{submitted=JSON.parse(String(form.get("projectileAttachment")||"{}"));}catch{return NextResponse.json({error:"بيانات تثبيت القذيفة غير صالحة."},{status:400});}
  const x=Number(submitted.anchor?.x??0.22),y=Number(submitted.anchor?.y??0.52),scale=Number(submitted.scale??1);
  if(!Number.isFinite(x)||x<0||x>1||!Number.isFinite(y)||y<0||y>1||!Number.isFinite(scale)||scale<0.25||scale>2.5)return NextResponse.json({error:"موضع القذيفة أو حجمها خارج النطاق المسموح."},{status:400});
  try{
   atlasCombatProfile=createStudioPlantCombatProfile({...atlasCombatInput,behavior:"projectile",projectile:{id:linkedProjectile.id,path:linkedProjectile.path,filename:linkedProjectile.filename,managed:true,frameCount:linkedProjectile.frameCount??1,rows:linkedProjectile.rows??1,columns:linkedProjectile.columns??1},sizePercent:gameScalePercent});
  }catch(error){return NextResponse.json({error:error.message||"إعداد القتال المرتبط بالقذيفة غير صالح."},{status:400});}
  atlasFxProfile={...atlasFxProfile,version:atlasFxProfile.version||1,profile:{...(atlasFxProfile.profile||{}),projectileAttachment:{...(atlasFxProfile.profile?.projectileAttachment||{}),assetId:linkedProjectile.id,path:linkedProjectile.path,previewUrl:linkedProjectile.previewUrl||linkedProjectile.path,frameCount:Math.max(1,Number(linkedProjectile.frameCount)||1),rows:Math.max(1,Number(linkedProjectile.rows)||1),columns:Math.max(1,Number(linkedProjectile.columns)||1),anchor:{x,y},scale,flipX:submitted.flipX===true}},updatedAt:new Date().toISOString()};
 } else if(atlasBehavior==="projectile"&&!existing?.combat?.projectile){
  return NextResponse.json({error:"اختر قذيفة من المكتبة قبل استيراد شخصية بنظام إطلاق المقذوفات."},{status:400});
 }
 let unifiedCombatFields={};
 if(form.has("unifiedMonsterCombatProfile")){
  if(type!=="monster")return NextResponse.json({error:"إعدادات القتال الموحد متاحة للوحوش فقط."},{status:400});
  let submittedProfile;
  try{submittedProfile=JSON.parse(String(form.get("unifiedMonsterCombatProfile")||""));}catch{return NextResponse.json({error:"إعدادات القتال الموحد ليست JSON صالحاً."},{status:400});}
  try{unifiedCombatFields=updateStudioAuthoringProfile({...(existing||{}),id,type,status:"draft",combat:atlasCombatProfile},"unifiedMonsterCombat",submittedProfile,registry.assets,new Set((soundAssets.assets||[]).map(item=>item.key)));}
  catch(error){return NextResponse.json({error:error.message||"إعدادات القتال الموحد غير صالحة."},{status:400});}
 }
 const recordData={
  ...(existing||{}),...unifiedCombatFields,id,type,name,sortOrder:existing?.sortOrder??nextStudioAssetSortOrder(type,registry.assets),filename:id+extension,path:imagePath,rows:1,columns:frameCount,frameCount,spriteSheet:true,
  atlasFormat:parsed.format,atlasFrames:parsed.frames,atlasFrameConfig:parsed.frameConfig||undefined,
  atlasAnimations:resolvedAtlasEdits.atlasAnimations,atlasCombat:resolvedAtlasEdits.atlasCombat||undefined,
  atlasUserEdits:resolvedAtlasEdits.atlasUserEdits,
  atlasWarnings:[...(parsed.warnings||[]),...(type==="monster"&&!parsed.atlasCombat?["No combat block was provided; BattleScene will use legacy monster behavior."]:[])],
  atlasMetadataPath,atlasAnimationMetadataPath:animationRelative?"/assets/"+animationRelative:undefined,
  animationProfile:existing?.animationProfile||createStudioAnimationProfile({},frameCount),
  combat:atlasCombatProfile,
  effects:Array.isArray(submittedProjectileLoadout.effects)?submittedProjectileLoadout.effects:(existing?.effects||[]),
  ...(atlasFxProfile?{fxProfile:atlasFxProfile}:{}),
  ...(type==="monster"?{monsterProfile:existing?.monsterProfile||createStudioMonsterProfile({})}:{}),
  ...(type==="monster"&&monsterBehavior?{monsterBehavior,monsterProductionProfile}:{}),
  ...(type==="monster"&&existing?.monsterProductionProfile&&!monsterBehavior?{
   monsterProductionProfile:{...existing.monsterProductionProfile,lifecycle:createMonsterLifecycle({stage:"draft"}),configHash:null}
  }:{}),
  ...(audioUploads.length?{
   atlasAudioAssets:{...(existing?.atlasAudioAssets||{}),...audioIdsByState},
   atlasAudioCues:[
    ...(Array.isArray(existing?.atlasAudioCues)?existing.atlasAudioCues:[]).filter(cue=>!new Set(audioStates).has(cue?.state)),
    ...audioUploads.map(item=>({...item.cue,state:item.state,assetId:item.record.id}))
   ]
  }:{}),
  status:"draft",createdAt:existing?.createdAt||now,updatedAt:now,releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,
  flipX:form.has("flipX")?String(form.get("flipX"))==="true":Boolean(existing?.flipX)
 };
 const record=createStudioAssetRevision(existing,recordData);
 const replacedAudioStates=new Set(audioStates);
 const activeAudioIds=new Set(audioUploads.map(item=>item.record.id));
 const archivedAudioRecords=audioFiles.length?registry.assets
  .filter(asset=>asset.type==="audio"&&asset.ownerAssetId===id&&replacedAudioStates.has(asset.ownerAudioState)&&!activeAudioIds.has(asset.id)&&!preservedAudioIds.has(asset.id)&&asset.status!=="archived")
  .map(asset=>createStudioAssetRevision(asset,{...asset,status:"archived",archivedAt:now,updatedAt:now,releaseRequest:null})): [];
 const replacedAudioIds=new Set([...activeAudioIds,...archivedAudioRecords.map(asset=>asset.id)]);
 const nextAssets=registry.assets.filter(asset=>!replacedAudioIds.has(asset.id));
 nextAssets.push(...audioUploads.map(item=>item.record),...archivedAudioRecords);
 let next={...registry,version:registry.version||1,assets:existing?nextAssets.map(asset=>asset.id===id?record:asset):[...nextAssets,record]};
 next.assets=sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(next.assets));
 const transactionPaths=[
  path.join(process.cwd(),"public/assets",imageRelative),path.join(process.cwd(),"public/assets",metadataRelative),
  ...(animationRelative?[path.join(process.cwd(),"public/assets",animationRelative)]:[]),
  ...audioUploads.map(item=>path.join(process.cwd(),"public/assets",item.relative))
 ];
 await withFileRollback(transactionPaths,async()=>{
  for(const [relative,bytes] of [
   [imageRelative,imageBytes],[metadataRelative,metadataBytes],
   ...(animationRelative?[[animationRelative,animationBytes]]:[]),
   ...audioUploads.map(item=>[item.relative,item.bytes])
  ]){
   const target=path.join(process.cwd(),"public/assets",relative);
   await mkdir(path.dirname(target),{recursive:true});
   await atomicWriteFile(target,bytes);
  }
  await saveLocalRegistry(next,registrySha);
 });
 return NextResponse.json({success:true,asset:record,audioAssets:audioUploads.map(item=>item.record),storage:"local",operation:existing?"replaced":"created"});
}
function githubHeaders(token){return {Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"};}
function githubUrl(filePath){return "https://api.github.com/repos/"+(process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters")+"/contents/"+filePath;}
async function githubGetDocument(filePath,token,branch){const response=await fetch(githubUrl(filePath)+"?ref="+encodeURIComponent(branch),{headers:githubHeaders(token)});if(response.status===404)return null;if(!response.ok)throw Error("GitHub read failed ("+response.status+").");const data=await response.json();return {content:Buffer.from(data.content||"","base64").toString("utf8"),sha:data.sha};}
async function githubGet(filePath,token,branch){const document=await githubGetDocument(filePath,token,branch);return document?.content??null;}
function githubApiUrl(endpoint){return "https://api.github.com/repos/"+(process.env.STUDIO_GITHUB_REPOSITORY||"waelkamira/FarmVsMonsters")+endpoint;}
async function githubGetPullRequest(number,token){
 const response=await fetch(githubApiUrl("/pulls/"+Number(number)),{headers:githubHeaders(token)});
 if(response.status===404)return null;
 if(!response.ok)throw Error("GitHub pull request lookup failed ("+response.status+").");
 const pr=await response.json();
 return {number:pr.number,url:pr.html_url,state:pr.state,merged:Boolean(pr.merged||pr.merged_at),mergedAt:pr.merged_at||null,nodeId:pr.node_id,branch:pr.head?.ref,draft:Boolean(pr.draft)};
}
async function githubDeleteIfExists(filePath,message,token,branch){
 const document=await githubGetDocument(filePath,token,branch);
 if(!document)return false;
 const response=await fetch(githubUrl(filePath),{method:"DELETE",headers:{...githubHeaders(token),"Content-Type":"application/json"},body:JSON.stringify({message,branch,sha:document.sha})});
 if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.message||"GitHub delete failed ("+response.status+").");}
 return true;
}
async function githubGetRef(token,branch){
 const response=await fetch(githubApiUrl("/git/ref/heads/"+encodeURIComponent(branch)),{headers:githubHeaders(token),cache:"no-store"});
 if(response.status===404)return null;
 if(!response.ok)throw Error("GitHub branch lookup failed ("+response.status+").");
 return (await response.json()).object?.sha||null;
}
async function githubCreateReleaseBranch(token,baseBranch,branch){
 if(await githubGetRef(token,branch))return;
 const baseSha=await githubGetRef(token,baseBranch);
 if(!baseSha)throw Error("Production branch was not found.");
 const response=await fetch(githubApiUrl("/git/refs"),{method:"POST",headers:{...githubHeaders(token),"Content-Type":"application/json"},body:JSON.stringify({ref:"refs/heads/"+branch,sha:baseSha})});
 if(response.ok)return;
 if(response.status===422&&await githubGetRef(token,branch))return;
 const data=await response.json().catch(()=>({}));
 throw Error(data.message||"GitHub release branch creation failed ("+response.status+").");
}
async function githubListReleasePullRequests(token,baseBranch){
 const requests=[];
 for(let page=1;page<=100;page++){
  const response=await fetch(githubApiUrl("/pulls?state=all&base="+encodeURIComponent(baseBranch)+"&per_page=100&page="+page),{headers:githubHeaders(token),cache:"no-store"});
  if(!response.ok)throw Error("GitHub release request lookup failed ("+response.status+").");
  const batch=await response.json();
  if(!Array.isArray(batch))throw Error("GitHub release request lookup returned an invalid response.");
  requests.push(...batch);
  if(batch.length<100)return requests;
 }
 throw Error("GitHub release request lookup exceeded its safe pagination limit.");
}
async function githubFindReleasePullRequest(token,baseBranch,marker){
 const requests=await githubListReleasePullRequests(token,baseBranch);
 return requests.find((item)=>String(item.body||"").includes(marker)&&item.state==="open")||null;
}
async function githubFindLatestReleasePullRequest(token,baseBranch,marker){
 const requests=await githubListReleasePullRequests(token,baseBranch);
 const item=requests.filter((candidate)=>String(candidate.body||"").includes(marker)).sort((a,b)=>String(b.updated_at||"").localeCompare(String(a.updated_at||"")))[0];
 return item?{number:item.number,url:item.html_url,branch:item.head?.ref,state:item.state,merged:Boolean(item.merged||item.merged_at),mergedAt:item.merged_at||null,createdAt:item.created_at||null,nodeId:item.node_id,draft:Boolean(item.draft)}:null;
}
function releaseAssetFingerprint(asset){
 const identity={
  id:asset?.id,type:asset?.type,revision:asset?.revision||1,path:asset?.path,
  filename:asset?.filename,rows:asset?.rows,columns:asset?.columns,frameCount:asset?.frameCount,
  spriteSheet:asset?.spriteSheet,animationProfile:asset?.animationProfile,rigProfile:asset?.rigProfile,fxProfile:asset?.fxProfile,projectileProfile:asset?.projectileProfile,
  combat:asset?.combat,monsterProfile:asset?.monsterProfile,singleImageProfile:asset?.singleImageProfile,flipX:asset?.flipX,
  effects:asset?.effects,effectAnchors:asset?.effectAnchors,atlasAudioAssets:asset?.atlasAudioAssets,atlasAudioCues:asset?.atlasAudioCues,projectileImpactAnchor:asset?.projectileImpactAnchor,stateAnimations:asset?.stateAnimations,animationStates:asset?.animationStates,monsterStatusEffects:asset?.monsterStatusEffects,cutoutRigProfile:asset?.cutoutRigProfile,pvzRigProfile:asset?.pvzRigProfile,pvzEffectsProfile:asset?.pvzEffectsProfile
 };
 return createHash("sha256").update(JSON.stringify(identity)).digest("hex").slice(0,16);
}
async function githubConvertPullRequestToDraft(token,nodeId){
 const response=await fetch("https://api.github.com/graphql",{method:"POST",headers:{...githubHeaders(token),"Content-Type":"application/json"},body:JSON.stringify({query:"mutation($id:ID!){convertPullRequestToDraft(input:{pullRequestId:$id}){pullRequest{id isDraft}}}",variables:{id:nodeId}})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data.errors?.length||!data.data?.convertPullRequestToDraft?.pullRequest?.isDraft)throw Error(data.errors?.[0]?.message||"Could not move the release PR to draft before updating its registry.");
}
async function githubMarkPullRequestReady(token,nodeId){
 const response=await fetch("https://api.github.com/graphql",{method:"POST",headers:{...githubHeaders(token),"Content-Type":"application/json"},body:JSON.stringify({query:"mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{id isDraft}}}",variables:{id:nodeId}})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data.errors?.length||data.data?.markPullRequestReadyForReview?.pullRequest?.isDraft!==false)throw Error(data.errors?.[0]?.message||"Could not mark the staged release PR ready for review.");
}
async function githubCreateReleasePullRequest(token,{branch,base,title,body,marker}){
 const existing=await githubFindReleasePullRequest(token,base,marker);
 if(existing)return {number:existing.number,url:existing.html_url,state:existing.state,merged:Boolean(existing.merged||existing.merged_at),createdAt:existing.created_at||null,branch:existing.head?.ref,nodeId:existing.node_id,draft:Boolean(existing.draft)};
 const response=await fetch(githubApiUrl("/pulls"),{method:"POST",headers:{...githubHeaders(token),"Content-Type":"application/json"},body:JSON.stringify({head:branch,base,title,body,draft:true})});
 if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.message||"GitHub release pull request creation failed ("+response.status+").");}
 const pr=await response.json();
 return {number:pr.number,url:pr.html_url,state:pr.state,merged:Boolean(pr.merged||pr.merged_at),createdAt:pr.created_at||null,branch:pr.head?.ref,nodeId:pr.node_id,draft:Boolean(pr.draft)};
}
async function beginProductionRelease(token,id,operation,baseBranch,asset){
 const fingerprint=releaseAssetFingerprint(asset);
 const marker="<!-- studio-release:"+operation+":"+id+":"+fingerprint+" -->";
 const requests=await githubListReleasePullRequests(token,baseBranch);
 const matches=requests.filter((item)=>String(item.body||"").includes(marker)).sort((a,b)=>String(b.updated_at||"").localeCompare(String(a.updated_at||"")));
 const completed=matches.find((item)=>item.merged||item.merged_at);
 if(completed)return {branch:completed.head.ref,marker,fingerprint,completed:{number:completed.number,url:completed.html_url,state:completed.state,merged:true,mergedAt:completed.merged_at||null,createdAt:completed.created_at||null,branch:completed.head?.ref}};
 const existing=matches.find((item)=>item.state==="open");
 if(existing)return {branch:existing.head.ref,marker,fingerprint,pr:{number:existing.number,url:existing.html_url,state:existing.state,merged:false,createdAt:existing.created_at||null,branch:existing.head?.ref,nodeId:existing.node_id,draft:Boolean(existing.draft)}};
 const suffix=createHash("sha256").update(operation+":"+fingerprint).digest("hex").slice(0,8);
 const releaseBranch=createStudioReleaseBranchName(id,suffix);
 await githubCreateReleaseBranch(token,baseBranch,releaseBranch);
 return {branch:releaseBranch,marker,fingerprint,pr:null};
}
async function finishProductionRelease(token,release,{baseBranch,title,body,asset}){
 const pr=release.pr||await githubCreateReleasePullRequest(token,{branch:release.branch,base:baseBranch,title,body:body+String.fromCharCode(10)+String.fromCharCode(10)+release.marker,marker:release.marker});
 if(!pr.branch||pr.branch!==release.branch)throw Object.assign(new Error("Release PR head does not match the prepared release branch; no registry state was recorded."),{code:"STUDIO_RELEASE_BRANCH_MISMATCH"});
 if(pr.merged){
  const productionDocument=await githubGetDocument(REGISTRY_PATH,token,baseBranch);
  const productionRegistry=productionDocument?JSON.parse(productionDocument.content):{assets:[],deletedAssetIds:[]};
  const verified=findAssetDeletionTombstone(productionRegistry,asset.id)?.releaseRequest?.number===pr.number;
  if(!verified)throw Error("A previous release PR was merged without its matching registry state. Automatic finalization was blocked; manual repair is required.");
  return {number:pr.number,url:pr.url,branch:pr.branch,state:"merged",operation:"delete",fingerprint:release.fingerprint,requestedAt:pr.createdAt||null};
 }
 if(pr.state!=="open")throw Error("The release PR is not open; registry state was not finalized.");
 let nodeId=pr.nodeId,draft=pr.draft;
 if(!nodeId){const detail=await githubGetPullRequest(pr.number,token);nodeId=detail?.nodeId;draft=detail?.draft;}
 if(!nodeId)throw Error("GitHub did not return the release PR node ID.");
 if(!draft){await githubConvertPullRequestToDraft(token,nodeId);draft=true;}
 const releaseRequest={number:pr.number,url:pr.url,branch:pr.branch,state:"open",operation:"delete",fingerprint:release.fingerprint,requestedAt:pr.createdAt||null};
 await writeProductionRegistryRelease(token,pr.branch,asset,releaseRequest);
 const stagedDocument=await githubGetDocument(REGISTRY_PATH,token,pr.branch);
 const stagedRegistry=stagedDocument?JSON.parse(stagedDocument.content):{assets:[],deletedAssetIds:[]};
 const staged=findAssetDeletionTombstone(stagedRegistry,asset.id)?.releaseRequest?.number===pr.number;
 if(!staged)throw Error("The release registry change could not be verified on the PR head; the PR remains draft and cannot be merged.");
 if(draft)await githubMarkPullRequestReady(token,nodeId);
 return releaseRequest;
}
async function writeProductionRegistryRelease(token,branch,asset,releaseRequest){
 const document=await githubGetDocument(REGISTRY_PATH,token,branch);
 const registry=document?JSON.parse(document.content):{version:1,assets:[],deletedAssetIds:[]};
 registry.assets=Array.isArray(registry.assets)?registry.assets:[];
 registry.deletedAssetIds=Array.isArray(registry.deletedAssetIds)?registry.deletedAssetIds:[];
 registry.assets=registry.assets.filter((item)=>item.id!==asset.id);
 const tombstone={id:asset.id,type:asset.type,path:asset.path,filename:asset.filename,deletedAt:asset.deletedAt||releaseRequest.requestedAt||new Date().toISOString(),releaseRequest:{...releaseRequest,operation:"delete"}};
 const oldIndex=registry.deletedAssetIds.findIndex((entry)=>typeof entry==="string"?entry===asset.id:entry?.id===asset.id);
 if(oldIndex>=0)registry.deletedAssetIds[oldIndex]=tombstone;else registry.deletedAssetIds.push(tombstone);
 const content=JSON.stringify(registry,null,2)+"\n";
 if(document?.content===content)return;
 await githubPut(REGISTRY_PATH,Buffer.from(content),"studio: record delete request for "+asset.id,token,branch,document?.sha??null);
}
async function removeLocalAssetManifestReferences(assetPaths,assetIds=[]){
  const target=path.join(process.cwd(),"public/assets/asset-manifest.json");
  try{
   const manifest=removeManifestAssetReferences(JSON.parse(await readFile(target,"utf8")),assetPaths,assetIds);
   await atomicWriteFile(target,JSON.stringify(manifest,null,2)+"\n");
   const auditPath=path.join(process.cwd(),"public/assets/asset-audit.json");
   try{
    const audit=synchronizeAssetAudit(JSON.parse(await readFile(auditPath,"utf8")),manifest,assetIds);
    await atomicWriteFile(auditPath,JSON.stringify(audit,null,2)+"\n");
   }catch(error){if(error.code!=="ENOENT")throw error;}
  }catch(error){if(error.code!=="ENOENT")throw error;}
 }
 async function removeGithubAssetManifestReferences(assetPaths,token,branch){
  return removeAssetManifestReferencesFromBranch({
   assetPaths,
   branch,
   getDocument:(filePath,ref)=>githubGetDocument(filePath,token,ref),
   putFile:(filePath,bytes,message,ref,expectedSha)=>githubPut(filePath,bytes,message,token,ref,expectedSha)
  });
 }
 async function githubPut(filePath,bytes,message,token,branch,expectedSha){const api=githubUrl(filePath),headers=githubHeaders(token);const check=await fetch(api+"?ref="+encodeURIComponent(branch),{headers});let sha=null;if(check.ok)sha=(await check.json()).sha;else if(check.status!==404)throw Error("GitHub lookup failed ("+check.status+").");assertExpectedContentSha(expectedSha,sha);const saved=await fetch(api,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({message,branch,content:Buffer.from(bytes).toString("base64"),...(sha?{sha}:{})})});if(!saved.ok){const data=await saved.json().catch(()=>({}));throw Error(data.message||"GitHub save failed ("+saved.status+").");}}
async function localStageEncounterConfig(){
 try{return JSON.parse(await readFile(path.join(process.cwd(),"game/data/stageEncounterConfig.json"),"utf8"));}
 catch(error){if(error.code==="ENOENT")return {stages:{}};throw error;}
}
function stageReferenceConflict(id,config){
 const references=getStageAssetReferences(config,id);
 if(!references.length)return null;
 const locations=references.map(item=>item.kind==="monster"?`\u0627\u0644\u0645\u0631\u062d\u0644\u0629 ${item.stageId}\u060c \u0627\u0644\u0645\u0648\u062c\u0629 ${item.wave}`:`\u0627\u0644\u0645\u0631\u062d\u0644\u0629 ${item.stageId}`).join("\u061b ");
 return `\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u0627\u0644\u0623\u0635\u0644 \u0644\u0623\u0646\u0647 \u0645\u0633\u062a\u062e\u062f\u0645 \u0641\u064a \u0625\u0639\u062f\u0627\u062f\u0627\u062a \u0627\u0644\u0645\u0631\u0627\u062d\u0644: ${locations}. \u0623\u0632\u0644 \u0645\u0631\u0627\u062c\u0639 \u0627\u0644\u0645\u0631\u062d\u0644\u0629 \u0623\u0648\u0644\u0627\u064b.`;
}
const localRegistryPath=()=>path.join(process.cwd(),"game/data/studioAssetRegistry.json");
async function localRegistrySnapshot(){
 const snapshot=await readLocalRegistrySnapshot(localRegistryPath());
 const registry=snapshot.registry||{version:1,assets:[]};
 return {...snapshot,registry:{...registry,assets:sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(registry.assets||[]))}};
}
async function localRegistry(){return (await localRegistrySnapshot()).registry;}
async function saveLocalRegistry(registry,expectedSha){if(expectedSha===undefined)throw new TypeError("Expected registry content hash is required.");return writeLocalRegistryAtomically(localRegistryPath(),registry,expectedSha);}
async function studioRegistryWriteSnapshot(){
 const driver=getStudioStorageDriver();
 if(driver==="local"){
  const snapshot=await localRegistrySnapshot();
  return {registry:snapshot.registry,storage:"local",save:(registry)=>saveLocalRegistry(registry,snapshot.sha)};
 }
 const token=process.env.STUDIO_GITHUB_TOKEN,branch=process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
 if(!token)throw new Error("STUDIO_GITHUB_TOKEN is required to save Studio changes.");
 const document=await githubGetDocument(REGISTRY_PATH,token,branch);
 if(!document)throw new Error("لم يتم العثور على سجل أصول Studio في فرع الحفظ.");
 let registry;
 try{registry=JSON.parse(document.content);}catch{throw new Error("سجل أصول Studio في GitHub ليس JSON صالحاً.");}
 if(!registry||!Array.isArray(registry.assets))throw new Error("سجل أصول Studio في GitHub غير صالح.");
 registry.assets=sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(registry.assets));
 return {
  registry,storage:"github",
  save:(nextRegistry)=>githubPut(REGISTRY_PATH,Buffer.from(JSON.stringify(nextRegistry,null,2),"utf8"),"studio: save Atlas editor changes",token,branch,document.sha)
 };
}
function addMonsterAttackProjectilePreviewUrls(asset,github=getStudioStorageDriver()==="github"){
 if(asset?.type!=="monster")return asset;
 const withPreviews=behavior=>behavior&&typeof behavior==="object"?{
  ...behavior,
  attacks:Array.isArray(behavior.attacks)?behavior.attacks.map(attack=>{
   const projectile=attack?.projectile;
   if(typeof projectile?.path!=="string")return attack;
   return {...attack,projectile:{...projectile,previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(projectile.path):projectile.path}};
  }):behavior.attacks,
  events:behavior.events&&typeof behavior.events==="object"?Object.fromEntries(Object.entries(behavior.events).map(([eventId,event])=>[eventId,{
   ...event,
   steps:Array.isArray(event?.steps)?event.steps.map(step=>step?.kind==="sound"&&Array.isArray(step.sounds)?{...step,sounds:step.sounds.map(sound=>typeof sound?.path==="string"?{...sound,previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(sound.path):sound.path}:sound)}:step):event.steps
  }])):behavior.events
 }:behavior;
 const profile=asset.monsterProductionProfile;
 return {...asset,
  ...(profile?.behavior?{monsterProductionProfile:{...profile,behavior:withPreviews(profile.behavior)}}:{}),
  ...(asset.monsterBehavior?{monsterBehavior:withPreviews(asset.monsterBehavior)}:{}),
  ...(asset.unifiedCombatProfile?{unifiedCombatProfile:{
   ...asset.unifiedCombatProfile,
   attacks:(asset.unifiedCombatProfile.attacks||[]).map(attack=>{
    const projectile=attack?.projectile;
    return typeof projectile?.path==="string"
     ?{...attack,projectile:{...projectile,previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(projectile.path):projectile.path}}
     :attack;
   })
  }}:{}),
  ...(asset.stateAnimations?{stateAnimations:Object.fromEntries(Object.entries(asset.stateAnimations).map(([stateId,state])=>[stateId,{...state,previewUrl:typeof state?.path==="string"?(github?"/api/studio/assets?preview="+encodeURIComponent(state.path):state.path):state?.path}]))}:{}),
  ...(Array.isArray(asset.animationStates)?{animationStates:asset.animationStates.map(state=>({...state,previewUrl:typeof state?.path==="string"?(github?"/api/studio/assets?preview="+encodeURIComponent(state.path):state.path):state?.path}))}:{}),
  ...(asset.combat?.projectile?.path?{combat:{...asset.combat,projectile:{...asset.combat.projectile,previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(asset.combat.projectile.path):asset.combat.projectile.path}}}:{})
 };
}
function addStatePreviewUrls(asset){return addMonsterAttackProjectilePreviewUrls(asset);}
function addPreviewUrls(registry){const driver=getStudioStorageDriver(),github=driver==="github";const assets=(registry.assets||[]).filter(asset=>!isRetiredEnemyAsset(asset));return {...registry,storage:driver,assets:assets.map(asset=>({...addMonsterAttackProjectilePreviewUrls(asset,github),previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(asset.path):asset.path,...(asset.stateAnimations?{stateAnimations:Object.fromEntries(Object.entries(asset.stateAnimations).map(([stateId,state])=>[stateId,{...state,previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(state.path):state.path}]))}:{}),...(Array.isArray(asset.animationStates)?{animationStates:asset.animationStates.map(state=>({...state,previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(state.path):state.path}))}:{}),rigParts:serializeRigParts(assets,asset),...(asset.combat?.projectile?{combat:{...asset.combat,projectile:{...asset.combat.projectile,frameCount:asset.combat.projectile.frameCount??1,rows:asset.combat.projectile.rows??1,columns:asset.combat.projectile.columns??1,previewUrl:github?"/api/studio/assets?preview="+encodeURIComponent(asset.combat.projectile.path):asset.combat.projectile.path}}}:{})}))};}
function monsterProductionConfig(asset){return createMonsterProductionConfig(asset);}
function readCombatForm(form,projectile,existing){
 const previous=existing?.combat;
 return createStudioPlantCombatProfile({
  projectile:projectile||null,
  behavior:String(form.get("behavior")||previous?.mode||"melee"),
  statusEffectId:form.get("statusEffectId")??previous?.statusEffectId??null,
  energyCost:form.get("energyCost")??previous?.energyCost??60,
  hp:form.get("hp")??previous?.hp??150,
  cooldownMs:form.get("cooldownMs")??previous?.cooldownMs??1800,
  damage:form.get("damage")??previous?.damage??30,
  range:form.get("range")??previous?.range??500,
  rangeStage:form.get("rangeStage")??previous?.rangeStage??8,
  rangeStageUserEdited:form.get("rangeStageUserEdited")!=null?String(form.get("rangeStageUserEdited"))==="true":previous?.rangeStageUserEdited===true,
  projectileSpeed:form.get("projectileSpeed")??previous?.projectileSpeed??280,
  projectileHeight:form.get("projectileHeight")??previous?.projectileHeight??0,
  projectileEffectColor:form.get("projectileEffectColor")??previous?.projectileEffectColor??"#ffc247",
  projectileRotation:form.get("projectileRotation")??previous?.projectileRotation??0,
  projectileRotationMode:form.get("projectileRotationMode")??previous?.projectileRotationMode??"auto",
  projectileRotationOffset:form.get("projectileRotationOffset")??previous?.projectileRotationOffset??0,
  projectileRotationSmoothing:form.get("projectileRotationSmoothing")??previous?.projectileRotationSmoothing??35,
  projectileRotationKeyframes: (() => { const raw=form.get("projectileRotationKeyframes"); if(raw==null||raw==="") return previous?.projectileRotationKeyframes??null; try{return JSON.parse(String(raw));}catch{throw new Error("Invalid projectile rotation keyframes JSON.");} })(),
  projectileTrajectoryType:form.get("projectileTrajectoryType")??previous?.projectileTrajectoryType??"arc",
  projectilePathPoints: (() => { const raw = form.get("projectilePathPoints"); if (raw == null || raw === "") return previous?.projectilePathPoints ?? null; try { return JSON.parse(String(raw)); } catch { throw new Error("Invalid projectile path points JSON."); } })(),
  projectileCurveX:form.get("projectileCurveX")??previous?.projectileCurveX??0,
  projectileCurveY:form.get("projectileCurveY")??previous?.projectileCurveY??110,
  projectileLaunchOffsetX:form.get("projectileLaunchOffsetX")??previous?.projectileLaunchOffsetX??14,
  projectileLaunchOffsetY:form.get("projectileLaunchOffsetY")??previous?.projectileLaunchOffsetY??-30,
  projectileTargetOffsetX:form.get("projectileTargetOffsetX")??previous?.projectileTargetOffsetX??0,
  projectileTargetOffsetY:form.get("projectileTargetOffsetY")??previous?.projectileTargetOffsetY??0,
  projectileCollisionRadius:form.get("projectileCollisionRadius")??previous?.projectileCollisionRadius??22,
  projectileSizePercent:form.get("projectileSizePercent")??previous?.projectileSizePercent??100,
  energyAmount:form.get("energyAmount")??previous?.energyAmount??15,
  energyIntervalMs:form.get("energyIntervalMs")??previous?.energyIntervalMs??12000,
  sizePercent:form.get("sizePercent")??previous?.sizePercent??100,
  flipX:form.get("flipX")==="true"
 });
}
export async function GET(req){
 const driver=getStudioStorageDriver();
 const catalog=req.nextUrl.searchParams.get("catalog");
 const localGameCatalog=driver==="local"&&(catalog==="testing"||catalog==="testing-monsters");
 if(!authorized(req)&&!localGameCatalog)return NextResponse.json({error:"Unauthorized."},{status:401});
 if(driver==="github"){
  const token=process.env.STUDIO_GITHUB_TOKEN,branch=process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
  if(!token)return NextResponse.json({error:"STUDIO_GITHUB_TOKEN is required."},{status:503});
  if(catalog==="testing-monsters"){
   try{
    const raw=await githubGet(REGISTRY_PATH,token,branch);
    const registry=raw?JSON.parse(raw):{version:1,assets:[]};
    registry.assets=sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(registry.assets||[]));
    const candidates=await Promise.all((registry.assets||[]).filter(asset=>asset.type==="monster"&&["testing","draft"].includes(asset.status)).map(async asset=>{
     if(!asset.releaseRequest?.number)return asset;
     try{return resolveStudioReleaseAsset(asset,await githubGetPullRequest(asset.releaseRequest.number,token));}catch{return asset;}
    }));
    const monsters=candidates.filter(asset=>["testing","draft"].includes(asset.status)).map(asset=>({...addStatePreviewUrls(asset),testOnly:true,path:"/api/studio/assets?preview="+encodeURIComponent(asset.path),rigParts:serializeRigParts(registry.assets||[],asset),fxProfile:serializeAssetFxProfile(registry.assets||[],asset),atlasAudio:serializeAtlasAudioAssets(registry.assets||[],asset)}));
    return NextResponse.json({version:1,monsters},{headers:{"Cache-Control":"private, no-store"}});
   }catch(error){return NextResponse.json({error:error.message||"Could not load testing monster catalog."},{status:502});}
  }
  if(catalog==="testing"){
   try{
    const raw=await githubGet(REGISTRY_PATH,token,branch);
    const registry=raw?JSON.parse(raw):{version:1,assets:[]};
    registry.assets=sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(registry.assets||[]));
    const candidates=await Promise.all((registry.assets||[]).filter(asset=>asset.type==="plant"&&["testing","draft"].includes(asset.status)).map(async asset=>{
     if(!asset.releaseRequest?.number)return asset;
     try{return resolveStudioReleaseAsset(asset,await githubGetPullRequest(asset.releaseRequest.number,token));}catch{return asset;}
    }));
    const plants=candidates.filter(asset=>["testing","draft"].includes(asset.status)).map(asset=>({
     ...addStatePreviewUrls(asset),
     path:"/api/studio/assets?preview="+encodeURIComponent(asset.path),
     rigParts:serializeRigParts(registry.assets||[],asset),
     fxProfile:serializeAssetFxProfile(registry.assets||[],asset),
     atlasAudio:serializeAtlasAudioAssets(registry.assets||[],asset),
     ...(asset.combat?.projectile?{combat:{...asset.combat,projectile:{...asset.combat.projectile,frameCount:asset.combat.projectile.frameCount??1,rows:asset.combat.projectile.rows??1,columns:asset.combat.projectile.columns??1,path:"/api/studio/assets?preview="+encodeURIComponent(asset.combat.projectile.path)}}}:{})
    }));
    return NextResponse.json({version:1,plants},{headers:{"Cache-Control":"private, no-store"}});
   }catch(error){return NextResponse.json({error:error.message||"Could not load testing catalog."},{status:502});}
  }
  const preview=req.nextUrl.searchParams.get("preview");
  if(preview!==null){
   if(/hyena|dragon/i.test(preview))return NextResponse.json({error:"This enemy asset has been permanently retired."},{status:410,headers:{"Cache-Control":"private, no-store"}});
   const allowedTypes={".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".gif":"image/gif",".mp3":"audio/mpeg",".wav":"audio/wav",".ogg":"audio/ogg",".m4a":"audio/mp4"};
   const extension=path.extname(preview).toLowerCase();
   if(!preview.startsWith("/assets/")||preview.includes("..")||!allowedTypes[extension])return NextResponse.json({error:"Invalid asset preview path."},{status:400});
   const cacheKey=branch+":"+preview;
   const cached=previewCache.get(cacheKey);
   if(cached&&cached.expiresAt>Date.now())return new NextResponse(cached.bytes,{headers:{"Content-Type":allowedTypes[extension],"Cache-Control":"private, max-age=300","X-Content-Type-Options":"nosniff"}});
   if(cached)previewCache.delete(cacheKey);
   const fetchPreview=async(ref)=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),30_000);
    try{
     const response=await fetch(githubUrl("web/public"+preview)+"?ref="+encodeURIComponent(ref),{headers:{...githubHeaders(token),Accept:"application/vnd.github.raw"},signal:controller.signal});
     const bytes=response.ok?Buffer.from(await response.arrayBuffer()):null;
     return {response,bytes};
    }finally{clearTimeout(timeout);}
   };
   try{
    let upstream=await fetchPreview(branch);
    if(upstream.response.status===404){
     const targetBranch=process.env.STUDIO_PUBLISH_BRANCH||"main";
     if(targetBranch!==branch)upstream=await fetchPreview(targetBranch);
    }
    if(!upstream.response.ok)return NextResponse.json({error:"GitHub preview failed ("+upstream.response.status+")."},{status:upstream.response.status===404?404:502});
    previewCache.set(cacheKey,{bytes:upstream.bytes,expiresAt:Date.now()+300_000});
    while(previewCache.size>100)previewCache.delete(previewCache.keys().next().value);
    return new NextResponse(upstream.bytes,{headers:{"Content-Type":allowedTypes[extension],"Cache-Control":"private, max-age=300","X-Content-Type-Options":"nosniff"}});
   }catch(error){
    const timedOut=error?.name==="TimeoutError"||error?.name==="AbortError";
    return NextResponse.json({error:timedOut?"GitHub preview timed out after 30 seconds.":(error.message||"Preview fetch failed.")},{status:timedOut?504:502});
   }
  }
  try{
    const document=await githubGetDocument(REGISTRY_PATH,token,branch);
    const registry=document?JSON.parse(document.content):{version:1,assets:[]};
    registry.assets=sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(registry.assets||[]));
    const productionDocument=branch===(process.env.STUDIO_PUBLISH_BRANCH||"main")?document:await githubGetDocument(REGISTRY_PATH,token,process.env.STUDIO_PUBLISH_BRANCH||"main");
    if(!productionDocument)throw new Error("Production Studio registry is unavailable; deletion state cannot be verified.");
    const productionRegistry=JSON.parse(productionDocument.content);
    let releasePullRequests=[];
    try{releasePullRequests=await githubListReleasePullRequests(token,process.env.STUDIO_PUBLISH_BRANCH||"main");}catch{}
    const assets=await Promise.all((registry.assets||[]).map(async asset=>{
    let request=asset.releaseRequest||null,pr=null;
    if(request?.number){
     try{pr=await githubGetPullRequest(request.number,token);}catch{}
    }else{
     const matched=releasePullRequests.filter((candidate)=>String(candidate.body||"").includes("<!-- studio-release:publish:"+asset.id+":")||String(candidate.body||"").includes("<!-- studio-release:delete:"+asset.id+":"))
      .sort((a,b)=>String(b.updated_at||"").localeCompare(String(a.updated_at||"")))[0];
     if(matched){
      const operation=String(matched.body||"").includes("<!-- studio-release:delete:"+asset.id+":")?"delete":"publish";
      request={number:matched.number,url:matched.html_url,branch:matched.head?.ref,state:matched.state,operation};
      pr={number:matched.number,url:matched.html_url,state:matched.state,merged:Boolean(matched.merged||matched.merged_at),mergedAt:matched.merged_at||null};
     }
    }
    if(!request?.number)return asset;
    try{
     if(!pr)pr=await githubGetPullRequest(request.number,token);
     return resolveStudioReleaseAsset({...asset,releaseRequest:request},pr);
    }catch{return {...asset,status:"approved",releaseRequest:{...request,state:"unknown"}};}
   }));
    const releaseBranch=process.env.STUDIO_PUBLISH_BRANCH||"main";
    let syncStates=["Production differs"];
    try{const [sourceTip,productionTip]=await Promise.all([githubGetRef(token,branch),githubGetRef(token,releaseBranch)]);if(sourceTip&&sourceTip===productionTip)syncStates=["Synced"];}catch{}
    const finalizedAssets=applyProductionDeletionTombstones(assets,productionRegistry.deletedAssetIds);
    return NextResponse.json({...addPreviewUrls({...registry,assets:finalizedAssets}),syncStates,sourceBranch:branch},{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){return NextResponse.json({error:error.message},{status:502});}
 }
 const localCatalog=req.nextUrl.searchParams.get("catalog");
 if(localCatalog==="testing-monsters"||localCatalog==="testing"){
  try{
   const registry=await localRegistry();
   const type=localCatalog==="testing-monsters"?"monster":"plant";
   const candidates=(registry.assets||[]).filter(asset=>asset.type===type&&["testing","draft"].includes(asset.status));
   if(type==="monster"){
    const monsters=candidates.map(asset=>({...addStatePreviewUrls(asset),testOnly:true,rigParts:serializeRigParts(registry.assets||[],asset),fxProfile:serializeAssetFxProfile(registry.assets||[],asset)}));
    return NextResponse.json({version:1,monsters},{headers:{"Cache-Control":"private, no-store"}});
   }
   const plants=candidates.map(asset=>({...addStatePreviewUrls(asset),rigParts:serializeRigParts(registry.assets||[],asset),fxProfile:serializeAssetFxProfile(registry.assets||[],asset),atlasAudio:serializeAtlasAudioAssets(registry.assets||[],asset)}));
   return NextResponse.json({version:1,plants},{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){return NextResponse.json({error:error.message||"تعذر تحميل كتالوج اختبار Studio المحلي."},{status:500});}
 }
 const gitStatus=await getLocalGitStatus();
 return NextResponse.json({...addPreviewUrls(await localRegistry()),syncStates:gitStatus.syncStates,gitStatus,sourceBranch:"local"},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req,{expectedType=null}={}){
 if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(!canWriteStudioStorage())return NextResponse.json({error:"لا يمكن إنشاء أو تعديل مسودة من واجهة الإنتاج. استخدم بيئة التطوير المحلية ثم راجع طلب النشر."},{status:403});
 return withLocalRegistryLock(async()=>{
 let form;try{form=await req.formData();}catch{return NextResponse.json({error:"Invalid multipart upload."},{status:400});}
 if(form.has("atlasAudioOperation"))return withLocalRegistryLock(()=>manageAtlasAudio(form));
 const isAtlasImport=form.has("atlasImage")||form.has("atlasMetadata")||form.has("atlasAnimationMetadata");
 const id=isAtlasImport?"":String(form.get("id")||"").trim().toLowerCase(),type=String(form.get("type")||""),config=STUDIO_ASSET_TYPES[type],file=form.get("file"),projectileFile=form.get("projectileFile"),stateAnimationFile=form.get("stateAnimationFile"),stateId=String(form.get("stateId")||""),stateRows=Number(form.get("stateRows")||1),stateColumns=Number(form.get("stateColumns")||1),stateFrameCount=Number(form.get("stateFrameCount")||1),stateFps=Number(form.get("stateFps")||10),rows=Number(form.get("rows")||1),columns=Number(form.get("columns")||1),frameCount=Number(form.get("frameCount")||9),replace=String(form.get("replace")||"false")==="true";
 if(expectedType&&type!==expectedType)return NextResponse.json({error:expectedType==="monster"?"هذا المسار مخصص لحفظ أصول الوحوش فقط.":"نوع الأصل غير مسموح في هذا المسار."},{status:400});
 if(!config||(!isAtlasImport&&(!STUDIO_ID_PATTERN.test(id)||id.length>64))||(isAtlasImport&&!["plant","monster","farmer"].includes(type)))return NextResponse.json({error:"Invalid category or character type."},{status:400});

 const hasFile=Boolean(file&&typeof file.arrayBuffer==="function"&&file.size>0);
 const hasProjectile=Boolean(projectileFile&&typeof projectileFile.arrayBuffer==="function"&&projectileFile.size>0);
 const hasStateAnimation=Boolean(stateAnimationFile&&typeof stateAnimationFile.arrayBuffer==="function"&&stateAnimationFile.size>0);
 const removeProjectile=String(form.get("removeProjectile")||"false")==="true";
 const driver="local";let old,registrySha;
 try{const snapshot=await localRegistrySnapshot();old=snapshot.registry;registrySha=snapshot.sha;}catch(error){return NextResponse.json({error:error.message},{status:502});}
 if(isAtlasImport){
  let identity;
  try{
   const additionalIds=await readAtlasIdentityCatalogRecords();
   identity=createStudioCharacterIdentity(type,{
    assets:Array.isArray(old.assets)?old.assets:[],
    deletedAssetIds:Array.isArray(old.deletedAssetIds)?old.deletedAssetIds:[],
    additionalIds
   });
  }catch(error){
   return NextResponse.json({error:error.message||"تعذر إنشاء هوية فريدة للشخصية.",code:error.code||"ATLAS_IDENTITY_ALLOCATION_FAILED"},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});
  }
  try{return await saveAtlasImport(form,old,registrySha,identity.id,type,null);}
  catch(error){
   return NextResponse.json({error:error.message||"Atlas import failed.",code:error.code||"ATLAS_IMPORT_FAILED",...(error.rollbackErrors?.length?{rollbackFailed:true,rollbackErrorCount:error.rollbackErrors.length}:{})},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});
  }
 }
  const tombstoneKeys=new Set((Array.isArray(old.deletedAssetIds)?old.deletedAssetIds:[]).map(entry=>normalizeStudioIdentity(typeof entry==="string"?entry:entry?.id)).filter(Boolean));
  if(tombstoneKeys.has(normalizeStudioIdentity(id)))return NextResponse.json({error:"لا يمكن إعادة استخدام معرّف سبق حذفه. أنشئ الشخصية بهوية جديدة.",code:"STUDIO_ASSET_ID_TOMBSTONED",asset:{id}},{status:409});
 const index=old.assets.findIndex(a=>a.id===id);let existing=index>=0?old.assets[index]:null;
 try{
  const additionalIds=await readAtlasIdentityCatalogRecords();
  assertStudioIdentityAvailable(id,{assets:Array.isArray(old.assets)?old.assets:[],additionalIds},{ignoreId:existing?.id??null});
 }catch(error){return NextResponse.json({error:error.message||"معرّف الأصل مستخدم أو محجوز.",code:error.code||"STUDIO_ASSET_ID_COLLISION"},{status:409});}
 const preservesAtlas=Boolean(existing?.atlasFormat&&Array.isArray(existing.atlasFrames)&&existing.atlasFrames.length);
 if(preservesAtlas&&hasFile)return NextResponse.json({error:"استبدال صورة Atlas يجب أن يتم من مسار إعادة استيراد Atlas حتى لا تنفصل بيانات الإطارات عن الصورة."},{status:409});
 if(existing?.releaseRequest?.number)return NextResponse.json({error:"Assets with an outstanding production release request cannot be edited locally."},{status:409});
 let singleImageProfile=null;
 if(type==="monster"&&(form.has("singleImageProfile")||existing?.singleImageProfile)){
  try{
   const rawSingleImageProfile=String(form.get("singleImageProfile")||"");
   singleImageProfile=createSingleImageMonsterProfile(rawSingleImageProfile?JSON.parse(rawSingleImageProfile):existing?.singleImageProfile||{});
  }catch(error){return NextResponse.json({error:error.message||"Invalid single-image monster profile."},{status:400});}
 }

 if(existing&&existing.type!==type)return NextResponse.json({error:"لا يمكن تغيير فئة الأصل أثناء تعديله. أنشئ أصلاً جديداً للفئة الأخرى حتى لا تنتقل الشخصية بين قوائم النباتات والوحوش."},{status:409});
 if(type==="plant"&&STUDIO_RESERVED_PLANT_IDS.includes(id)&&!existing)return NextResponse.json({error:"هذا المعرّف محجوز لنبتة أساسية في اللعبة. اختر معرّفاً جديداً."},{status:409});
 const projectileAssetId=String(form.get("projectileAssetId")||"").trim();
 const expectedProjectileType=type==="monster"?"monsterProjectile":"plantProjectile";
  const selectedProjectileAsset=projectileAssetId?old.assets.find(asset=>asset.id===projectileAssetId&&(asset.type===expectedProjectileType||asset.type==="projectile")):null;
 if(projectileAssetId&&type!=="plant"&&type!=="monster")return NextResponse.json({error:"يمكن ربط القذائف بالشخصيات فقط."},{status:400});
 if(projectileAssetId&&!selectedProjectileAsset)return NextResponse.json({error:"القذيفة المحددة غير موجودة في مكتبة Studio."},{status:404});
 if(selectedProjectileAsset?.status==="archived")return NextResponse.json({error:"لا يمكن استخدام قذيفة مؤرشفة."},{status:409});
 if(projectileAssetId&&hasProjectile)return NextResponse.json({error:"اختر قذيفة من المكتبة أو ارفع ملفاً جديداً، وليس كليهما."},{status:400});

 if(existing&&(hasFile||hasProjectile||removeProjectile)){
  const dependents=getAssetDependents(old.assets,id);
  if(dependents.length)return NextResponse.json({error:"لا يمكن استبدال ملفات هذا الأصل قبل معالجة الأصول التي تعتمد عليه: "+dependents.map(item=>item.assetName).join("، ")},{status:409});
 }
 if(existing&&!replace)return NextResponse.json({error:"Asset ID already exists. اختر الأصل من المكتبة واستخدم زر التعديل."},{status:409});
 if(!existing&&replace)return NextResponse.json({error:"الأصل المطلوب تعديله غير موجود في المكتبة."},{status:404});
 if(existing&&existing.type!==type)return NextResponse.json({error:"لا يمكن تغيير فئة الأصل أثناء التعديل."},{status:409});
 if(!hasFile&&(!replace||!existing))return NextResponse.json({error:"Choose a file for a new asset."},{status:400});
 if(hasFile&&(file.size>STUDIO_MAX_UPLOAD_BYTES||!config.accepts.includes(file.type)))return NextResponse.json({error:"Choose a supported file up to 8 MB."},{status:415});
 if(hasStateAnimation){
  const preliminary=validateCharacterStateAnimation({stateId,path:"/assets/validation.png",rows:stateRows,columns:stateColumns,frameCount:stateFrameCount,fps:stateFps});
  if(!preliminary.valid)return NextResponse.json({error:preliminary.errors.join(" ")},{status:400});
  if(!replace||!existing||!(type==="plant"||type==="monster"))return NextResponse.json({error:"إطارات الحالات متاحة لتعديل نبتة أو وحش موجود فقط."},{status:400});
  if(stateAnimationFile.size>STUDIO_MAX_UPLOAD_BYTES||!["image/png","image/webp"].includes(stateAnimationFile.type))return NextResponse.json({error:"ارفع صورة PNG أو WebP حتى 8 MB."},{status:415});
  if(!Number.isInteger(stateFrameCount)||stateFrameCount<1||stateFrameCount>24||!Number.isInteger(stateRows)||!Number.isInteger(stateColumns)||stateRows<1||stateColumns<1||stateRows*stateColumns<stateFrameCount||(stateRows-1)*stateColumns>=stateFrameCount)return NextResponse.json({error:"شبكة إطارات الحالة غير صحيحة."},{status:400});
  if(!Number.isFinite(stateFps)||stateFps<1||stateFps>30)return NextResponse.json({error:"سرعة الحالة يجب أن تكون بين 1 و30 FPS."},{status:400});
 }
 if(config.spriteSheet&&!preservesAtlas&&(!Number.isInteger(frameCount)||frameCount<1||frameCount>24||!Number.isInteger(rows)||!Number.isInteger(columns)||rows<1||columns<1||rows*columns<frameCount||(rows-1)*columns>=frameCount))return NextResponse.json({error:"عدد الإطارات يجب أن يكون من 1 إلى 24، ويجب أن تتسع له الشبكة (الصفوف × الأعمدة) دون صف فارغ بالكامل."},{status:400});
 let animationProfile=null;
 if(config.spriteSheet&&(type==="plant"||type==="monster")&&!preservesAtlas){
  try{
   const rawProfile=String(form.get("animationProfile")||"");
   const submittedProfile=rawProfile?JSON.parse(rawProfile):(existing?.animationProfile||null);
   animationProfile=createStudioAnimationProfile(submittedProfile,(Number.isInteger(frameCount)&&frameCount>=1?frameCount:rows*columns));
  }catch(error){return NextResponse.json({error:error.message||"Invalid animation profile."},{status:400});}
 }
 let rigProfile=null;
 if(config.spriteSheet&&(type==="plant"||type==="monster")&&!preservesAtlas&&singleImageProfile?.mode!=="single-image"){
  try{
   const rawRigProfile=String(form.get("rigProfile")||"");
   const submittedRigProfile=rawRigProfile?JSON.parse(rawRigProfile):null;
   rigProfile=submittedRigProfile?createSkeletalRigProfile(submittedRigProfile):null;
   if(rigProfile){
    if(!rigProfile.bones.some(bone=>bone.part))throw new Error("يجب ربط صورة واحدة على الأقل بأحد عظام الهيكل قبل الحفظ.");
    for(const bone of rigProfile.bones){
     if(!bone.part)continue;
     const partAsset=old.assets.find(item=>item.id===bone.part.assetId);
     if(!partAsset||partAsset.id===id||!["item","plant","monster","effect"].includes(partAsset.type)||partAsset.status==="archived"||!safeAssetPath(partAsset.path)){
      throw new Error("جزء الهيكل "+bone.id+" يشير إلى أصل صورة غير موجود أو غير صالح: "+bone.part.assetId);
     }
     const partFrameCount=getRigPartFrameCount(partAsset);
     if(!Number.isInteger(partFrameCount)||bone.part.frame>=partFrameCount){
      throw new Error("رقم إطار جزء الهيكل "+bone.id+" خارج عدد إطارات الأصل "+bone.part.assetId+".");
     }
    }
   }
  }catch(error){return NextResponse.json({error:error.message||"Invalid skeletal rig profile."},{status:400});}
 }
 if(hasProjectile&&removeProjectile)return NextResponse.json({error:"Choose a new projectile or remove the existing projectile, not both."},{status:400});
 if(projectileAssetId&&removeProjectile)return NextResponse.json({error:"لا يمكن ربط قذيفة وإزالة القذيفة الحالية في العملية نفسها."},{status:400});
 if(hasProjectile&&(!(type==="plant"||type==="monster")||!STUDIO_ASSET_TYPES[expectedProjectileType].accepts.includes(projectileFile.type)||projectileFile.size>STUDIO_MAX_UPLOAD_BYTES))return NextResponse.json({error:"Projectile must be a supported PNG/WebP/GIF file up to 8 MB and can only be attached to a plant or monster."},{status:415});
 const projectileBytes=hasProjectile?Buffer.from(await projectileFile.arrayBuffer()):null;
 if(hasProjectile){const signature=validateStudioAssetBytes(projectileFile.type,projectileBytes);if(!signature.valid)return NextResponse.json({error:signature.reason},{status:415});if(singleImageProfile&&hasAnimatedImagePayload(projectileFile.type,projectileBytes))return NextResponse.json({error:"قذيفة نظام الصورة الواحدة يجب أن تكون صورة ثابتة بإطار واحد."},{status:415});}
 let combatProfile=null,nextFxProfile=existing?.fxProfile||{version:1,profile:{}};
 if(type==="plant"||type==="monster"){
  const behavior=String(form.get("behavior")||existing?.combat?.mode||"melee");
  if(!behavior)return NextResponse.json({error:"اختر نظام القتال يدوياً قبل حفظ الشخصية."},{status:400});
  if(hasProjectile&&behavior!=="projectile")return NextResponse.json({error:"اختر نظام إطلاق المقذوفات لاستخدام ملف القذيفة، أو أزل ملف القذيفة."},{status:400});
  if(projectileAssetId&&behavior!=="projectile")return NextResponse.json({error:"اختر نظام إطلاق المقذوفات لاستخدام قذيفة المكتبة."},{status:400});
  if(selectedProjectileAsset&&(!selectedProjectileAsset.path?.startsWith("/assets/")||selectedProjectileAsset.path.includes("..")))return NextResponse.json({error:"مسار القذيفة المحددة غير صالح."},{status:400});
  const projectileFrameCount=Number(form.get("projectileFrameCount")||1);
  const projectileRows=Number(form.get("projectileRows")||1);
  const projectileColumns=Number(form.get("projectileColumns")||1);
  if(hasProjectile&&(!Number.isInteger(projectileFrameCount)||projectileFrameCount<1||projectileFrameCount>24||!Number.isInteger(projectileRows)||!Number.isInteger(projectileColumns)||projectileRows<1||projectileColumns<1||projectileRows*projectileColumns!==projectileFrameCount))return NextResponse.json({error:"عدد إطارات القذيفة يجب أن يكون من 1 إلى 24، ويجب أن يطابق حاصل ضرب صفوفها وأعمدتها."},{status:400});
  const existingProjectileIds=[existing?.combat?.projectile?.id,existing?.fxProfile?.profile?.projectileAttachment?.assetId].filter(Boolean);
  const existingProjectileAsset=existingProjectileIds.map(projectileId=>old.assets.find(item=>item.id===projectileId&&(item.type===expectedProjectileType||item.type==="projectile")&&item.status!=="archived"&&safeAssetPath(item.path))).find(Boolean)||null;
  const preservedExistingProjectile=existingProjectileAsset
    ?{id:existingProjectileAsset.id,filename:existingProjectileAsset.filename||existingProjectileAsset.name||existingProjectileAsset.id,path:existingProjectileAsset.path,managed:true,frameCount:existingProjectileAsset.frameCount??1,rows:existingProjectileAsset.rows??1,columns:existingProjectileAsset.columns??1}
    :(existing?.combat?.projectile?.id&&existing?.combat?.projectile?.path
      ?{...existing.combat.projectile,frameCount:existing.combat.projectile.frameCount??1,rows:existing.combat.projectile.rows??1,columns:existing.combat.projectile.columns??1,managed:false}
      :null);
  const currentProjectile=behavior==="projectile"
    ?(hasProjectile
      ?{id:id+"-projectile",filename:id+"-projectile"+ext(projectileFile.type),path:"/assets/"+createImmutableAssetPath(type==="monster"?"projectiles/monsters":"projectiles/plants",id+"-projectile",ext(projectileFile.type),projectileBytes),managed:false,frameCount:projectileFrameCount,rows:projectileRows,columns:projectileColumns}
      :(selectedProjectileAsset
        ?{id:selectedProjectileAsset.id,filename:selectedProjectileAsset.filename,path:selectedProjectileAsset.path,managed:true,frameCount:selectedProjectileAsset.frameCount??1,rows:selectedProjectileAsset.rows??1,columns:selectedProjectileAsset.columns??1}
        :(removeProjectile?null:preservedExistingProjectile)))
    :null;
  try{combatProfile=readCombatForm(form,currentProjectile,existing);}catch(error){return NextResponse.json({error:error.message},{status:400});}
  if(combatProfile.mode==="projectile"&&!currentProjectile)return NextResponse.json({error:"ارفع ملف القذيفة مع الشخصية أو اختر سلوكاً بديلاً."},{status:400});
  let projectileAttachment=null;
  if(combatProfile.mode==="projectile"&&currentProjectile){
   try{
    const rawAttachment=String(form.get("projectileAttachment")||"");
    const submitted=rawAttachment?JSON.parse(rawAttachment):existing?.fxProfile?.profile?.projectileAttachment||{};
    const anchor=submitted.anchor||{};
    const x=Number(anchor.x??0.22),y=Number(anchor.y??0.52),scale=Number(submitted.scale??1);
    if(!Number.isFinite(x)||x<0||x>1||!Number.isFinite(y)||y<0||y>1||!Number.isFinite(scale)||scale<0.25||scale>2.5)throw new Error("موضع القذيفة أو حجمها خارج النطاق المسموح.");
    projectileAttachment={assetId:currentProjectile.id,anchor:{x,y},scale,flipX:submitted.flipX===true};
   }catch(error){return NextResponse.json({error:error.message||"إعداد تثبيت القذيفة غير صالح."},{status:400});}
  }
  nextFxProfile=(()=>{
   const previous=existing?.fxProfile||{version:1,profile:{}};
   const profile={...(previous.profile||{})};
   if(projectileAttachment)profile.projectileAttachment=projectileAttachment;
   else if(combatProfile.mode!=="projectile")delete profile.projectileAttachment;
   return { ...previous,version:previous.version||1,profile,updatedAt:new Date().toISOString() };
  })();
  if(rigProfile&&combatProfile.mode==="projectile"&&!rigProfile.attachments.some(item=>item.id==="muzzle"))return NextResponse.json({error:"الشخصية ذات الهيكل تحتاج نقطة تثبيت باسم muzzle لإطلاق القذيفة من فوهة السلاح."},{status:400});
 }
 let monsterProfile=null;
 if(type==="monster"){
  try{
   const rawMonsterProfile=String(form.get("monsterProfile")||"");
   monsterProfile=createStudioMonsterProfile(rawMonsterProfile?JSON.parse(rawMonsterProfile):(existing?.monsterProfile||{}));
  }catch(error){return NextResponse.json({error:error.message||"Invalid monster profile."},{status:400});}
 }
 let monsterStatusEffects=null;
 if(type==="monster"){
  try{
   const rawStatusEffects=String(form.get("monsterStatusEffects")||"");
   monsterStatusEffects=createMonsterStatusEffectProfile(rawStatusEffects?JSON.parse(rawStatusEffects):(existing?.monsterStatusEffects||{}));
  }catch(error){return NextResponse.json({error:error.message||"إعدادات حالات التأثير غير صالحة."},{status:400});}
 }
 let monsterBehavior=null;
 if(type==="monster"){
  try{
   const rawBehavior=String(form.get("monsterBehavior")||"");
   const submitted=rawBehavior?JSON.parse(rawBehavior):(existing?.monsterProductionProfile?.behavior||existing?.monsterBehavior||{});
   const knownSounds=new Set([
    ...(soundAssets.assets||[]).map(item=>item.key),
    ...(effectSoundAssets.assets||[]).map(item=>item.key),
    ...old.assets.filter(item=>item.type==="audio"&&item.status!=="archived").map(item=>"studio-monster-sound-"+item.id)
   ]);
   const normalized=normalizeMonsterBehavior(submitted,{effectIds:isKnownEffectId,soundKeys:key=>knownSounds.has(key)});
   if(!normalized.valid)return NextResponse.json({error:"إعدادات أحداث الوحش غير صالحة.",details:normalized.errors},{status:400});
   for(const event of Object.values(normalized.behavior.events)){
    for(const step of event.steps){
     if(step.kind!=="sound")continue;
     for(const sound of step.sounds||[]){
      if(sound.assetId){
       const audio=old.assets.find(item=>item.id===sound.assetId&&item.type==="audio"&&item.status!=="archived");
       if(!audio||audio.path!==sound.path)return NextResponse.json({error:"مرجع الصوت غير موجود أو لا يطابق الملف المحفوظ: "+sound.assetId},{status:409});
       if(sound.key!=="studio-monster-sound-"+audio.id)return NextResponse.json({error:"مفتاح الصوت المرفوع غير مطابق لمعرّف الأصل."},{status:400});
      }
     }
    }
   }
   for(const attack of normalized.behavior.attacks||[]){
    if(attack.kind!=="projectile"||!attack.projectile?.assetId)continue;
    const projectileAsset=old.assets.find(item=>item.id===attack.projectile.assetId&&item.type==="monsterProjectile"&&item.status!=="archived");
    if(!projectileAsset||projectileAsset.path!==attack.projectile.path||attack.projectile.key!=="studio-monster-projectile-"+projectileAsset.id)return NextResponse.json({error:"قذيفة الهجوم غير موجودة في مكتبة القذائف أو تغير مسارها: "+attack.projectile.assetId},{status:409});
   }
   monsterBehavior=normalized.behavior;
  }catch(error){return NextResponse.json({error:error.message||"Invalid monster behavior."},{status:400});}
 }
 const extension=hasFile?ext(file.type):(existing?.filename?path.extname(existing.filename):path.extname(existing?.path||""));
 if(!extension)return NextResponse.json({error:"Unknown file extension."},{status:415});
 const bytes=hasFile?Buffer.from(await file.arrayBuffer()):null;
 if(hasFile){const signature=validateStudioAssetBytes(file.type,bytes);if(!signature.valid)return NextResponse.json({error:signature.reason},{status:415});if(singleImageProfile&&hasAnimatedImagePayload(file.type,bytes))return NextResponse.json({error:"نظام الصورة الواحدة يقبل صوراً ثابتة غير متحركة فقط."},{status:415});}
 const stateAnimationBytes=hasStateAnimation?Buffer.from(await stateAnimationFile.arrayBuffer()):null;
 if(hasStateAnimation){const signature=validateStudioAssetBytes(stateAnimationFile.type,stateAnimationBytes);if(!signature.valid)return NextResponse.json({error:signature.reason},{status:415});}
 const relative=hasFile?createImmutableAssetPath(config.folder,id,extension,bytes):(existing?.path||"").replace(/^\/assets\//,"");
 const stateExtension=hasStateAnimation?ext(stateAnimationFile.type):null;
 const stateRelative=hasStateAnimation?createImmutableAssetPath(config.folder+"/states",id+"-"+stateId,stateExtension,stateAnimationBytes):null;
 const statePath=stateRelative?"/assets/"+stateRelative:null;
 const stateLoop=String(form.get("stateLoop")||"true")==="true";
 let stateAnimations=hasStateAnimation?{...(existing?.stateAnimations||{}),[stateId]:{stateId,path:statePath,rows:stateRows,columns:stateColumns,frameCount:stateFrameCount,fps:stateFps,loop:stateLoop,spriteSheet:true,updatedAt:new Date().toISOString()}}:{...(existing?.stateAnimations||{})};
 if(singleImageProfile?.mode==="single-image"&&String(form.get("singleImageResetStates")||"false")==="true")stateAnimations={};
 let singleImageRemoveStateIds=[];
 try{const raw=String(form.get("singleImageRemoveStateIds")||"[]");singleImageRemoveStateIds=JSON.parse(raw);if(!Array.isArray(singleImageRemoveStateIds)||singleImageRemoveStateIds.length>24||singleImageRemoveStateIds.some(value=>typeof value!=="string"||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)||value.length>48))throw new Error("قائمة حذف صور الحالات غير صالحة.");}
 catch(error){return NextResponse.json({error:error.message||"قائمة حذف صور الحالات غير صالحة."},{status:400});}
 if(singleImageRemoveStateIds.length&&type!=="monster")return NextResponse.json({error:"حذف صور نظام الصورة الواحدة مخصص للوحوش فقط."},{status:400});
 for(const stateId of singleImageRemoveStateIds)delete stateAnimations[stateId];
 if(hasStateAnimation){const validation=validateCharacterStateAnimation({stateId,path:statePath,rows:stateRows,columns:stateColumns,frameCount:stateFrameCount,fps:stateFps,loop:stateLoop});if(!validation.valid)return NextResponse.json({error:validation.errors.join(" ")},{status:400});}
 const singleImageStateUploads=[];
 let singleImageStateIds=[];
 try{const raw=String(form.get("singleImageStateIds")||"[]");singleImageStateIds=JSON.parse(raw);if(!Array.isArray(singleImageStateIds)||singleImageStateIds.length>24||singleImageStateIds.some((value)=>typeof value!=="string"||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)||value.length>48))throw new Error("قائمة صور الحالات غير صالحة.");}
 catch(error){return NextResponse.json({error:error.message||"قائمة صور الحالات غير صالحة."},{status:400});}
 if(singleImageStateIds.length&&type!=="monster")return NextResponse.json({error:"صور نظام الصورة الواحدة مخصصة للوحوش فقط."},{status:400});
 for(const singleStateId of [...new Set(singleImageStateIds)]){
  const upload=form.get("singleImageState_"+singleStateId);
  if(!upload||typeof upload.arrayBuffer!=="function"||!upload.size)continue;
  if(upload.size>STUDIO_MAX_UPLOAD_BYTES||!["image/png","image/jpeg","image/webp"].includes(upload.type))return NextResponse.json({error:"صور الحالات يجب أن تكون PNG أو WebP حتى 8 MB."},{status:415});
  const validation=validateCharacterStateAnimation({stateId:singleStateId,path:"/assets/single-image-validation.png",rows:1,columns:1,frameCount:1,fps:1,loop:false},{allowSingleImage:true});
  if(!validation.valid)return NextResponse.json({error:validation.errors.join(" ")},{status:400});
  const imageBytes=Buffer.from(await upload.arrayBuffer()),signature=validateStudioAssetBytes(upload.type,imageBytes);
  if(!signature.valid)return NextResponse.json({error:signature.reason},{status:415});
  if(hasAnimatedImagePayload(upload.type,imageBytes))return NextResponse.json({error:"صور الحالات يجب أن تكون ثابتة بإطار واحد."},{status:415});
  const imageExtension=ext(upload.type),imageRelative=createImmutableAssetPath(config.folder+"/states",id+"-"+singleStateId,imageExtension,imageBytes);
  const imagePath="/assets/"+imageRelative;
  let customLabels={};try{customLabels=JSON.parse(String(form.get("singleImageStateLabels")||"{}"));}catch{return NextResponse.json({error:"أسماء حالات الصور غير صالحة."},{status:400});}
  const stateLabel=typeof customLabels[singleStateId]==="string"?customLabels[singleStateId].trim().slice(0,48):"";
  stateAnimations[singleStateId]={stateId:singleStateId,...(stateLabel?{label:stateLabel}:{}),path:imagePath,rows:1,columns:1,frameCount:1,fps:1,loop:false,spriteSheet:true,updatedAt:new Date().toISOString()};
  singleImageStateUploads.push({relative:imageRelative,bytes:imageBytes});
 }
 let monsterProductionProfile=null;
 if(type==="monster"){
  const productionConfig={
   path:hasFile?"/assets/"+relative:existing?.path,
   singleImageProfile,cutoutRigProfile:existing?.cutoutRigProfile||null,monsterProfile,combat:combatProfile,monsterBehavior,monsterStatusEffects,
   stateAnimations,fxProfile:nextFxProfile,
   ...(preservesAtlas?{atlasFormat:existing.atlasFormat,atlasFrameConfig:existing.atlasFrameConfig||null,atlasAnimations:existing.atlasAnimations||{},atlasCombat:existing.atlasCombat||null}:{}),
   effects:existing?.effects||[],
   effectAnchors:existing?.effectAnchors||null,
   projectileImpactAnchor:existing?.projectileImpactAnchor||null,
   flipX:form.get("flipX")==="true"
  };
  const priorLifecycle=existing?.monsterProductionProfile?.lifecycle;
  const initialLifecycle=existing?.status==="published"
   ?createMonsterLifecycle({stage:"draft"})
   :createMonsterLifecycle(priorLifecycle||{},{legacyStatus:existing?.status});
  const lifecycle=existing?.status==="published"
   ?initialLifecycle
   :applyConfigChange(initialLifecycle,productionConfig);
  monsterProductionProfile={
   version:3,
   behavior:monsterBehavior,
   lifecycle,
   configHash:computeMonsterConfigHash(productionConfig)
  };
 }
 const now=new Date().toISOString();
 const librarySortOrder=nextStudioAssetSortOrder(type,old.assets);
 const record=createStudioAssetRevision(existing,{...(existing||{}),id,type,name:String(form.get("name")||id).trim().slice(0,80),...(librarySortOrder!=null?{sortOrder:existing?.sortOrder??librarySortOrder}:{}),filename:hasFile?id+extension:existing.filename,path:hasFile?"/assets/"+relative:existing.path,rows:preservesAtlas?existing.rows:rows,columns:preservesAtlas?existing.columns:columns,frameCount:preservesAtlas?existing.frameCount:(config.spriteSheet?frameCount:1),spriteSheet:preservesAtlas?existing.spriteSheet:config.spriteSheet,...(preservesAtlas?{atlasFormat:existing.atlasFormat,atlasFrames:existing.atlasFrames,atlasFrameConfig:existing.atlasFrameConfig,atlasAnimations:existing.atlasAnimations,atlasCombat:existing.atlasCombat,atlasUserEdits:existing.atlasUserEdits,atlasMetadataPath:existing.atlasMetadataPath,atlasAnimationMetadataPath:existing.atlasAnimationMetadataPath,atlasWarnings:existing.atlasWarnings,atlasClips:existing.atlasClips}:{}),status:type==="monster"?legacyStatusForStage(monsterProductionProfile.lifecycle.stage):"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,restoredFromVersion:null,createdAt:existing?.createdAt||now,updatedAt:now,...((type==="plant"||type==="monster")?{combat:combatProfile}:{}),...(type==="monster"?{monsterProfile,monsterBehavior,monsterStatusEffects,monsterProductionProfile}:{}),...((type==="plant"||type==="monster")?{fxProfile:nextFxProfile}:{}),...(singleImageProfile?{singleImageProfile}:{}),flipX:form.has("flipX")?form.get("flipX")==="true":Boolean(existing?.flipX),...(existing?.effects?.length?{effects:existing.effects}:{}),...(singleImageProfile?.mode==="single-image"?{stateAnimations}:(Object.keys(stateAnimations).length?{stateAnimations}:{})),...(singleImageProfile?.mode==="single-image"&&String(form.get("singleImageResetStates")||"false")==="true"?{animationStates:[]}:{}),...(config.spriteSheet&&(type==="plant"||type==="monster")&&!preservesAtlas?{animationProfile,rigProfile}:{})});
 if(hasFile)delete record.assetAvailability;
 const next={...old,version:1,assets:existing?old.assets.map((a,i)=>i===index?record:a):[...old.assets,record]};
 next.assets=sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(next.assets));
 const transactionPaths=[
  ...(hasFile?[path.join(process.cwd(),"public/assets",relative)]:[]),
  ...(hasStateAnimation?[path.join(process.cwd(),"public/assets",stateRelative)]:[]),
  ...singleImageStateUploads.map((entry)=>path.join(process.cwd(),"public/assets",entry.relative)),
  ...(hasProjectile?[path.join(process.cwd(),"public",record.combat.projectile.path.replace(/^\//,""))]:[]),
 ];
 try{
  await withFileRollback(transactionPaths,async()=>{
   if(hasFile){const target=path.join(process.cwd(),"public/assets",relative);await mkdir(path.dirname(target),{recursive:true});await atomicWriteFile(target,bytes);}
   if(hasStateAnimation){const stateTarget=path.join(process.cwd(),"public/assets",stateRelative);await mkdir(path.dirname(stateTarget),{recursive:true});await atomicWriteFile(stateTarget,stateAnimationBytes);}
   for(const entry of singleImageStateUploads){const target=path.join(process.cwd(),"public/assets",entry.relative);await mkdir(path.dirname(target),{recursive:true});await atomicWriteFile(target,entry.bytes);}
   if(hasProjectile){const pTarget=path.join(process.cwd(),"public",record.combat.projectile.path.replace(/^\//,""));await mkdir(path.dirname(pTarget),{recursive:true});await atomicWriteFile(pTarget,projectileBytes);}
   await saveLocalRegistry(next,registrySha);
  });
  return NextResponse.json({success:true,asset:record,storage:driver,operation:existing?"replaced":"created"});
 }catch(error){return NextResponse.json({error:error.message||"Asset save failed.",...(error.rollbackErrors?.length?{rollbackFailed:true,rollbackErrorCount:error.rollbackErrors.length}:{})},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
 });
}
async function manageAtlasAudio(form){
 const id=String(form.get("id")||"").trim(),operation=String(form.get("atlasAudioOperation")||""),expectedRevision=Number(form.get("expectedRevision"));
 if(!STUDIO_ID_PATTERN.test(id)||!["add","replace","remove"].includes(operation)||!Number.isInteger(expectedRevision))return NextResponse.json({error:"طلب إدارة صوت Atlas غير صالح."},{status:400});
 if(!canWriteStudioStorage())return NextResponse.json({error:"إدارة ملفات الصوت متاحة من بيئة Studio المحلية فقط."},{status:403});
 try{
  const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,index=registry.assets.findIndex(item=>item.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الشخصية."},{status:404});
  const asset=registry.assets[index];
  if(asset.type!=="monster"||!asset.atlasFormat||asset.status==="archived")return NextResponse.json({error:"إدارة أصوات Atlas متاحة للوحوش المستوردة فقط."},{status:409});
  if(expectedRevision!==Number(asset.revision||1))return NextResponse.json({error:"تغير الوحش منذ فتح المحرر. أعد تحميل الإصدار الأخير.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  const now=new Date().toISOString(),audioAssets={...(asset.atlasAudioAssets||{})},cues=[...(asset.atlasAudioCues||[])];
  const targetId=String(form.get("assetId")||"");
  const ownedIds=new Set(Object.values(audioAssets).flatMap(value=>Array.isArray(value)?value:[value]).filter(Boolean));
  const existing=targetId?registry.assets.find(item=>item.id===targetId&&item.type==="audio"&&item.ownerAssetId===id&&ownedIds.has(targetId)&&item.status!=="archived"):null;
  if(operation!=="add"&&!existing)return NextResponse.json({error:"ملف الصوت المحدد غير مملوك لهذا الوحش أو لم يعد نشطاً."},{status:404});
  let audioRecord=null,bytes=null,relative=null,fileToDelete=null;
  if(operation==="add"||operation==="replace"){
   const file=form.get("file"),state=String(form.get("state")||"");
   if(operation==="add"&&ownedIds.size>=16)return NextResponse.json({error:"الحد الأقصى 16 ملف صوت للوحش."},{status:400});
   const allowedStates=new Set(getAtlasAudioStates(asset.type));
   if(!file||typeof file.arrayBuffer!=="function"||!file.size||file.size>STUDIO_MAX_UPLOAD_BYTES||!allowedStates.has(state))return NextResponse.json({error:"اختر ملف صوت صالحاً وحالة مدعومة."},{status:400});
   const extByMime={"audio/mpeg":".mp3","audio/wav":".wav","audio/ogg":".ogg","audio/mp4":".m4a"};
   const mimeAliases={"audio/x-wav":"audio/wav","audio/mp3":"audio/mpeg","audio/x-m4a":"audio/mp4"};
   const rawMime=String(file.type||""),mime=mimeAliases[rawMime]||rawMime;
   const extFromName="."+String(file.name||"").split(".").pop().toLowerCase();
   const mimeByExt={".mp3":"audio/mpeg",".wav":"audio/wav",".ogg":"audio/ogg",".m4a":"audio/mp4"};
   const resolvedMime=extByMime[mime]?mime:(mimeByExt[extFromName]||"");
   if(!resolvedMime||extByMime[resolvedMime]!==extFromName)return NextResponse.json({error:"الصيغ المدعومة للصوت هي MP3 وWAV وOGG وM4A."},{status:415});
   bytes=Buffer.from(await file.arrayBuffer());const signature=validateStudioAssetBytes(resolvedMime,bytes);
   if(!signature.valid)return NextResponse.json({error:signature.reason},{status:415});
   const hash=createHash("sha256").update(bytes).digest("hex").slice(0,16);
   const audioId="atlas-"+createHash("sha256").update(id).digest("hex").slice(0,12)+"-"+state+"-"+hash;
   if(registry.assets.some(item=>item.id===audioId&&item.ownerAssetId!==id))return NextResponse.json({error:"ملف الصوت مطابق لملف مرتبط بشخصية أخرى؛ لم يتم نقله أو استبداله."},{status:409});
   relative=createImmutableAssetPath("audio",audioId,extByMime[resolvedMime],bytes);
   const previousCue=operation==="replace"?(cues.find(item=>item.assetId===existing.id)||existing.atlasAudioCue||{}):{};
   const cue=operation==="replace"&&existing.ownerAudioState===state?{...previousCue,state}:{state,frameIndex:0,atMs:0,loop:state==="walk",volume:1,rate:1,weight:1,probability:1};
   audioRecord=createStudioAssetRevision(registry.assets.find(item=>item.id===audioId)||null,{
    ...(registry.assets.find(item=>item.id===audioId)||{}),id:audioId,type:"audio",name:(asset.name||id)+" - "+state,
    filename:String(file.name||audioId).slice(0,120),path:"/assets/"+relative,category:"character-movement",
    ownerAssetId:id,ownerAudioState:state,atlasAudioCue:cue,status:"draft",createdAt:now,updatedAt:now,
    releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null
   });
   if(operation==="replace"){
    const previousState=existing.ownerAudioState;
    audioAssets[previousState]=(Array.isArray(audioAssets[previousState])?[...audioAssets[previousState]]:[audioAssets[previousState]].filter(Boolean)).filter(value=>value!==existing.id);
    if(!audioAssets[previousState].length)delete audioAssets[previousState];
    const otherReferences=registry.assets.some(item=>item.id!==id&&JSON.stringify(item.monsterProductionProfile?.behavior||item.monsterBehavior||{}).includes(existing.id));
    if(existing.id!==audioId&&!otherReferences){
     registry.assets[registry.assets.findIndex(item=>item.id===existing.id)]=createStudioAssetRevision(existing,{...existing,status:"archived",archivedAt:now,updatedAt:now});
     if(!safeAssetPath(existing.path)||!existing.path.startsWith("/assets/"))return NextResponse.json({error:"مسار ملف الصوت السابق غير آمن."},{status:409});
     fileToDelete=path.resolve(process.cwd(),"public",existing.path.slice("/assets/".length));
     if(!fileToDelete.startsWith(path.resolve(process.cwd(),"public/assets")+path.sep))return NextResponse.json({error:"مسار ملف الصوت السابق غير آمن."},{status:409});
    }
   }
   const stateIds=Array.isArray(audioAssets[state])?[...audioAssets[state]]:[audioAssets[state]].filter(Boolean);
   if(!stateIds.includes(audioId))stateIds.push(audioId);audioAssets[state]=stateIds;
   const priorCueIds=new Set([existing?.id,audioId].filter(Boolean));
   for(let cueIndex=cues.length-1;cueIndex>=0;cueIndex-=1)if(priorCueIds.has(cues[cueIndex]?.assetId))cues.splice(cueIndex,1);
   cues.push({...cue,assetId:audioId});
  }else{
   const state=existing.ownerAudioState;
   audioAssets[state]=(Array.isArray(audioAssets[state])?[...audioAssets[state]]:[audioAssets[state]].filter(Boolean)).filter(value=>value!==existing.id);
   if(!audioAssets[state].length)delete audioAssets[state];
   const cueIndex=cues.findIndex(item=>item.assetId===existing.id);if(cueIndex>=0)cues.splice(cueIndex,1);
   const referencedElsewhere=registry.assets.some(item=>item.id!==id&&JSON.stringify(item.monsterProductionProfile?.behavior||item.monsterBehavior||{}).includes(existing.id));
   if(!referencedElsewhere){
    if(!safeAssetPath(existing.path)||!existing.path.startsWith("/assets/"))return NextResponse.json({error:"مسار ملف الصوت غير آمن."},{status:409});
    fileToDelete=path.resolve(process.cwd(),"public",existing.path.slice("/assets/".length));
    if(!fileToDelete.startsWith(path.resolve(process.cwd(),"public/assets")+path.sep))return NextResponse.json({error:"مسار ملف الصوت غير آمن."},{status:409});
    registry.assets[registry.assets.findIndex(item=>item.id===existing.id)]=createStudioAssetRevision(existing,{...existing,status:"archived",archivedAt:now,updatedAt:now});
   }
  }
  let behavior=asset.monsterProductionProfile?.behavior||asset.monsterBehavior||{};
  if(operation==="remove"||operation==="replace"||audioRecord){
   const detachedIds=new Set([existing?.id,audioRecord?.id].filter(Boolean));
   const events={...(behavior.events||{})};
   for(const [eventId,event] of Object.entries(events)){
    events[eventId]={...event,steps:(Array.isArray(event.steps)?event.steps:[]).map(step=>({...step,sounds:(Array.isArray(step.sounds)?step.sounds:[]).filter(sound=>!detachedIds.has(sound.assetId))})).filter(step=>step.kind!=="sound"||(step.sounds||[]).length)};
   }
   behavior={...behavior,events};
  }
  if(audioRecord&&asset.type==="monster"){
   const events={...(behavior.events||{})},event=events[audioRecord.ownerAudioState]||{enabled:true,steps:[]};
   const cue=cues.find(item=>item.assetId===audioRecord.id)||{};
   const atMs=Number(cue.atMs)||0;
   const steps=[...(event.steps||[])];
   const step={id:"atlas-audio-"+audioRecord.ownerAudioState+"-"+createHash("sha256").update(audioRecord.id).digest("hex").slice(0,8),kind:"sound",atMs,sounds:[{key:"studio-monster-sound-"+audioRecord.id,path:audioRecord.path,assetId:audioRecord.id,weight:cue.weight??1,volume:cue.volume??1,rate:cue.rate??1,probability:cue.probability??1}],loop:cue.loop===true,cooldownMs:cue.cooldownMs??0,priority:cue.priority??5,group:cue.group||("atlas-"+audioRecord.id),durationMs:cue.durationMs??null};
   steps.push(step);events[audioRecord.ownerAudioState]={...event,enabled:event.enabled!==false,steps};behavior={...behavior,events};
  }
  const knownSoundKeys=new Set([...(soundAssets.assets||[]).map(item=>item.key),...(effectSoundAssets.assets||[]).map(item=>item.key),...registry.assets.filter(item=>item.type==="audio"&&item.status!=="archived").map(item=>"studio-monster-sound-"+item.id),...(audioRecord?["studio-monster-sound-"+audioRecord.id]:[])]);
  const normalized=normalizeMonsterBehavior(behavior,{soundKeys:key=>knownSoundKeys.has(key)});
  if(!normalized.valid)return NextResponse.json({error:"تعذر تحديث أصوات الوحش.",details:normalized.errors},{status:400});
  const updated=createStudioAssetRevision(asset,{...asset,atlasAudioAssets:audioAssets,atlasAudioCues:cues,monsterBehavior:normalized.behavior,monsterProductionProfile:{...(asset.monsterProductionProfile||{}),version:3,behavior:normalized.behavior,lifecycle:createMonsterLifecycle({stage:"draft"}),configHash:null},updatedAt:now,status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null});
  registry.assets[index]=updated;
  if(audioRecord){const oldIndex=registry.assets.findIndex(item=>item.id===audioRecord.id);if(oldIndex>=0)registry.assets[oldIndex]=audioRecord;else registry.assets.push(audioRecord);}
  const save=async()=>{await saveLocalRegistry(registry,snapshot.sha);};
  if(relative||fileToDelete){
   const target=relative?path.resolve(process.cwd(),"public/assets",relative):null;
   const mutationPaths=[target,fileToDelete].filter(Boolean);
   await withFileRollback(mutationPaths,async()=>{
    if(target){await mkdir(path.dirname(target),{recursive:true});await atomicWriteFile(target,bytes);}
    if(fileToDelete&&fileToDelete!==target){try{await unlink(fileToDelete);}catch(error){if(error.code!=="ENOENT")throw error;}}
    await save();
   });
  }else await save();
  return NextResponse.json({success:true,operation:"manage-atlas-audio",asset:updated,message:operation==="remove"?"تم حذف ملف الصوت المملوك وفصله عن الوحش.":"تم حفظ ملف الصوت وربطه بالوحش."});
 }catch(error){return NextResponse.json({error:error.message||"تعذرت إدارة ملف صوت Atlas.",code:error.code||undefined},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}

async function setAtlasAudioCues(id,audioCues,expectedRevision){
 if(!STUDIO_ID_PATTERN.test(id)||!Array.isArray(audioCues)||audioCues.length>16)return NextResponse.json({error:"بيانات أصوات Atlas غير صالحة."},{status:400});
 try{
  const snapshot=await studioRegistryWriteSnapshot(),registry=snapshot.registry,index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الشخصية في مكتبة Studio."},{status:404});
  const asset=registry.assets[index];
  if(!asset.atlasFormat||!Array.isArray(asset.atlasFrames)||!asset.atlasFrames.length)return NextResponse.json({error:"الأصل المحدد لا يحتوي بيانات Atlas قابلة للتحرير."},{status:400});
  if(!Number.isInteger(Number(expectedRevision))||Number(expectedRevision)!==Number(asset.revision||1))return NextResponse.json({error:"تغير الأصل بعد فتحه. أعد تحميل آخر إصدار قبل حفظ أصوات Atlas.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  if(asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل أصوات Atlas لأصل مؤرشف."},{status:409});
  const allowedStates=new Set(getAtlasAudioStates(asset.type));
  const ownedAudioIds=new Set(Object.values(asset.atlasAudioAssets||{}).flatMap(value=>Array.isArray(value)?value:[value]).filter(Boolean));
  const updates=new Map();
  for(const entry of audioCues){
   const audioId=String(entry?.assetId||"");
   const audio=registry.assets.find(item=>item.id===audioId&&item.type==="audio"&&item.ownerAssetId===id&&item.status!=="archived");
   if(!ownedAudioIds.has(audioId)||!audio)return NextResponse.json({error:"ملف الصوت المحدد غير مرتبط بهذه الشخصية."},{status:400});
   const state=String(entry?.state||audio.ownerAudioState||"");
   if(!allowedStates.has(state))return NextResponse.json({error:"حالة الصوت غير مدعومة لهذه الشخصية."},{status:400});
   const clip=asset.atlasAnimations?.[state],frameIndex=entry?.frameIndex==null?null:Number(entry.frameIndex),atMs=Number(entry?.atMs??0);
   if(frameIndex!==null&&(!Number.isInteger(frameIndex)||frameIndex<0||(clip?.frames?.length&&frameIndex>=clip.frames.length)))return NextResponse.json({error:"إطار توقيت الصوت خارج الحركة المحددة."},{status:400});
   if(!Number.isFinite(atMs)||atMs<0||atMs>10000)return NextResponse.json({error:"توقيت الصوت يجب أن يكون بين 0 و10000 ms."},{status:400});
   if(typeof entry.loop!=="boolean")return NextResponse.json({error:"قيمة تكرار الصوت غير صالحة."},{status:400});
   const numericRanges={volume:[0,1],rate:[0.5,2],weight:[0.01,100],probability:[0,1],priority:[0,10],cooldownMs:[0,10000],durationMs:[20,10000]};
   for(const [field,[min,max]] of Object.entries(numericRanges)){
    if(entry[field]!=null&&(!Number.isFinite(Number(entry[field]))||Number(entry[field])<min||Number(entry[field])>max||(field==="priority"&&!Number.isInteger(Number(entry[field])))))return NextResponse.json({error:"قيمة "+field+" في إعدادات الصوت خارج النطاق المسموح."},{status:400});
   }
   if(entry.group!=null&&(typeof entry.group!=="string"||!/^[a-z0-9][a-z0-9._:-]{0,63}$/.test(entry.group)))return NextResponse.json({error:"مجموعة الصوت غير صالحة."},{status:400});
   updates.set(audioId,{...entry,assetId:audioId,state,frameIndex,atMs});
  }
  const prior=Array.isArray(asset.atlasAudioCues)?asset.atlasAudioCues:[];
  const nextCues=prior.map(cue=>updates.has(cue?.assetId)?{...cue,...updates.get(cue.assetId)}:cue);
  for(const [audioId,cue] of updates){
   if(!nextCues.some(entry=>entry?.assetId===audioId))nextCues.push({...registry.assets.find(item=>item.id===audioId)?.atlasAudioCue,...cue});
  }
  if(isDeepStrictEqual(prior,nextCues))return NextResponse.json({success:true,operation:"set-atlas-audio-cues",asset,message:"لم تتغير إعدادات الصوت."});
  const now=new Date().toISOString();
  const nextAudioAssets={...(asset.atlasAudioAssets||{})};
  for(const [audioId,cue] of updates){
   const audioIndex=registry.assets.findIndex(item=>item.id===audioId);
   if(audioIndex<0)continue;
   const audio=registry.assets[audioIndex],previousState=audio.ownerAudioState;
   if(previousState!==cue.state){
    const previousIds=Array.isArray(nextAudioAssets[previousState])?[...nextAudioAssets[previousState]]:[nextAudioAssets[previousState]].filter(Boolean);
    nextAudioAssets[previousState]=previousIds.filter(value=>value!==audioId);
    if(!nextAudioAssets[previousState].length)delete nextAudioAssets[previousState];
    const nextIds=Array.isArray(nextAudioAssets[cue.state])?[...nextAudioAssets[cue.state]]:[nextAudioAssets[cue.state]].filter(Boolean);
    if(!nextIds.includes(audioId))nextIds.push(audioId);
    nextAudioAssets[cue.state]=nextIds;
    registry.assets[audioIndex]=createStudioAssetRevision(audio,{...audio,ownerAudioState:cue.state,updatedAt:now});
   }
  }
  let nextMonsterBehavior=null,nextMonsterProductionProfile=null;
  if(asset.type==="monster"){
   let behavior=asset.monsterProductionProfile?.behavior||asset.monsterBehavior||{};
   const events={...(behavior.events||{})};
   for(const [audioId,cue] of updates){
    const audio=registry.assets.find(item=>item.id===audioId&&item.type==="audio"&&item.ownerAssetId===id);
    for(const [eventId,event] of Object.entries(events)){
     events[eventId]={...event,steps:(event.steps||[]).map(step=>({...step,sounds:(step.sounds||[]).filter(sound=>sound.assetId!==audioId)})).filter(step=>step.kind!=="sound"||(step.sounds||[]).length)};
    }
    if(!audio)continue;
    const event=events[cue.state]||{enabled:true,steps:[]};
    const sound={key:"studio-monster-sound-"+audioId,path:audio.path,assetId:audioId,weight:cue.weight??1,volume:cue.volume??1,rate:cue.rate??1,probability:cue.probability??1};
    const group=cue.group||("atlas-"+createHash("sha256").update(id+":"+cue.state+":"+audioId).digest("hex").slice(0,12));
    events[cue.state]={...event,enabled:event.enabled!==false,steps:[...(event.steps||[]),{id:"atlas-audio-"+cue.state+"-"+createHash("sha256").update(audioId).digest("hex").slice(0,8),kind:"sound",atMs:cue.atMs,sounds:[sound],loop:cue.loop===true,cooldownMs:cue.cooldownMs??0,priority:cue.priority??5,group,durationMs:cue.durationMs??null}]};
   }
   const behaviorWithAudio={...behavior,events};
   const knownSoundKeys=new Set([...(soundAssets.assets||[]).map(item=>item.key),...(effectSoundAssets.assets||[]).map(item=>item.key),...registry.assets.filter(item=>item.type==="audio"&&item.status!=="archived").map(item=>"studio-monster-sound-"+item.id)]);
   const normalized=normalizeMonsterBehavior(behaviorWithAudio,{soundKeys:key=>knownSoundKeys.has(key)});
   if(!normalized.valid)return NextResponse.json({error:"تعذر مزامنة أصوات الحركات مع إعدادات الوحش.",details:normalized.errors},{status:400});
   nextMonsterBehavior=normalized.behavior;
   nextMonsterProductionProfile={...(asset.monsterProductionProfile||{}),version:3,behavior:normalized.behavior,lifecycle:createMonsterLifecycle({stage:"draft"}),configHash:null};
  }
  let updated=createStudioAssetRevision(asset,{...asset,...(nextMonsterBehavior?{monsterBehavior:nextMonsterBehavior,monsterProductionProfile:nextMonsterProductionProfile}:{}),atlasAudioAssets:nextAudioAssets,atlasAudioCues:nextCues,status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,updatedAt:now});
  if(asset.type==="monster")updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  await snapshot.save(registry);
  return NextResponse.json({success:true,operation:"set-atlas-audio-cues",asset:updated,storage:snapshot.storage,message:"تم حفظ إعدادات صوت Atlas في إصدار جديد."});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ إعدادات صوت Atlas.",code:error.code||undefined},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}
async function setAtlasStudioData(id,body){
 if(!STUDIO_ID_PATTERN.test(id))return NextResponse.json({error:"معرّف الأصل غير صالح."},{status:400});
 if(!Object.hasOwn(body,"atlasAnimations")||!Object.hasOwn(body,"atlasCombat"))return NextResponse.json({error:"يجب إرسال atlasAnimations وatlasCombat معاً؛ استخدم null لمسح إعدادات القتال."},{status:400});
 try{
  const snapshot=await studioRegistryWriteSnapshot(),registry=snapshot.registry,index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الأصل في مكتبة Studio."},{status:404});
  const asset=registry.assets[index];
  if(!asset.atlasFormat||!Array.isArray(asset.atlasFrames)||!asset.atlasFrames.length)return NextResponse.json({error:"الأصل المحدد لا يحتوي بيانات Atlas قابلة للتحرير."},{status:400});
  if(!Number.isInteger(Number(body.expectedRevision))||Number(body.expectedRevision)!==Number(asset.revision||1)){
   return NextResponse.json({error:"تغير الأصل بعد فتحه. أعد تحميل آخر إصدار قبل حفظ إعدادات Atlas.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  }
  if(asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل Atlas مؤرشف. استعد الأصل أولاً."},{status:409});
  let validated;
  try{
   const submittedCombat=body.atlasCombat==null?body.atlasCombat:{
    ...body.atlasCombat,
    walkSpeed:body.atlasCombat.walkSpeed??asset.atlasCombat?.walkSpeed??72
   };
   validated=validateAtlasStudioData({
    atlasFrames:asset.atlasFrames,
    atlasAnimations:body.atlasAnimations,
    atlasCombat:submittedCombat,
    atlasFrameConfig:asset.atlasFrameConfig||{},
    sourceName:asset.atlasMetadataPath||asset.filename||id
   });
  }catch(error){return NextResponse.json({error:error.message||"بيانات Atlas غير صالحة.",code:error.code||"INVALID_ATLAS_DATA"},{status:400});}

  let behaviorFields={};
  if(Object.hasOwn(body,"monsterBehavior")){
   if(asset.type!=="monster")return NextResponse.json({error:"Monster event behavior can only be saved with a monster Atlas."},{status:400});
   const knownSoundKeys=new Set([
    ...(soundAssets.assets||[]).map(item=>item.key),
    ...(effectSoundAssets.assets||[]).map(item=>item.key),
    ...registry.assets.filter(item=>item.type==="audio"&&item.status!=="archived").map(item=>"studio-monster-sound-"+item.id)
   ]);
   try{
    behaviorFields=updateStudioAuthoringProfile(asset,"monsterBehavior",body.monsterBehavior,registry.assets,knownSoundKeys);
   }catch(error){return NextResponse.json({error:error.message||"إعدادات أحداث الوحش غير صالحة.",code:error.code||"INVALID_MONSTER_BEHAVIOR"},{status:400});}
  }

  const now=new Date().toISOString();
  const atlasUserEdits={...(asset.atlasUserEdits||{})};
  if(!isDeepStrictEqual(asset.atlasAnimations??null,validated.atlasAnimations)){
   atlasUserEdits.atlasAnimations={userEdited:true,updatedAt:now};
  }
  if(!isDeepStrictEqual(asset.atlasCombat??null,validated.atlasCombat)){
   atlasUserEdits.atlasCombat={userEdited:true,updatedAt:now};
  }
  const previousBehavior=asset.monsterProductionProfile?.behavior||asset.monsterBehavior||null;
  const nextBehavior=behaviorFields.monsterBehavior??null;
  const changed=!isDeepStrictEqual(asset.atlasAnimations??null,validated.atlasAnimations)||
    !isDeepStrictEqual(asset.atlasCombat??null,validated.atlasCombat)||
    (Object.hasOwn(body,"monsterBehavior")&&!isDeepStrictEqual(previousBehavior,nextBehavior));
  if(!changed)return NextResponse.json({success:true,operation:"set-atlas-data",asset,message:"لم تتغير بيانات Atlas."});

  const record={
   ...asset,
   ...behaviorFields,
   atlasAnimations:validated.atlasAnimations,
   ...(validated.atlasCombat?{atlasCombat:validated.atlasCombat}:{}),
   atlasUserEdits:Object.keys(atlasUserEdits).length?atlasUserEdits:undefined,
   status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,
   updatedAt:now
  };
  if(!validated.atlasCombat)delete record.atlasCombat;
  let updated=createStudioAssetRevision(asset,record);
  if(asset.type==="monster")updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  await snapshot.save(registry);
  return NextResponse.json({success:true,operation:"set-atlas-data",asset:updated,storage:snapshot.storage,message:"تم حفظ إعدادات Atlas يدوياً في إصدار جديد من المسودة."});
 }catch(error){
  return NextResponse.json({error:error.message||"تعذر حفظ إعدادات Atlas.",code:error.code||undefined},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});
 }
}

export async function PATCH(req){
 if(!authorized(req))return NextResponse.json({error:"Unauthorized."},{status:401});
 if(getStudioStorageDriver()==="github")return NextResponse.json({error:"لا يمكن تنفيذ تغييرات مباشرة على نسخة اللاعبين من محرر الأصول. احفظها كمسودة في مساحة Studio ثم استخدم مركز الإصدار.",code:"RELEASE_CENTER_ONLY"},{status:403});
 let body;try{body=await req.json();}catch{return NextResponse.json({error:"Invalid Studio action."},{status:400});}
 const id=String(body.id||"").trim(),operation=String(body.operation||"");
 if(operation==="import-manifest"){
  if(!canWriteStudioStorage())return NextResponse.json({error:"استيراد الأصول متاح من بيئة التطوير المحلية فقط."},{status:403});
  return withLocalRegistryLock(async()=>{
  try{
   const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,registrySha=snapshot.sha;
   const manifest=JSON.parse(await readFile(path.join(process.cwd(),"public/assets/asset-manifest.json"),"utf8"));
   let catalog={plants:[],monsters:[]};
   try{catalog=JSON.parse(await readFile(path.join(process.cwd(),PUBLISHED_CATALOG_PATH.replace(/^web\//,"")),"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}
   const monsterCatalog={...catalog,monsters:[]};
   try{monsterCatalog.monsters=JSON.parse(await readFile(path.join(process.cwd(),"public/assets/studio-monster-catalog.json"),"utf8")).monsters||[];}catch(error){if(error.code!=="ENOENT")throw error;}
   const plants=importManifestPlants(registry,manifest,{...catalog,...monsterCatalog});
   const monsters=importManifestMonsters(plants.registry,manifest,{...catalog,...monsterCatalog});
   const farmers=importManifestFarmers(monsters.registry,manifest);
   const result={registry:{...farmers.registry,assets:sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(farmers.registry.assets||[]))},imported:plants.imported+monsters.imported+farmers.imported,importedByType:{plants:plants.imported,monsters:monsters.imported,farmers:farmers.imported},skippedDeleted:[...new Set([...plants.skippedDeleted,...monsters.skippedDeleted,...farmers.skippedDeleted])]};
   if(result.imported)await saveLocalRegistry(result.registry,registrySha);
   return NextResponse.json({success:true,operation,imported:result.imported,skippedDeleted:result.skippedDeleted,storage:"local"});
  }catch(error){return NextResponse.json({error:error.message||"تعذر استيراد الأصول."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
  });
 }
 if(operation==="set-monster-workspace-settings")return withLocalRegistryLock(()=>setMonsterWorkspaceSettings(id,body.settings,body.expectedRevision));
 if(operation==="set-character-scale")return withLocalRegistryLock(()=>setAssetCharacterScale(id,body.scale));
 if(operation==="set-character-combat-settings")return withLocalRegistryLock(()=>setAssetCombatSettings(id,body.settings,body.expectedRevision));
 if(operation==="set-effects")return withLocalRegistryLock(()=>setAssetEffects(id,body.effects));
 if(operation==="set-asset-name")return withStudioRegistryWriteLock(()=>setAssetName(id,body.name,body.expectedRevision));
 if(operation==="set-facing-direction")return withStudioRegistryWriteLock(()=>setAssetFacingDirection(id,body.flipX,body.expectedRevision));
 if(operation==="set-fx-profile")return withLocalRegistryLock(()=>setAssetFxProfile(id,body.profile,null,body.expectedRevision));
 if(operation==="set-projectile-loadout")return withLocalRegistryLock(()=>setAssetFxProfile(id,body.profile,body.effects,body.expectedRevision,body.combat));
 if(operation==="set-effect-anchors")return withLocalRegistryLock(()=>setAssetEffectAnchors(id,body.effectAnchors));
 if(operation==="set-projectile-impact-anchor")return withLocalRegistryLock(()=>setAssetProjectileImpactAnchor(id,body.projectileImpactAnchor));
 if(operation==="set-authoring-profile")return withLocalRegistryLock(()=>setAssetAuthoringProfile(id,body.profileType,body.profile,body.expectedRevision));
 if(operation==="set-atlas-audio-cues")return withStudioRegistryWriteLock(()=>setAtlasAudioCues(id,body.audioCues,body.expectedRevision));
 if(operation==="set-atlas-data")return withStudioRegistryWriteLock(()=>setAtlasStudioData(id,body));
 if(operation==="approve-cutout-animation"){
  if(!canWriteStudioStorage())return NextResponse.json({error:"اعتماد حركات Cutout متاح من بيئة التطوير المحلية فقط."},{status:403});
  const animationId=String(body.animationId||"");
  if(!STUDIO_ID_PATTERN.test(id)||!/^[a-z][a-z0-9-]{0,31}$/.test(animationId)||body.previewConfirmed!==true||!Number.isInteger(Number(body.expectedRevision))){
   return NextResponse.json({error:"طلب اعتماد حركة Cutout غير صالح."},{status:400});
  }
  return withLocalRegistryLock(async()=>{
   try{
    const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,index=registry.assets.findIndex((asset)=>asset.id===id);
    if(index<0)return NextResponse.json({error:"Asset not found."},{status:404});
    const asset=registry.assets[index];
    if(asset.type!=="monster"||!asset.cutoutRigProfile)return NextResponse.json({error:"This asset has no Cutout Rig profile."},{status:409});
    if(asset.status==="archived")return NextResponse.json({error:"Archived assets must be restored before reviewing animations.",code:"STUDIO_ASSET_ARCHIVED"},{status:409});
    const currentRevision=Number.isInteger(asset.revision)&&asset.revision>0?asset.revision:1;
    if(Number(body.expectedRevision)!==currentRevision)return NextResponse.json({error:"تغيّرت بيانات الوحش منذ فتح المراجعة. حدّث الاستديو وأعد معاينة الحركة.",code:"STUDIO_ASSET_REVISION_CONFLICT",currentRevision},{status:409});
    const sessionNonce=String(req.cookies.get(COOKIE)?.value||"").split(".")[0];
    if(!/^[a-f0-9]{64}$/.test(sessionNonce))return NextResponse.json({error:"Studio session is invalid."},{status:401});
    const reviewerSessionId=createHash("sha256").update(sessionNonce).digest("hex").slice(0,16);
    const reviewedAt=new Date().toISOString();
    const approval=approveCutoutAnimationProfile(asset.cutoutRigProfile,animationId,{
     reviewedAt,reviewerSessionId,auditId:randomUUID()
    });
    if(approval.alreadyReviewed)return NextResponse.json({success:true,alreadyReviewed:true,asset,storage:"local"});
    const revision=createStudioAssetRevision(asset,{
     ...asset,
     cutoutRigProfile:approval.profile,
     updatedAt:reviewedAt
    });
    const updated=invalidateMonsterLifecycleAfterFxChange(asset,revision);
    registry.assets[index]=updated;
    await saveLocalRegistry(registry,snapshot.sha);
    return NextResponse.json({success:true,alreadyReviewed:false,asset:updated,auditEntry:approval.auditEntry,storage:"local"});
   }catch(error){
    const status=error.code==="CUTOUT_ANIMATION_NOT_AVAILABLE"||error.code==="CUTOUT_ANIMATION_NOT_PENDING"||error.code==="CUTOUT_ANIMATION_DEFINITION_MISSING"||error.code==="STUDIO_WRITE_CONFLICT"?409:422;
    return NextResponse.json({error:error.message||"تعذر اعتماد حركة Cutout.",code:error.code||"CUTOUT_ANIMATION_REVIEW_FAILED"},{status});
   }
  });
 }
 if(!STUDIO_ID_PATTERN.test(id)||!["prepare-test","begin-test-session","record-test-scenario","record-test","approve-readiness","request-publish","archive","restore","restore-version","clone","delete","plan-delete","confirm-delete"].includes(operation))return NextResponse.json({error:"Invalid asset or operation."},{status:400});
 const driver=getStudioStorageDriver();
 if(driver==="github"&&(operation==="plan-delete"||operation==="confirm-delete"))return NextResponse.json({error:"Production deletion uses its separate reviewed release request."},{status:409});
 if(driver!=="github"){
  return withLocalRegistryLock(async()=>{
  try{
   const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,registrySha=snapshot.sha,index=registry.assets.findIndex(asset=>asset.id===id);
   if(index<0){const deleted=(registry.deletedAssetIds||[]).some(entry=>typeof entry==="string"?entry===id:entry?.id===id);if(operation==="delete"&&deleted)return NextResponse.json({success:true,operation,deletedId:id,alreadyDeleted:true,storage:"local"});return NextResponse.json({error:"Asset not found."},{status:404});}
   const asset=registry.assets[index];
   if(asset.builtin===true&&["delete","plan-delete","confirm-delete","archive"].includes(operation))return NextResponse.json({error:"هذا أصل أساسي مدمج في اللعبة ولا يمكن حذفه أو أرشفته من مكتبة الأصول.",code:"BUILTIN_ASSET_PROTECTED"},{status:409});
   if(operation==="plan-delete"||operation==="confirm-delete"){
    const plan=await planDeletion(id,{projectRoot:process.cwd(),mode:"local-draft",keepHistoricalVersions:false});
    if(!plan.entity)return NextResponse.json({error:"Asset not found in the dependency snapshot."},{status:404});
    if(operation==="plan-delete"){
     const planToken=plan.canDelete?createDeletionPlanToken(plan,process.env.STUDIO_SESSION_SECRET||""):null;
     return NextResponse.json({success:true,operation,canDelete:plan.canDelete,planToken,plan:{
      entityId:plan.entityId,entityName:plan.entity.name||plan.entity.id,mode:plan.mode,
      entityIdsInDeletionClosure:plan.entityIdsInDeletionClosure,
      filesToDelete:plan.filesToDelete,sharedFilesToKeep:plan.sharedFilesToKeep,
      retainedHistoricalFiles:plan.retainedHistoricalFiles,
      affectedStages:plan.affectedStages,codeReferences:plan.codeReferences,
      dataReferences:plan.dataReferences,blockingDataReferences:plan.blockingDataReferences,
      dependents:plan.dependents,
      unresolvedDependencies:plan.unresolvedDependencies,cycles:plan.cycles,blockers:plan.blockers
     },storage:"local"});
    }
    const tokenCheck=verifyDeletionPlanToken(body.planToken,plan,process.env.STUDIO_SESSION_SECRET||"");
    if(!tokenCheck.valid)return NextResponse.json({error:"خطة الحذف انتهت أو تغيرت بياناتها. أعد إنشاء المعاينة قبل المتابعة.",code:"STUDIO_DELETE_PLAN_STALE",reason:tokenCheck.reason},{status:409});
    if(!plan.canDelete)return NextResponse.json({error:"لم تعد خطة الحذف آمنة؛ أعد مراجعة الاعتماديات.",blockers:plan.blockers},{status:409});
    const root=process.cwd(),closureIds=new Set(plan.entityIdsInDeletionClosure),removedRecords=new Map(registry.assets.map(item=>[String(item.id),item]));
    const remaining=registry.assets.filter(item=>!closureIds.has(String(item.id)));
    const publicRoot=path.resolve(root,"public")+path.sep;
    const mutationPaths=[
     ...plan.filesToDelete.map(assetPath=>path.resolve(root,"public",assetPath.slice(1))),
     path.join(root,"game/data/studioAssetRegistry.json"),
     path.join(root,"public/assets/asset-manifest.json"),
     path.join(root,"public/assets/asset-audit.json"),
     path.join(root,"public/assets/studio-plant-catalog.json"),
     path.join(root,"public/assets/studio-monster-catalog.json"),
     path.join(root,"public/assets/studio-background-catalog.json"),
     path.join(root,"public/assets/studio-test/plant-catalog.json"),
     path.join(root,"game/data/stageEncounterConfig.json")
    ];
    for(const assetPath of plan.filesToDelete){
     const target=path.resolve(root,"public",assetPath.slice(1));
     if(!safeAssetPath(assetPath)||!target.startsWith(publicRoot))return NextResponse.json({error:"Deletion plan contains an unsafe asset path."},{status:409});
    }
    const expectedFingerprints={};
    for(const [relative,digest] of Object.entries(plan.discovery?.sourceFingerprints||{}))expectedFingerprints[path.resolve(root,relative)]=digest;
    for(const [assetPath,digest] of Object.entries(plan.discovery?.candidateFileFingerprints||{}))expectedFingerprints[path.resolve(root,"public",assetPath.slice(1))]=digest;
    const transaction=await withFileTransaction({
     mutationPaths,expectedFingerprints,
     backupRoot:path.join(root,".studio-deletion-recovery"),
     operation:async()=>{
      await removeLocalAssetManifestReferences(plan.filesToDelete,[...closureIds]);
      const stageConfigPath=path.join(root,"game/data/stageEncounterConfig.json");
      try{
       const stageConfig=JSON.parse(await readFile(stageConfigPath,"utf8"));
       let changed=false;
       for(const stage of Object.values(stageConfig.stages||{})){
        for(const field of ["plants","monsters"]){
         if(!Array.isArray(stage[field]))continue;
         const filtered=stage[field].filter(entry=>!closureIds.has(String(entry?.id||"")));
         if(filtered.length!==stage[field].length){stage[field]=filtered;changed=true;}
        }
        const deletedBackground=[...closureIds].map(deletedId=>removedRecords.get(deletedId)).find(record=>record?.type==="background"&&stage.background===record.path);
        if(deletedBackground){delete stage.background;changed=true;}
       }
       if(changed)await atomicWriteFile(stageConfigPath,JSON.stringify(stageConfig,null,2)+"\n");
      }catch(error){if(error.code!=="ENOENT")throw error;}
      for(const [catalogPath,key] of [["public/assets/studio-plant-catalog.json","plants"],["public/assets/studio-monster-catalog.json","monsters"],["public/assets/studio-background-catalog.json","backgrounds"],["public/assets/studio-test/plant-catalog.json","plants"]]){
       const target=path.join(root,catalogPath);
       try{
        const catalog=JSON.parse(await readFile(target,"utf8"));
        if(Array.isArray(catalog[key])){
         const filtered=catalog[key].filter(item=>!closureIds.has(String(item?.id)));
         if(filtered.length!==catalog[key].length){catalog[key]=filtered;await atomicWriteFile(target,JSON.stringify(catalog,null,2)+"\n");}
        }
       }catch(error){if(error.code!=="ENOENT")throw error;}
      }
      for(const assetPath of plan.filesToDelete){
       try{await unlink(path.resolve(root,"public",assetPath.slice(1)));}catch(error){if(error.code!=="ENOENT")throw error;}
      }
      registry.assets=detachDeletedCharacterFromProjectiles(remaining,closureIds);
      registry.deletedAssetIds=Array.isArray(registry.deletedAssetIds)?registry.deletedAssetIds:[];
      for(const deletedId of closureIds){
       if(!registry.deletedAssetIds.some(entry=>typeof entry==="string"?entry===deletedId:entry?.id===deletedId)){
        const record=removedRecords.get(deletedId)||(deletedId===id?asset:{id:deletedId,type:"dependency"});
        registry.deletedAssetIds.push({id:deletedId,type:record.type,path:record.path||null,filename:record.filename||null,deletedAt:new Date().toISOString()});
       }
      }
      await saveLocalRegistry(registry,registrySha);
      const verification=await verifyLocalAssetDeletion({projectRoot:root,closureIds:[...closureIds],filesToDelete:plan.filesToDelete});
      if(!verification.ok){const error=new Error("Post-delete verification failed: "+verification.issues.map(issue=>issue.source+" — "+issue.message).join("; "));error.code="STUDIO_DELETE_VERIFICATION_FAILED";error.verificationIssues=verification.issues;throw error;}
     }
    });
    return NextResponse.json({success:true,operation:"delete",deletedId:id,deletedEntityIds:[...closureIds],deletedFiles:plan.filesToDelete,transactionId:transaction.transactionId,storage:"local"});
   }
   if(operation==="begin-test-session"){
    if(asset.type==="plant"){
     if(asset.status!=="testing")return NextResponse.json({error:"يجب تجهيز النبات للاختبار قبل بدء جلسة جديدة."},{status:409});
     const configHash=computePlantTestConfigHash(asset),sessionId=randomUUID(),startedAt=new Date().toISOString();
     const plantTestProfile={...(asset.plantTestProfile||{}),version:1,configHash,testRecord:null,activeTestSession:{id:sessionId,configHash,startedAt,observedScenarios:[]}};
     const updated={...asset,plantTestProfile,updatedAt:startedAt};
     registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
     return NextResponse.json({success:true,operation,sessionId,configHash,asset:updated,storage:"local"});
    }
    if(asset.type!=="monster")return NextResponse.json({error:"Live arena sessions are supported for plants and monsters only."},{status:400});
    const lifecycle=asset.monsterProductionProfile?.lifecycle||createMonsterLifecycle({}, {legacyStatus:asset.status});
    if(asset.status!=="testing"||lifecycle.stage!=="ready-to-test")return NextResponse.json({error:"يجب تجهيز الوحش للاختبار قبل بدء جلسة جديدة."},{status:409});
    const config=monsterProductionConfig(asset),configHash=computeMonsterConfigHash(config),sessionId=randomUUID(),startedAt=new Date().toISOString();
    const productionProfile={...(asset.monsterProductionProfile||{}),version:3,activeTestSession:{id:sessionId,configHash,startedAt,observedScenarios:[]},configHash};
    const updated={...asset,monsterProductionProfile:productionProfile,updatedAt:startedAt};
    registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
    return NextResponse.json({success:true,operation,sessionId,configHash,asset:updated,storage:"local"});
   }
   if(operation==="record-test-scenario"){
    if(asset.type==="plant"){
     const profile=asset.plantTestProfile||{},activeSession=profile.activeTestSession;
     const configHash=computePlantTestConfigHash(asset);
     if(asset.status!=="testing")return NextResponse.json({error:"يجب تجهيز النبات للاختبار قبل تسجيل السيناريو."},{status:409});
     if(profile.version!==1||!activeSession?.id||body.sessionId!==activeSession.id||activeSession.configHash!==configHash||profile.configHash!==configHash)return NextResponse.json({error:"جلسة اختبار النبات غير صالحة أو لا تطابق إعداداته الحالية."},{status:409});
     const scenario=String(body.scenario||"");
     if(!REQUIRED_PLANT_TEST_SCENARIOS.includes(scenario))return NextResponse.json({error:"سيناريو اختبار النبات غير مطلوب أو غير معروف."},{status:400});
     if(body.detail?.played!==true)return NextResponse.json({error:"لم تؤكد BattleScene تنفيذ سيناريو النبات فعلياً؛ لا يمكن تسجيله."},{status:409});
     const observedScenarios=[...new Set([...(Array.isArray(activeSession.observedScenarios)?activeSession.observedScenarios:[]),scenario])];
     const updated={...asset,plantTestProfile:{...profile,activeTestSession:{...activeSession,observedScenarios},configHash},updatedAt:new Date().toISOString()};
     registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
     return NextResponse.json({success:true,operation,scenario,observedScenarios,requiredScenarios:REQUIRED_PLANT_TEST_SCENARIOS,asset:updated,storage:"local"});
    }
    if(asset.type!=="monster")return NextResponse.json({error:"Arena scenario observations are supported for plants and monsters only."},{status:400});
    const lifecycle=asset.monsterProductionProfile?.lifecycle||createMonsterLifecycle({}, {legacyStatus:asset.status});
    if(asset.status!=="testing"||lifecycle.stage!=="ready-to-test")return NextResponse.json({error:"يجب تجهيز الوحش للاختبار قبل تسجيل السيناريو."},{status:409});
    const config=monsterProductionConfig(asset),configHash=computeMonsterConfigHash(config);
    const activeSession=asset.monsterProductionProfile?.activeTestSession;
    if(!activeSession?.id||body.sessionId!==activeSession.id||activeSession.configHash!==configHash)return NextResponse.json({error:"جلسة الاختبار غير صالحة أو لا تطابق إعدادات الوحش الحالية."},{status:409});
    const scenario=String(body.scenario||"");
    const required=getRequiredMonsterTestScenarios(config);
    if(!required.includes(scenario))return NextResponse.json({error:"سيناريو الاختبار غير مطلوب أو غير معروف."},{status:400});
    const observedScenarios=[...new Set([...(Array.isArray(activeSession.observedScenarios)?activeSession.observedScenarios:[]),scenario])];
    const updated={...asset,monsterProductionProfile:{...(asset.monsterProductionProfile||{}),activeTestSession:{...activeSession,observedScenarios},configHash},updatedAt:new Date().toISOString()};
    registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
    return NextResponse.json({success:true,operation,scenario,observedScenarios,requiredScenarios:required,asset:updated,storage:"local"});
   }
   if(operation==="record-test"){
    if(asset.type==="plant"){
     const profile=asset.plantTestProfile||{},activeSession=profile.activeTestSession;
     const configHash=computePlantTestConfigHash(asset);
     if(asset.status!=="testing")return NextResponse.json({error:"يجب تجهيز النبات للاختبار قبل تسجيل النتيجة."},{status:409});
     if(profile.version!==1||!activeSession?.id||body.sessionId!==activeSession.id||activeSession.configHash!==configHash||profile.configHash!==configHash)return NextResponse.json({error:"جلسة اختبار النبات غير صالحة أو لا تطابق إعداداته الحالية. ابدأ جلسة جديدة."},{status:409});
     const observed=new Set(Array.isArray(activeSession.observedScenarios)?activeSession.observedScenarios:[]);
     const missingScenarios=REQUIRED_PLANT_TEST_SCENARIOS.filter((scenario)=>!observed.has(scenario));
     if(missingScenarios.length)return NextResponse.json({error:"لم تسجل BattleScene جميع سيناريوهات النبات المطلوبة فعلياً.",missingScenarios},{status:409});
     const record=createPlantTestRecord({asset,sessionId:activeSession.id,observedScenarios:[...observed]});
     const plantTestProfile={...profile,version:1,configHash,testRecord:record,activeTestSession:null};
     const updated={...asset,plantTestProfile,updatedAt:record.testedAt};
     registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
     return NextResponse.json({success:true,operation,passed:record.passed,requiredScenarios:record.requiredScenarios,record,asset:updated,storage:"local"});
    }
    if(asset.type!=="monster")return NextResponse.json({error:"Arena test records are currently supported for plants and monsters only."},{status:400});
    const lifecycle=asset.monsterProductionProfile?.lifecycle||createMonsterLifecycle({}, {legacyStatus:asset.status});
    if(asset.status!=="testing"||lifecycle.stage!=="ready-to-test")return NextResponse.json({error:"يجب تجهيز الوحش للاختبار قبل تسجيل نتيجة المحاكاة."},{status:409});
    const config=monsterProductionConfig(asset),configHash=computeMonsterConfigHash(config);
    const activeSession=asset.monsterProductionProfile?.activeTestSession;
    if(!activeSession?.id||body.sessionId!==activeSession.id||activeSession.configHash!==configHash)return NextResponse.json({error:"جلسة الاختبار غير صالحة أو لا تطابق إعدادات الوحش الحالية. ابدأ جلسة اختبار جديدة."},{status:409});
    const requiredScenarios=getRequiredMonsterTestScenarios(config);
    const observedScenarios=new Set(Array.isArray(activeSession.observedScenarios)?activeSession.observedScenarios:[]);
    const missingScenarios=requiredScenarios.filter(scenario=>!observedScenarios.has(scenario));
    if(missingScenarios.length)return NextResponse.json({error:"لم تسجل ساحة المعركة جميع السيناريوهات المطلوبة فعلياً.",missingScenarios},{status:409});
    const results=Object.fromEntries(requiredScenarios.map(scenario=>[scenario,observedScenarios.has(scenario)]));
    const record=createTestRecord({config,results});
    let nextLifecycle=attachTestRecord(lifecycle,record);
    if(record.passed)nextLifecycle=transitionMonsterStage(nextLifecycle,"passed-test",{config});
    const productionProfile={...(asset.monsterProductionProfile||{}),version:3,behavior:asset.monsterProductionProfile?.behavior||asset.monsterBehavior||{},lifecycle:nextLifecycle,activeTestSession:null,configHash};
    const updated={...asset,monsterProductionProfile:productionProfile,status:legacyStatusForStage(nextLifecycle.stage),updatedAt:new Date().toISOString(),lastTestRecord:record};
    registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
    return NextResponse.json({success:true,operation,passed:record.passed,requiredScenarios:record.requiredScenarios,record,asset:updated,storage:"local"});
   }
   if(operation==="approve-readiness"){
    if(asset.type!=="monster")return NextResponse.json({error:"Production readiness approval is supported for monsters only."},{status:400});
    const lifecycle=asset.monsterProductionProfile?.lifecycle||createMonsterLifecycle({}, {legacyStatus:asset.status});
    if(asset.status!=="testing"||lifecycle.stage!=="passed-test")return NextResponse.json({error:"يجب اجتياز جميع سيناريوهات الاختبار أولاً."},{status:409});
    const readiness=auditStudioAssetRegistry(registry.assets).assets.find(entry=>entry.id===id);
    if(!readiness||readiness.errors.length)return NextResponse.json({error:"فحص الجاهزية لم ينجح.",missing:readiness?.errors||["تعذر العثور على تقرير الأصل."]},{status:409});
    const config=monsterProductionConfig(asset);
    const nextLifecycle=transitionMonsterStage(lifecycle,"ready-to-publish",{config});
    const updated={...asset,monsterProductionProfile:{...(asset.monsterProductionProfile||{}),version:3,lifecycle:nextLifecycle},status:legacyStatusForStage(nextLifecycle.stage),updatedAt:new Date().toISOString()};
    registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
    return NextResponse.json({success:true,operation,asset:updated,readiness,storage:"local"});
   }
   if(operation==="prepare-test"){
    const currentLifecycle=asset.type==="monster"?(asset.monsterProductionProfile?.lifecycle||createMonsterLifecycle({}, {legacyStatus:asset.status})):null;
    if(asset.status==="testing"&&asset.type==="monster"&&!asset.monsterProductionProfile?.lifecycle){
      const normalized=normalizeMonsterBehavior(asset.monsterProductionProfile?.behavior||asset.monsterBehavior||{});
      if(!normalized.valid)return NextResponse.json({error:"إعدادات أحداث الوحش القديمة غير صالحة.",details:normalized.errors},{status:409});
      const migratedBase={...asset,releaseRequest:null,testingAt:null,monsterBehavior:normalized.behavior,monsterProductionProfile:{...(asset.monsterProductionProfile||{}),version:3,behavior:normalized.behavior,lifecycle:currentLifecycle}};
      const migratedConfig=monsterProductionConfig(migratedBase);
      const migrated={...migratedBase,monsterProductionProfile:{...migratedBase.monsterProductionProfile,configHash:computeMonsterConfigHash(migratedConfig)}};
      registry.assets[index]=migrated;await saveLocalRegistry(registry,registrySha);
      return NextResponse.json({success:true,operation,asset:migrated,alreadyPrepared:true,migratedLifecycle:true,storage:"local"});
    }
    if(asset.status==="testing"&&asset.type==="plant"){
   const configHash=computePlantTestConfigHash(asset),profile=asset.plantTestProfile||{};
   if(profile.configHash===configHash)return NextResponse.json({success:true,operation,asset,alreadyPrepared:true,storage:"local"});
   const updated={...asset,releaseRequest:null,plantTestProfile:{...profile,version:1,configHash,testRecord:null,activeTestSession:null},updatedAt:new Date().toISOString()};
   registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);
   return NextResponse.json({success:true,operation,asset:updated,alreadyPrepared:true,testInvalidated:true,storage:"local"});
  }
  if(asset.status==="testing"&&(!currentLifecycle||currentLifecycle.stage==="ready-to-test"||currentLifecycle.stage==="passed-test"))return NextResponse.json({success:true,operation,asset,alreadyPrepared:true,storage:"local"});
    if(asset.status!=="draft"&&!(asset.type==="monster"&&currentLifecycle?.stage==="preparing"))return NextResponse.json({error:"Only draft assets can be prepared for local testing."},{status:409});
    const readiness=auditStudioAssetRegistry(registry.assets).assets.find((entry)=>entry.id===id);
    if(readiness?.readiness==="blocked")return NextResponse.json({error:"الأصل غير مكتمل ولا يمكن اختباره.",code:"STUDIO_ASSET_NOT_READY",missing:readiness.errors},{status:409});
    const rigPartIds=[...new Set((asset.rigProfile?.bones||[]).map(bone=>bone?.part?.assetId).filter(Boolean))];
    const rigPartAssets=getRigPartAssets(registry.assets,asset);
    const related=[...rigPartAssets,...(asset.combat?.projectile?.managed?registry.assets.filter(item=>item.id===asset.combat.projectile.id):[])];
    if(rigPartAssets.length!==rigPartIds.length||related.some(item=>!item||item.status==="archived"||!safeAssetPath(item.path)))return NextResponse.json({error:"A required rig or projectile dependency is missing or invalid."},{status:409});
    const required=[asset.path,...(asset.combat?.projectile?.path?[asset.combat.projectile.path]:[]),...Object.values(asset.stateAnimations||{}).map(state=>state?.path),...(Array.isArray(asset.animationStates)?asset.animationStates.map(state=>state?.path):[]),...related.map(item=>item.path)];
    if(required.some(assetPath=>!safeAssetPath(assetPath)))return NextResponse.json({error:"A required artwork, state, or projectile reference has an invalid path."},{status:409});
    for(const assetPath of required){try{await access(path.join(process.cwd(),"public",decodeURIComponent(assetPath.slice(1))));}catch{return NextResponse.json({error:"Required local test asset is missing: "+assetPath},{status:409});}}
    if(asset.type==="monster"){
     const config=monsterProductionConfig(asset);
     let nextLifecycle=currentLifecycle;
     if(nextLifecycle.stage==="draft")nextLifecycle=transitionMonsterStage(nextLifecycle,"preparing",{config});
     if(nextLifecycle.stage==="preparing")nextLifecycle=transitionMonsterStage(nextLifecycle,"ready-to-test",{config});
     if(nextLifecycle.stage!=="ready-to-test")return NextResponse.json({error:"لا يمكن بدء الاختبار من مرحلة الإنتاج الحالية: "+nextLifecycle.stage},{status:409});
     const updated={...asset,status:legacyStatusForStage(nextLifecycle.stage),testingAt:new Date().toISOString(),releaseRequest:null,monsterProductionProfile:{...(asset.monsterProductionProfile||{}),version:3,behavior:asset.monsterProductionProfile?.behavior||asset.monsterBehavior||{},lifecycle:nextLifecycle,configHash:computeMonsterConfigHash(config)}};
     registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);return NextResponse.json({success:true,operation,asset:updated,storage:"local"});
    }
    const testingAt=new Date().toISOString();
  const updated={...asset,status:"testing",testingAt,releaseRequest:null,...(asset.type==="plant"?{plantTestProfile:{...(asset.plantTestProfile||{}),version:1,configHash:computePlantTestConfigHash(asset),testRecord:null,activeTestSession:null}}:{})};
  registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);return NextResponse.json({success:true,operation,asset:updated,storage:"local"});
   }
   if(operation==="request-publish"){
    if(asset.type==="monster"&&Array.isArray(asset.cutoutRigProfile?.needsReview)&&asset.cutoutRigProfile.needsReview.length){return NextResponse.json({error:"لا يمكن نشر الوحش قبل مراجعة حركات Cutout Rig التالية: "+asset.cutoutRigProfile.needsReview.join("، ")},{status:409});}
    const monsterReady=asset.type==="monster"&&asset.status==="approved"&&asset.monsterProductionProfile?.lifecycle?.stage==="ready-to-publish"&&isTestRecordValidFor(asset.monsterProductionProfile?.lifecycle?.testRecord,monsterProductionConfig(asset));
    const plantReady=asset.type==="plant"&&asset.status==="testing"&&isPlantTestRecordValidFor(asset.plantTestProfile?.testRecord,asset);
    if(asset.type==="plant"&&!plantReady)return NextResponse.json({error:"يجب تسجيل اجتياز اختبار BattleScene للنبات بإعداداته الحالية قبل طلب الاعتماد.",code:"PLANT_TEST_REQUIRED"},{status:409});
    if(((asset.type==="monster"&&monsterReady)||(asset.type==="plant"&&plantReady)||(asset.type!=="monster"&&asset.type!=="plant"&&asset.status==="testing"))&&asset.releaseRequest?.scope==="local-release-center")return NextResponse.json({success:true,operation,asset,alreadyRequested:true,storage:"local",message:"طلب الاعتماد محفوظ محلياً بالفعل. استخدم مركز الإصدار عند اكتمال مراجعة جميع التعديلات."});
    if(asset.type==="monster"?!monsterReady:asset.status!=="testing")return NextResponse.json({error:"يجب اجتياز اختبار الوحش وفحص جاهزيته قبل تسجيل طلب النشر."},{status:409});
    const readiness=auditStudioAssetRegistry(registry.assets).assets.find((entry)=>entry.id===id);
    if(readiness?.readiness==="blocked")return NextResponse.json({error:"لا يمكن طلب الاعتماد لأصل غير مكتمل.",code:"STUDIO_ASSET_NOT_READY",missing:readiness.errors},{status:409});
    const now=new Date().toISOString();
    const updated={...asset,updatedAt:now,releaseRequest:{scope:"local-release-center",operation:"publish",state:"queued-local",requestedAt:now}};
    registry.assets[index]=updated;
    await saveLocalRegistry(registry,registrySha);
    return NextResponse.json({success:true,operation,asset:updated,storage:"local",message:"تم حفظ طلب اعتماد الشخصية محلياً على جهازك. لن يتم الاتصال بـ GitHub أو نشر أي شيء للاعبين الآن. انشر جميع التعديلات لاحقاً من مركز الإصدار."});
   }
   if(operation==="delete")return NextResponse.json({error:"Local deletion requires a dependency preview. Use plan-delete and confirm-delete.",code:"STUDIO_DELETE_PLAN_REQUIRED"},{status:409});
   if(operation==="clone"){const newId=String(body.newId||"").trim().toLowerCase();if(!STUDIO_ID_PATTERN.test(newId)||newId.length>64)return NextResponse.json({error:"Invalid clone ID."},{status:400});try{assertStudioIdentityAvailable(newId,{assets:registry.assets||[],deletedAssetIds:registry.deletedAssetIds||[],additionalIds:await readAtlasIdentityCatalogRecords()});}catch(error){return NextResponse.json({error:error.message||"Asset ID already exists or is tombstoned.",code:error.code||"STUDIO_ASSET_ID_COLLISION"},{status:409});}const clone=cloneStudioAsset(asset,newId,body.newName);const cloneSortOrder=nextStudioAssetSortOrder(clone.type,registry.assets);if(cloneSortOrder!=null)clone.sortOrder=cloneSortOrder;registry.assets.push(clone);registry.assets=sortStudioAssetsByLibraryOrder(ensureStudioLibrarySortOrders(registry.assets));await saveLocalRegistry(registry,registrySha);return NextResponse.json({success:true,operation,asset:clone,storage:"local"});}
   if(operation==="archive"){const conflict=stageReferenceConflict(id,await localStageEncounterConfig());if(conflict)return NextResponse.json({error:conflict},{status:409});}
   if(operation==="archive"||operation==="restore-version"){const dependencyConflict=getAssetDependencyConflict(registry.assets,id);if(dependencyConflict)return NextResponse.json({error:dependencyConflict.message},{status:dependencyConflict.status});}
   if(operation==="restore-version"){const availability=await validateStudioAssetRevisionAvailability({asset,assets:registry.assets,versionNumber:body.versionNumber});if(availability.versionExists&&(availability.unavailableFiles.length||availability.unresolvedDependencies.length))return NextResponse.json({error:"لا يمكن استعادة إصدار يحتوي على ملفات مفقودة أو تبعيات لم تعد متاحة.",code:"STUDIO_VERSION_RESTORE_UNAVAILABLE",unavailableFiles:availability.unavailableFiles,unresolvedDependencies:availability.unresolvedDependencies.map(item=>({id:item.targetId,name:item.targetName,source:item.source}))},{status:409});}
   let updated;try{updated=operation==="restore-version"?restoreStudioAssetRevision(asset,body.versionNumber):transitionStudioAssetStatus(asset,operation);}catch(error){return NextResponse.json({error:error.message},{status:409});}
   if(asset.type==="monster"&&(operation==="restore"||operation==="archive"))updated={...updated,monsterProductionProfile:{...(updated.monsterProductionProfile||{}),version:3,lifecycle:createMonsterLifecycle({stage:"draft"}),activeTestSession:null,configHash:null}};
   registry.assets[index]=updated;await saveLocalRegistry(registry,registrySha);return NextResponse.json({success:true,operation,asset:updated,storage:"local"});
  }catch(error){return NextResponse.json({error:error.message||"Studio local action failed.",...(error.rollbackErrors?.length?{rollbackFailed:true,recoveryBackupDir:error.recoveryBackupDir||null,rollbackErrorCount:error.rollbackErrors.length}:{})},{status:error.code==="STUDIO_WRITE_CONFLICT"||error.code==="STUDIO_DELETE_PLAN_STALE"?409:500});}  });
 }
 const token=process.env.STUDIO_GITHUB_TOKEN,targetBranch=process.env.STUDIO_PUBLISH_BRANCH||"main",storageBranch=process.env.STUDIO_GITHUB_BRANCH||"studio/assets";
 if(!token)return NextResponse.json({error:"STUDIO_GITHUB_TOKEN is required."},{status:503});
 try{
   const registryDocument=await githubGetDocument(REGISTRY_PATH,token,storageBranch),registry=registryDocument?JSON.parse(registryDocument.content):{version:1,assets:[]};
   const productionRegistryDocument=targetBranch===storageBranch?registryDocument:await githubGetDocument(REGISTRY_PATH,token,targetBranch);
   if(!productionRegistryDocument)return NextResponse.json({error:"Production Studio registry is unavailable; deletion cannot be verified."},{status:502});
   const productionRegistry=JSON.parse(productionRegistryDocument.content);
   const deletionTombstone=findAssetDeletionTombstone(productionRegistry,id);
   if(operation==="delete"&&deletionTombstone)return NextResponse.json({success:true,operation:"deleted",deletedId:id,finalized:true,alreadyDeleted:true,status:"archived",releaseRequest:deletionTombstone.releaseRequest||null,message:productionDeletionMessages.finalized});
   const index=registry.assets.findIndex(asset=>asset.id===id);if(index<0)return NextResponse.json({error:operation==="publish"?"الأصل غير موجود في فرع studio/assets. استخدم مزامنة الأصول المختبرة من Studio ثم أعد المحاولة.":"Studio asset not found."},{status:404});
  let asset=registry.assets[index];
  if(operation==="delete"){
  if(asset.releaseRequest?.operation==="publish"&&asset.releaseRequest?.number&&asset.releaseRequest?.fingerprint===releaseAssetFingerprint(asset)){
   let publishPullRequest;
   try{publishPullRequest=await githubGetPullRequest(asset.releaseRequest.number,token);}catch(error){return NextResponse.json({error:error.message||"تعذر التحقق من دمج طلب النشر."},{status:502});}
   if(!publishPullRequest?.merged)return NextResponse.json({error:"لا يمكن طلب الإزالة قبل دمج طلب النشر."},{status:409});
   asset=resolveStudioReleaseAsset(asset,publishPullRequest);
   registry.assets[index]=asset;
  }else if(asset.status!=="published"){
    let publishRequest=asset.releaseRequest?.operation==="publish"&&asset.releaseRequest?.fingerprint===releaseAssetFingerprint(asset)?asset.releaseRequest:null;
    let publishPullRequest=null;
    if(publishRequest?.number)publishPullRequest=await githubGetPullRequest(publishRequest.number,token);
    else publishPullRequest=await githubFindLatestReleasePullRequest(token,targetBranch,"<!-- studio-release:publish:"+id+":"+releaseAssetFingerprint(asset)+" -->");
    if(!publishPullRequest?.merged)return NextResponse.json({error:"لا يمكن طلب إزالة أصل لم يدمج طلب نشره بعد."},{status:409});
    publishRequest={number:publishPullRequest.number,url:publishPullRequest.url,branch:publishPullRequest.branch,state:"merged",operation:"publish"};
    asset=resolveStudioReleaseAsset({...asset,releaseRequest:publishRequest},publishPullRequest);
    registry.assets[index]=asset;
   }
   const stageConfigText=await githubGet("web/game/data/stageEncounterConfig.json",token,targetBranch);
   let plan;
   const deletionRegistry={...productionRegistry,assets:(productionRegistry.assets||[]).map(item=>item.id===id?asset:item)};
   if(!deletionRegistry.assets.some(item=>item.id===id))deletionRegistry.assets.push(asset);
   try{plan=createProductionAssetDeletionPlan({registry:deletionRegistry,assetId:id,stageConfig:stageConfigText?JSON.parse(stageConfigText):{stages:{}}});}
   catch(error){return NextResponse.json({error:error.message||productionDeletionMessages.requestAccepted},{status:error.status||409});}
   const result=await requestProductionAssetDeletion({
    plan,
    baseBranch:targetBranch,
    beginRelease:async(assetId,baseBranch,releaseAsset)=>{const release=await beginProductionRelease(token,assetId,"delete",baseBranch,releaseAsset);if(release.completed&&!findAssetDeletionTombstone(productionRegistry,assetId))throw Error("A previous deletion PR was merged without its production tombstone. Automatic finalization was blocked; manual repair is required.");return release;},
    removeReleaseFiles:async(releaseBranch,deletionPlan)=>{
     await removeGithubAssetManifestReferences(deletionPlan.removablePaths,token,releaseBranch);
     for(const [catalogPath,key] of [[PUBLISHED_CATALOG_PATH,"plants"],[PUBLISHED_MONSTER_CATALOG_PATH,"monsters"],[PUBLISHED_BACKGROUND_CATALOG_PATH,"backgrounds"]]){
      const document=await githubGetDocument(catalogPath,token,releaseBranch);
      if(!document)continue;
      const catalog=JSON.parse(document.content),items=Array.isArray(catalog[key])?catalog[key]:[];
      if(!items.some((item)=>item.id===id))continue;
      catalog[key]=items.filter((item)=>item.id!==id);
      await githubPut(catalogPath,Buffer.from(JSON.stringify(catalog,null,2)+"\n"),"studio: remove "+asset.type+" "+id,token,releaseBranch,document.sha);
     }
     for(const assetPath of deletionPlan.removablePaths){
      await githubDeleteIfExists("web/public"+assetPath,"studio: remove unused production asset file for "+id,token,releaseBranch);
     }
    },
    finishRelease:(release,deletionPlan,baseBranch)=>finishProductionRelease(token,release,{
     baseBranch,
     title:"Remove Studio asset "+id,
     body:"Remove the published Studio asset and its unshared dependencies after stage and asset reference checks.",
     asset:deletionPlan.asset,
    })
   });
   return NextResponse.json({success:true,operation:result.operation,deletedId:id,finalized:result.finalized,alreadyDeleted:result.alreadyDeleted,status:result.finalized?"archived":"published",releaseRequest:result.releaseRequest,message:result.finalized?productionDeletionMessages.finalized:productionDeletionMessages.requestAccepted},{status:result.finalized?200:202});
  }
  return NextResponse.json({error:"Production Studio is read-only. Sync tested assets to studio/assets locally; promotion to main is a separate reviewed pull request."},{status:403});
 }catch(error){return NextResponse.json({error:error.message||"Studio action failed."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:502});}
}

// حفظ نقاط ارتباط التأثيرات كنسب من أبعاد صورة الشخصية، مستقلة عن اختيار التأثيرات.
async function setAssetEffectAnchors(id,requested){
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ مواضع التأثيرات من خادم الإنتاج معطّل؛ احفظها محلياً ثم اطلب نشر الأصل."},{status:403});
 const apply=(registry)=>{
  const index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return {error:"لم يتم العثور على الأصل في مكتبة Studio.",status:404};
  const asset=registry.assets[index];
  if(asset.type!=="plant"&&asset.type!=="monster")return {error:"مواضع التأثيرات متاحة للنباتات والوحوش فقط.",status:400};
  if(asset.status==="archived")return {error:"لا يمكن تعديل مواضع أصل مؤرشف. استعده أولاً.",status:409};
  const check=validateEffectAnchors(requested);
  if(!check.ok)return {error:check.error,status:400};
  let updated={...asset,effectAnchors:check.effectAnchors,updatedAt:new Date().toISOString()};
  updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  return {asset:updated,message:"تم حفظ نقاط ارتباط التأثيرات."};
 };
 try{
  const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,registrySha=snapshot.sha;
  const result=apply(registry);
  if(result.error)return NextResponse.json({error:result.error},{status:result.status});
  await saveLocalRegistry(registry,registrySha);
  return NextResponse.json({success:true,operation:"set-effect-anchors",asset:result.asset,message:result.message});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ مواضع التأثيرات."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}

// Persist the Atlas-authored plant/monster size as a gameplay property (1×-10×).
async function setMonsterWorkspaceSettings(id, requested, expectedRevision) {
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ إعدادات الوحش متاح من بيئة Studio المحلية فقط."},{status:403});
 if(!STUDIO_ID_PATTERN.test(id)||!requested||typeof requested!=="object"||Array.isArray(requested))return NextResponse.json({error:"بيانات إعدادات الوحش غير صالحة."},{status:400});
 const name=typeof requested.name==="string"?requested.name.trim():"";
 const scale=Number(requested.scale);
 if(!name||name.length>80)return NextResponse.json({error:"اسم الوحش مطلوب ويجب ألا يتجاوز 80 حرفاً."},{status:400});
 if(!Number.isFinite(scale)||scale<1||scale>10||Math.abs(scale*100-Math.round(scale*100))>1e-6)return NextResponse.json({error:"حجم الوحش يجب أن يكون بين 1× و10× بخطوات 0.01×."},{status:400});
 if(!requested.combatSettings||typeof requested.combatSettings!=="object"||Array.isArray(requested.combatSettings))return NextResponse.json({error:"إعدادات القتال الأساسية غير صالحة."},{status:400});
 try{
  const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الوحش في مكتبة Studio."},{status:404});
  const asset=registry.assets[index];
  if(asset.type!=="monster"||asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل إعدادات هذا الوحش."},{status:409});
  if(expectedRevision!=null&&Number(expectedRevision)!==Number(asset.revision||1))return NextResponse.json({error:"تغير الوحش منذ فتح المحرر. أعد تحميل الإصدار الأخير.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  const current=asset.combat||{};
  const normalizedCombat=createStudioPlantCombatProfile({...current,...requested.combatSettings,behavior:current.mode||"melee",projectile:current.projectile||null});
  const nextCombat={...normalizedCombat,sizePercent:Math.round(scale*100)};
  const unchanged=asset.name===name&&isDeepStrictEqual(current,nextCombat);
  if(unchanged)return NextResponse.json({success:true,operation:"set-monster-workspace-settings",asset,message:"لم تتغير إعدادات الوحش."});
  let updated=createStudioAssetRevision(asset,{...asset,name,combat:nextCombat,updatedAt:new Date().toISOString()});
  updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  await saveLocalRegistry(registry,snapshot.sha);
  return NextResponse.json({success:true,operation:"set-monster-workspace-settings",asset:updated,message:"تم حفظ اسم الوحش وحجمه وإعداداته الأساسية في إصدار واحد."});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ إعدادات الوحش.",code:error.code||undefined},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:400});}
}

async function setAssetCharacterScale(id, requested) {
 if (!canWriteStudioStorage()) return NextResponse.json({error:"حفظ حجم الشخصية متاح من بيئة التطوير المحلية فقط."},{status:403});
 const scale = Number(requested);
 if (!Number.isFinite(scale) || scale < 1 || scale > 10 || Math.abs(scale * 100 - Math.round(scale * 100)) > 1e-6) {
  return NextResponse.json({error:"حجم الشخصية يجب أن يكون بين 1× و10× بخطوات 0.01×.",code:"INVALID_CHARACTER_GAME_SCALE"},{status:400});
 }
 try {
  const snapshot = await localRegistrySnapshot(), registry = snapshot.registry;
  const index = registry.assets.findIndex(asset => asset.id === id);
  if (index < 0) return NextResponse.json({error:"لم يتم العثور على الأصل في مكتبة Studio."},{status:404});
  const asset = registry.assets[index];
  if (!["plant","monster","farmer"].includes(asset.type)) return NextResponse.json({error:"يمكن ضبط الحجم للنباتات والوحوش والمزارعين فقط."},{status:400});
  if (asset.status === "archived") return NextResponse.json({error:"لا يمكن تعديل حجم أصل مؤرشف. استعده أولاً."},{status:409});
  const sizePercent = Math.round(scale * 100);
  let updated = asset.type === "farmer"
   ? { ...asset, farmerProfile: { ...(asset.farmerProfile || {}), sizePercent }, updatedAt: new Date().toISOString() }
   : { ...asset, combat: { ...(asset.combat || {}), sizePercent }, updatedAt: new Date().toISOString() };
  if (asset.type === "monster") updated = invalidateMonsterLifecycleAfterFxChange(asset, updated);
  registry.assets[index] = updated;
  await saveLocalRegistry(registry, snapshot.sha);
  const message = asset.status === "testing"
   ? `تم حفظ الحجم ${scale.toFixed(1)}×، وسيظهر في اختبار اللعبة الآن.`
   : asset.status === "draft"
    ? `تم حفظ الحجم ${scale.toFixed(1)}× في الأصل. سيُطبّق في المعركة بعد النشر.`
    : `تم حفظ الحجم ${scale.toFixed(1)}×. أعد اختبار الأصل ثم انشره ليصل التغيير للاعبين.`;
  return NextResponse.json({success:true,operation:"set-character-scale",asset:updated,message});
 } catch (error) {
  return NextResponse.json({error:error.message||"تعذر حفظ حجم الشخصية."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});
 }
}

// Update the Atlas character's gameplay settings through the same Studio record.
async function setAssetCombatSettings(id, requested, expectedRevision) {
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ إعدادات الشخصية داخل اللعبة متاح من بيئة Studio المحلية فقط."},{status:403});
 if(!requested||typeof requested!=="object"||Array.isArray(requested))return NextResponse.json({error:"إعدادات القتال غير صالحة."},{status:400});
 try{
  const snapshot=await localRegistrySnapshot(),registry=snapshot.registry;
  const index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الشخصية في مكتبة Studio."},{status:404});
  const asset=registry.assets[index];
  if(!["plant","monster"].includes(asset.type)||asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل إعدادات هذه الشخصية."},{status:409});
  if(expectedRevision!=null&&Number(expectedRevision)!==Number(asset.revision||1))return NextResponse.json({error:"تغيرت الشخصية منذ فتح المحرر. أعد تحميل الإصدار الأخير.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  const current=asset.combat||{};
  const behavior=asset.type==="plant"?String(requested.behavior??current.mode??"melee"):(current.mode||"melee");
  const projectile=current.projectile||null;
  const normalized=createStudioPlantCombatProfile({...current,...requested,behavior,projectile});
  if(isDeepStrictEqual(current,normalized))return NextResponse.json({success:true,operation:"set-character-combat-settings",asset,message:"لم تتغير إعدادات الشخصية."});
  let updated=createStudioAssetRevision(asset,{...asset,combat:{...normalized,sizePercent:current.sizePercent??100},updatedAt:new Date().toISOString()});
  if(asset.type==="monster")updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  await saveLocalRegistry(registry,snapshot.sha);
  return NextResponse.json({success:true,operation:"set-character-combat-settings",asset:updated,message:"تم حفظ إعدادات الشخصية داخل اللعبة."});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ إعدادات الشخصية داخل اللعبة."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:400});}
}

// حفظ نقطة وصول المقذوف على جسم الهدف، مستقلة عن مواضع ظهور المؤثرات البصرية.
async function setAssetProjectileImpactAnchor(id,requested){
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ نقطة وصول المقذوف من خادم الإنتاج معطّل؛ احفظها محلياً ثم اطلب نشر الأصل."},{status:403});
 const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,registrySha=snapshot.sha;
 const index=registry.assets.findIndex(asset=>asset.id===id);
 if(index<0)return NextResponse.json({error:"لم يتم العثور على الأصل في مكتبة Studio."},{status:404});
 const asset=registry.assets[index];
 if(asset.type!=="monster"&&asset.type!=="plant")return NextResponse.json({error:"نقطة وصول المقذوف متاحة للنباتات والوحوش فقط."},{status:400});
 if(asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل نقطة وصول أصل مؤرشف. استعده أولاً."},{status:409});
 const check=validateProjectileImpactAnchor(requested);
 if(!check.ok)return NextResponse.json({error:check.error},{status:400});
 let updated={...asset,projectileImpactAnchor:check.anchor,updatedAt:new Date().toISOString()};
 updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
 registry.assets[index]=updated;
 const message=asset.status==="testing"?"تم حفظ نقطة وصول المقذوف، وتظهر الآن في مختبر الاختبار.":asset.status==="draft"?"تم حفظ نقطة وصول المقذوف، وستظهر عند اختبار الأصل.":"تم حفظ نقطة وصول المقذوف. لتصل للاعبين أعد تجهيز الأصل للاختبار ثم انشره.";
 try{
  await saveLocalRegistry(registry,registrySha);
  return NextResponse.json({success:true,operation:"set-projectile-impact-anchor",asset:updated,message});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ نقطة وصول المقذوف."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}

// تعيين تأثيرات بصرية وصوتية لنبتة أو وحش (تجميلية فقط، لا تغيّر القتال).
async function setAssetEffects(id,requested){
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ التأثيرات من خادم الإنتاج معطّل؛ احفظها في بيئة التطوير المحلية ثم اطلب نشر الأصل."},{status:403});
 const apply=(registry)=>{
  const index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return {error:"لم يتم العثور على الأصل في مكتبة Studio.",status:404};
  const asset=registry.assets[index];
  if(asset.status==="archived")return {error:"لا يمكن تعديل تأثيرات أصل مؤرشف. استعده أولاً.",status:409};
  const check=validateEffectSelection(asset.type,requested);
  if(!check.ok)return {error:check.error,status:400};
  let updated={...asset,effects:check.effects,updatedAt:new Date().toISOString()};
  updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  const message=asset.status==="draft"?"تم حفظ التأثيرات، وستظهر عند اختبار الأصل داخل اللعبة."
   :asset.status==="testing"?"تم حفظ التأثيرات، وتظهر الآن في مختبر الاختبار."
   :"تم حفظ التأثيرات. لتصل للاعبين أعد تجهيز الأصل للاختبار ثم انشره.";
  return {asset:updated,message};
 };
 try{
  const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,registrySha=snapshot.sha;
  const result=apply(registry);
  if(result.error)return NextResponse.json({error:result.error},{status:result.status});
  await saveLocalRegistry(registry,registrySha);
  return NextResponse.json({success:true,operation:"set-effects",asset:result.asset,message:result.message});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ التأثيرات."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}


// Persist the Atlas-authored display name as part of the same Studio asset revision.
async function setAssetName(id,requested,expectedRevision){
 if(!STUDIO_ID_PATTERN.test(id)||typeof requested!=="string")return NextResponse.json({error:"معرّف الأصل أو اسم الشخصية غير صالح."},{status:400});
 const name=requested.trim();
 if(!name||name.length>80)return NextResponse.json({error:"اسم الشخصية مطلوب ويجب ألا يتجاوز 80 حرفاً."},{status:400});
 try{
  const snapshot=await studioRegistryWriteSnapshot(),registry=snapshot.registry;
  const index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الشخصية في مكتبة Studio."},{status:404});
  const asset=registry.assets[index];
  if(expectedRevision!=null&&Number(expectedRevision)!==Number(asset.revision||1))return NextResponse.json({error:"تغير الأصل بعد فتحه. أعد تحميل آخر إصدار قبل حفظ الاسم.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  if(!["plant","monster"].includes(asset.type))return NextResponse.json({error:"تعديل الاسم متاح للنباتات والوحوش فقط."},{status:400});
  if(asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل اسم أصل مؤرشف."},{status:409});
  if(asset.name===name)return NextResponse.json({success:true,operation:"set-asset-name",asset,message:"لم يتغير اسم الشخصية."});
  let updated=createStudioAssetRevision(asset,{...asset,name,status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,updatedAt:new Date().toISOString()});
  if(asset.type==="monster")updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  await snapshot.save(registry);
  return NextResponse.json({success:true,operation:"set-asset-name",asset,storage:snapshot.storage,message:"تم حفظ اسم الشخصية في إصدار Studio جديد."});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ اسم الشخصية.",code:error.code||undefined},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}

// Persist the character's horizontal facing direction as part of its Studio revision.
async function setAssetFacingDirection(id,requested,expectedRevision){
 if(!STUDIO_ID_PATTERN.test(id)||typeof requested!=="boolean")return NextResponse.json({error:"اتجاه الشخصية أو معرّف الأصل غير صالح."},{status:400});
 try{
  const snapshot=await studioRegistryWriteSnapshot(),registry=snapshot.registry;
  const index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الشخصية في مكتبة Studio."},{status:404});
  const asset=registry.assets[index];
  if(expectedRevision!=null&&Number(expectedRevision)!==Number(asset.revision||1))return NextResponse.json({error:"This asset changed after it was loaded. Reload the latest revision before saving.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  if(!["plant","monster","farmer"].includes(asset.type)||!asset.path)return NextResponse.json({error:"عكس الاتجاه متاح للشخصيات المصورة فقط."},{status:400});
  if(asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل اتجاه شخصية مؤرشفة. استعدها أولاً."},{status:409});
  if(Boolean(asset.flipX)===requested)return NextResponse.json({success:true,operation:"set-facing-direction",asset,message:"اتجاه الشخصية لم يتغير."});
  const now=new Date().toISOString();
  let updated=createStudioAssetRevision(asset,{...asset,flipX:requested,status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,updatedAt:now});
  updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  await snapshot.save(registry);
  return NextResponse.json({success:true,operation:"set-facing-direction",asset:updated,storage:snapshot.storage,message:requested?"تم حفظ اتجاه الشخصية نحو اليسار.":"تم حفظ اتجاه الشخصية نحو اليمين."});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ اتجاه الشخصية."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}

// Save the original FX Studio profile on the selected game asset revision.
function invalidateMonsterLifecycleAfterFxChange(asset,updated){
 if(asset?.type!=="monster")return updated;
 const config=monsterProductionConfig(updated);
 const prior=asset.monsterProductionProfile?.lifecycle||createMonsterLifecycle({}, {legacyStatus:asset.status});
 const lifecycle=prior.stage==="published"
  ?createMonsterLifecycle({stage:"draft"})
  :applyConfigChange(prior,config);
 return {
  ...updated,
  status:legacyStatusForStage(lifecycle.stage),
  releaseRequest:null,
  activeTestSession:null,
  publishedAt:null,
  testingAt:null,
  monsterProductionProfile:{
   ...(updated.monsterProductionProfile||{}),
   version:3,
   behavior:updated.monsterProductionProfile?.behavior||updated.monsterBehavior||{},
   lifecycle,
   configHash:computeMonsterConfigHash(config)
  }
 };
}

async function setAssetFxProfile(id,requested,requestedEffects=null,expectedRevision,requestedCombat=null){
 if(!canWriteStudioStorage())return NextResponse.json({error:"حفظ إعدادات FX متاح من بيئة التطوير المحلية فقط؛ احفظها محلياً ثم زامن مسودة Studio مع المستودع."},{status:403});
 if(!STUDIO_ID_PATTERN.test(id))return NextResponse.json({error:"معرّف الأصل غير صالح."},{status:400});
 if(!requested||typeof requested!=="object"||Array.isArray(requested))return NextResponse.json({error:"ملف إعدادات FX غير صالح."},{status:400});
 if(requestedEffects!==null&&(!Array.isArray(requestedEffects)||requestedEffects.length>4||requestedEffects.some(effectId=>typeof effectId!=="string"||!getEffect(effectId))))return NextResponse.json({error:"قائمة تأثيرات القذيفة غير صالحة أو تتجاوز الحد المسموح."},{status:400});
 const allowed=new Set(["move","dust","smoke","attack","muzzleFx","projectile","hit","muzzle","projectileAttachment"]);
 if(Object.keys(requested).some(key=>!allowed.has(key)))return NextResponse.json({error:"يحتوي ملف FX على حقول غير معروفة."},{status:400});
 let serialized;
 try{serialized=JSON.stringify(requested);}catch{return NextResponse.json({error:"تعذر قراءة إعدادات FX."},{status:400});}
 if(serialized.length>250000)return NextResponse.json({error:"حجم إعدادات FX كبير جداً (الحد الأقصى 250 كيلوبايت). استخدم صورة مقذوف مضغوطة."},{status:413});
 let nodes=0;
 const inspect=(value,depth=0)=>{
  nodes++;
  if(nodes>5000||depth>10)throw new Error("إعدادات FX معقدة أكثر من الحد المسموح.");
  if(typeof value==="number"&&!Number.isFinite(value))throw new Error("تحتوي إعدادات FX على رقم غير صالح.");
  if(typeof value==="string"&&value.length>200000)throw new Error("أحد حقول إعدادات FX طويل جداً (200 كيلوبايت كحد أقصى).");
  if(Array.isArray(value)){if(value.length>128)throw new Error("قائمة إعدادات FX طويلة جداً.");for(const item of value)inspect(item,depth+1);return;}
  if(value&&typeof value==="object"){for(const [key,item] of Object.entries(value)){if(["__proto__","prototype","constructor"].includes(key))throw new Error("مفتاح غير مسموح في إعدادات FX.");inspect(item,depth+1);}}
  else if(value!==null&&!["string","number","boolean"].includes(typeof value))throw new Error("نوع قيمة غير مسموح في إعدادات FX.");
 };
 try{inspect(requested);}catch(error){return NextResponse.json({error:error.message||"إعدادات FX غير صالحة."},{status:400});}
 try{
  const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,registrySha=snapshot.sha;
  const index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"لم يتم العثور على الأصل في مكتبة Studio."},{status:404});
  const asset=registry.assets[index];
  if(expectedRevision!=null&&Number(expectedRevision)!==Number(asset.revision||1))return NextResponse.json({error:"This asset changed after it was loaded. Reload the latest revision before saving.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  if(!["plant","monster"].includes(asset.type)||!asset.path)return NextResponse.json({error:"محرر FX الكامل متاح لأصول النباتات والوحوش المصورة فقط."},{status:400});
  let validatedCombat=null,linkedProjectileForProfile=null;
  if(requestedCombat!==null){
   if(!requestedCombat||typeof requestedCombat!=="object"||Array.isArray(requestedCombat))return NextResponse.json({error:"إعدادات مسار القذيفة غير صالحة."},{status:400});
   const linked=registry.assets.find(item=>item.id===requestedCombat.projectile?.id&&["projectile","plantProjectile","monsterProjectile"].includes(item.type)&&item.status!=="archived"&&safeAssetPath(item.path));
   if(!linked)return NextResponse.json({error:"القذيفة المختارة غير موجودة في مكتبة القذائف أو مؤرشفة."},{status:404});
   if(requested.projectileAttachment?.assetId!==linked.id)return NextResponse.json({error:"يجب أن يشير ربط FX وإعدادات القتال إلى القذيفة نفسها."},{status:400});
   linkedProjectileForProfile=linked;
   try{
    const normalized=createStudioPlantCombatProfile({...requestedCombat,behavior:"projectile",projectile:{...requestedCombat.projectile,id:linked.id,path:linked.path,filename:linked.name||linked.id,managed:true,frameCount:linked.frameCount||1,rows:linked.rows||1,columns:linked.columns||1}});
    validatedCombat={...asset.combat,...normalized,projectile:{...normalized.projectile,ownership:"shared"}};
   }catch(error){return NextResponse.json({error:error.message||"إعدادات مسار القذيفة غير صالحة."},{status:400});}
  }
  if(requested.projectileAttachment!=null){
   const attachment=requested.projectileAttachment;
   if(!attachment||typeof attachment!=="object"||Array.isArray(attachment))return NextResponse.json({error:"بيانات ربط القذيفة غير صالحة."},{status:400});
   const linked=registry.assets.find(item=>item.id===attachment.assetId&&["projectile","plantProjectile","monsterProjectile"].includes(item.type));
   if(!linked||linked.status==="archived"||!safeAssetPath(linked.path))return NextResponse.json({error:"القذيفة غير موجودة في مكتبة القذائف أو مؤرشفة."},{status:404});
   const point=attachment.anchor;
   if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x<0||point.x>1||point.y<0||point.y>1)return NextResponse.json({error:"موضع إطلاق القذيفة يجب أن يكون بين 0 و100%."},{status:400});
   if(!Array.isArray(attachment.effects)||attachment.effects.length>4||attachment.effects.some(effectId=>typeof effectId!=="string"||!getEffect(effectId)))return NextResponse.json({error:"تحتوي القذيفة على تأثيرات غير معروفة أو تتجاوز الحد المسموح."},{status:400});
   if(!Number.isFinite(attachment.scale)||attachment.scale<0.1||attachment.scale>4)return NextResponse.json({error:"حجم القذيفة خارج النطاق المسموح."},{status:400});
   // Keep the selected shared asset's real file reference on the attachment.
   // Phaser loads the FX attachment texture independently of the combat profile.
   requested.projectileAttachment={
    ...attachment,
    path:linked.path,
    previewUrl:linked.previewUrl||linked.path,
    frameCount:Math.max(1,Number(linked.frameCount)||1),
    rows:Math.max(1,Number(linked.rows)||1),
    columns:Math.max(1,Number(linked.columns)||1),
    flipX:attachment.flipX===true||linked.projectileProfile?.projectile?.flipX===true
   };
   serialized=JSON.stringify(requested);
  }

  if(asset.status==="archived")return NextResponse.json({error:"لا يمكن تعديل إعدادات أصل مؤرشف. استعده أولاً."},{status:409});
  const requestedProjectileProfile=linkedProjectileForProfile&&requested.projectile&&requested.projectileAttachment?{version:1,presetId:requested.projectileAttachment.presetId||null,projectile:requested.projectile,effects:requested.projectileAttachment.effects||[]}:null;
  const projectileProfileChanged=Boolean(requestedProjectileProfile&&JSON.stringify(linkedProjectileForProfile.projectileProfile||null)!==JSON.stringify(requestedProjectileProfile));
  if(JSON.stringify(asset.fxProfile?.profile??null)===serialized&&(requestedEffects===null||JSON.stringify(asset.effects||[])===JSON.stringify(requestedEffects))&&(!validatedCombat||JSON.stringify(asset.combat||{})===JSON.stringify(validatedCombat))&&!projectileProfileChanged)return NextResponse.json({success:true,operation:requestedEffects===null?"set-fx-profile":"set-projectile-loadout",asset,message:"إعدادات FX لم تتغير."});
  const now=new Date().toISOString();
  let updated=createStudioAssetRevision(asset,{...asset,fxProfile:{version:1,profile:requested,updatedAt:now},...(requestedEffects!==null?{effects:requestedEffects}:{}),...(validatedCombat?{combat:validatedCombat}:{}),status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,updatedAt:now});
  updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  let updatedProjectile=null;
  if(requestedProjectileProfile&&linkedProjectileForProfile){
   const projectileIndex=registry.assets.findIndex(item=>item.id===linkedProjectileForProfile.id);
   if(projectileIndex>=0&&projectileProfileChanged){
    const projectileAsset=registry.assets[projectileIndex],projectileNow=new Date().toISOString();
    updatedProjectile=createStudioAssetRevision(projectileAsset,{...projectileAsset,projectileProfile:requestedProjectileProfile,effects:requestedProjectileProfile.effects,status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,updatedAt:projectileNow});
    registry.assets[projectileIndex]=updatedProjectile;
    for(let dependentIndex=0;dependentIndex<registry.assets.length;dependentIndex++){
     const dependent=registry.assets[dependentIndex];
     if(dependent.id===id||dependent.id===linkedProjectileForProfile.id||dependent.status==="archived"||!["plant","monster"].includes(dependent.type))continue;
     const usesSharedProjectile=dependent.combat?.projectile?.id===linkedProjectileForProfile.id||dependent.fxProfile?.profile?.projectileAttachment?.assetId===linkedProjectileForProfile.id;
     if(!usesSharedProjectile)continue;
     const dependentNow=new Date().toISOString();
     let dependentDraft=createStudioAssetRevision(dependent,{...dependent,status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,updatedAt:dependentNow});
     dependentDraft=invalidateMonsterLifecycleAfterFxChange(dependent,dependentDraft);
     registry.assets[dependentIndex]=dependentDraft;
    }
   }else if(projectileIndex>=0)updatedProjectile=registry.assets[projectileIndex];
  }
  await saveLocalRegistry(registry,registrySha);
  return NextResponse.json({success:true,operation:requestedEffects===null?"set-fx-profile":"set-projectile-loadout",asset:updated,projectileAsset:updatedProjectile,message:requestedEffects===null?"تم حفظ إعدادات FX Studio في مسودة الأصل.":"تم حفظ إعدادات القذيفة وتأثيراتها في مكتبتها وربطها بالشخصية."});
 }catch(error){return NextResponse.json({error:error.message||"تعذر حفظ إعدادات FX Studio."},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:500});}
}

async function setAssetAuthoringProfile(id,profileType,profile,expectedRevision){
 if(!canWriteStudioStorage())return NextResponse.json({error:"Editing Studio asset profiles is available from the local development environment only."},{status:403});
 try{
  const snapshot=await localRegistrySnapshot(),registry=snapshot.registry,index=registry.assets.findIndex(asset=>asset.id===id);
  if(index<0)return NextResponse.json({error:"Studio asset not found."},{status:404});
  const asset=registry.assets[index];
  if(!Number.isInteger(Number(expectedRevision))||Number(expectedRevision)!==Number(asset.revision||1)){
   return NextResponse.json({error:"This asset changed after it was loaded. Reload the latest remote state before saving.",code:"STUDIO_REVISION_CONFLICT",asset},{status:409});
  }
  if(asset.status==="archived")return NextResponse.json({error:"Archived assets must be restored before editing.",code:"STUDIO_ASSET_ARCHIVED"},{status:409});
  const sounds=new Set((soundAssets.assets||[]).map(item=>item.key));
  const fields=updateStudioAuthoringProfile(asset,profileType,profile,registry.assets,sounds);
  const now=new Date().toISOString();
  let updated=createStudioAssetRevision(asset,{...asset,...fields,status:"draft",releaseRequest:null,publishedAt:null,testingAt:null,archivedAt:null,updatedAt:now});
  if(asset.type==="monster")updated=invalidateMonsterLifecycleAfterFxChange(asset,updated);
  registry.assets[index]=updated;
  await saveLocalRegistry(registry,snapshot.sha);
  return NextResponse.json({success:true,operation:"set-authoring-profile",asset:updated,storage:"local",message:"تم حفظ إعدادات الشخصية في إصدار جديد من المسودة."});
 }catch(error){
  return NextResponse.json({error:error.message||"Unable to save the authoring profile.",code:error.code||undefined},{status:error.code==="STUDIO_WRITE_CONFLICT"?409:400});
 }
}
