/* eslint-disable @next/next/no-img-element -- معاينات صور القذائف الصغيرة في محرر الأصول */
"use client";
import {useEffect,useState} from "react";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";
import ProjectileTrajectoryEditor from "./ProjectileTrajectoryEditor.jsx";
import "./fx-projectile-library.css";
import { sortStudioAssetsByLibraryOrder } from "../../game/studio/studioAssetOrdering.mjs";
import { getEffect } from "../../game/vfx/effects/effectLibrary.mjs";

const PRESETS=[
{id:"explosive-shell",name:"قذيفة متفجرة",icon:"💥",color:"#ff9c32",shape:"shell",effects:["muzzle-flare","explosion"]},
{id:"incendiary-shell",name:"قذيفة حارقة",icon:"🔥",color:"#ff5a24",shape:"shell",effects:["muzzle-flare","burn"]},
{id:"arrow",name:"سهم",icon:"➶",color:"#c9a36a",shape:"arrow",effects:["recoil-pop","slash"]},
{id:"spear",name:"رمح",icon:"⚔",color:"#b7c3ca",shape:"spear",effects:["recoil-pop","heavy-smash"]},
{id:"stone",name:"حجر",icon:"●",color:"#a99b83",shape:"stone",effects:["recoil-pop","stone-shatter"]},
{id:"rocket",name:"صاروخ",icon:"🚀",color:"#e45b43",shape:"rocket",effects:["muzzle-flare","explosion"]},
{id:"bone",name:"عظمة",icon:"🦴",color:"#eadbb9",shape:"bone",effects:["recoil-pop","heavy-smash"]},
{id:"ice-shard",name:"شظية جليد",icon:"❄",color:"#83dfff",shape:"crystal",effects:["charge-glow","freeze"]},
{id:"poison-orb",name:"كرة سم",icon:"☣",color:"#8ed34f",shape:"orb",effects:["muzzle-flare","poison"]},
{id:"boomerang",name:"قرص عائد",icon:"↪",color:"#74c69d",shape:"boomerang",effects:["recoil-pop","slash"]},
{id:"bomb",name:"قنبلة",icon:"●",color:"#82796e",shape:"bomb",effects:["cannon-swell","explosion"]},
{id:"energy-bolt",name:"شعاع طاقة",icon:"✦",color:"#78eaff",shape:"bolt",effects:["charge-glow","lightning-strike"]},
{id:"thorn-dart",name:"شوكة",icon:"➤",color:"#8bbd57",shape:"arrow",effects:["recoil-pop","leaf-burst"]},
{id:"seed-shot",name:"بذرة",icon:"●",color:"#a9c96d",shape:"orb",effects:["charge-glow","juice-splat"]},
{id:"acorn",name:"ثمرة بلوط",icon:"♠",color:"#a87846",shape:"orb",effects:["recoil-pop","heavy-smash"]},
{id:"leaf-dart",name:"سهم ورقي",icon:"➤",color:"#64bd62",shape:"leaf",effects:["charge-glow","leaf-burst"]},
{id:"crystal",name:"بلورة سحرية",icon:"◆",color:"#9d8aff",shape:"crystal",effects:["charge-glow","magic-sparkle"]},
{id:"fireball",name:"كرة نارية",icon:"●",color:"#ff7b32",shape:"orb",effects:["charge-glow","burn"]},
{id:"bubble",name:"فقاعة",icon:"◯",color:"#77d9e8",shape:"orb",effects:["charge-glow","juice-splat"]},
{id:"cannonball",name:"كرة مدفع",icon:"●",color:"#646b70",shape:"stone",effects:["cannon-swell","explosion"]},
{id:"shuriken",name:"نجمة قاذفة",icon:"✣",color:"#c9d4db",shape:"crystal",effects:["recoil-pop","slash"]},
{id:"axe-head",name:"رأس فأس",icon:"⚒",color:"#aeb9c4",shape:"axe",effects:["recoil-pop","heavy-smash"]},
{id:"feather-dart",name:"ريشة",icon:"➶",color:"#d6b7ef",shape:"leaf",effects:["charge-glow","magic-sparkle"]},
{id:"banana-shot",name:"موزة مقذوفة",icon:"🍌",color:"#f5d44e",shape:"banana",effects:["recoil-pop","juice-splat"]}
];

function makeProjectilePng(shape,color){
 const canvas=document.createElement("canvas");canvas.width=128;canvas.height=64;
 const c=canvas.getContext("2d");c.translate(64,32);c.lineWidth=3;c.strokeStyle="#263126";c.lineJoin="round";c.shadowColor="#0008";c.shadowBlur=5;c.shadowOffsetY=3;
 c.fillStyle=color;
 if(shape==="arrow"||shape==="spear"||shape==="leaf"){
  c.beginPath();c.moveTo(-50,0);c.lineTo(32,0);c.strokeStyle="#8b6545";c.lineWidth=5;c.stroke();
  c.beginPath();c.moveTo(46,0);c.lineTo(20,-14);c.lineTo(26,0);c.lineTo(20,14);c.closePath();c.fill();c.stroke();
 }else if(shape==="rocket"){
  c.beginPath();c.ellipse(0,0,29,12,0,0,Math.PI*2);c.fill();c.stroke();
  c.beginPath();c.moveTo(-23,0);c.lineTo(-42,-13);c.lineTo(-35,0);c.lineTo(-42,13);c.closePath();c.fillStyle="#c94d3b";c.fill();
  c.beginPath();c.moveTo(-40,0);c.lineTo(-57,-8);c.lineTo(-49,0);c.lineTo(-57,8);c.closePath();c.fillStyle="#ffb23e";c.fill();
 }else if(shape==="bone"){
  c.rotate(-.25);c.fillRect(-28,-7,56,14);for(const x of [-30,30]){c.beginPath();c.arc(x,-8,8,0,Math.PI*2);c.arc(x,8,8,0,Math.PI*2);c.fill();}c.stroke();
 }else if(shape==="boomerang"){
  c.beginPath();c.moveTo(-35,-15);c.lineTo(-14,-4);c.lineTo(35,-25);c.lineTo(20,7);c.lineTo(-18,20);c.lineTo(-4,1);c.closePath();c.fill();c.stroke();
 }else if(shape==="axe"){
  c.beginPath();c.moveTo(-4,-25);c.lineTo(5,25);c.strokeStyle="#8b6545";c.lineWidth=7;c.stroke();c.beginPath();c.moveTo(0,-22);c.quadraticCurveTo(35,-27,34,0);c.quadraticCurveTo(25,19,0,14);c.closePath();c.fill();c.stroke();
 }else if(shape==="banana"){
  c.beginPath();c.moveTo(-28,-10);c.quadraticCurveTo(-3,30,31,3);c.quadraticCurveTo(3,10,-20,-22);c.closePath();c.fill();c.stroke();
 }else if(shape==="crystal"){
  c.beginPath();c.moveTo(0,-27);c.lineTo(18,-4);c.lineTo(10,25);c.lineTo(-12,20);c.lineTo(-20,-5);c.closePath();c.fill();c.stroke();c.beginPath();c.moveTo(0,-24);c.lineTo(2,12);c.lineTo(13,-3);c.strokeStyle="#ffffffaa";c.stroke();
 }else{
  c.beginPath();c.ellipse(0,0,shape==="shell"?28:22,shape==="shell"?12:18,0,0,Math.PI*2);c.fill();c.stroke();c.beginPath();c.ellipse(-7,-6,8,4,-.4,0,Math.PI*2);c.fillStyle="#ffffff99";c.fill();
 }
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("تعذر إنشاء صورة القذيفة.")),"image/png"));
}

/** Short content hash used to build collision-free IDs for uploaded projectiles (works for Arabic file names). */
async function hashFile(file){
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(globalThis.crypto?.subtle){
  const digest=new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes));
  return Array.from(digest.slice(0,4),b=>b.toString(16).padStart(2,"0")).join("");
 }
 let hash=2166136261;for(let i=0;i<bytes.length;i++){hash^=bytes[i];hash=Math.imul(hash,16777619);}
 return (hash>>>0).toString(16).padStart(8,"0");
}

const LOB_PRESETS=["explosive-shell","incendiary-shell","rocket","bomb","fireball","cannonball"];

export default function FxProjectileLibrary({asset,onSaved,draftMode=false,onDraftChange=()=>{},disabled=false}){
 const kind="projectile",attachmentKind=asset.type==="monster"?"monsterProjectile":"plantProjectile";
 const initial=asset.fxProfile?.profile?.projectileAttachment||{};
 const [library,setLibrary]=useState([]),[selectedId,setSelectedId]=useState(initial.assetId||asset.combat?.projectile?.id||""),[presetId,setPresetId]=useState(initial.presetId||"explosive-shell"),[libraryHeight,setLibraryHeight]=useState(720);
 const [projectileFrameCount,setProjectileFrameCount]=useState(1),[projectileRows,setProjectileRows]=useState(1),[projectileColumns,setProjectileColumns]=useState(1);
 const [pendingPreset,setPendingPreset]=useState(null),[pendingUrl,setPendingUrl]=useState("");
 const frameWidth=Math.max(1,Number(asset.atlasFrameConfig?.frameWidth||asset.atlasFrameConfig?.frame?.w||asset.atlasFrames?.[0]?.w||asset.frameWidth||asset.width/Math.max(1,Number(asset.columns)||1))||128);
 const frameHeight=Math.max(1,Number(asset.atlasFrameConfig?.frameHeight||asset.atlasFrameConfig?.frame?.h||asset.atlasFrames?.[0]?.h||asset.frameHeight||asset.height/Math.max(1,Number(asset.rows)||1))||128);
 const defaultAnchorX=asset.type==="monster"?(asset.flipX ? 0.74 : 0.26):(asset.flipX ? 0.26 : 0.74);
 const combat=asset.combat||{};
 const [projectileBaked,setProjectileBaked]=useState(Boolean(combat.projectileBaked));
 const [anchor,setAnchor]=useState(initial.anchor||{x:defaultAnchorX,y:.42}),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [pathPoints,setPathPoints]=useState(Array.isArray(combat.projectilePathPoints)&&combat.projectilePathPoints.length>=2?combat.projectilePathPoints:[{progress:0,x:0,y:0},{progress:.5,x:0,y:110},{progress:1,x:0,y:0}]);
 const [speed,setSpeed]=useState(Number.isFinite(Number(combat.projectileSpeed))?Number(combat.projectileSpeed):280),[collisionRadius,setCollisionRadius]=useState(Number(combat.projectileCollisionRadius)||22),[projectileSizePercent,setProjectileSizePercent]=useState(Math.max(25,Math.min(200,(Number.isFinite(Number(combat.projectileSizePercent))?Number(combat.projectileSizePercent):100)*(Number.isFinite(Number(initial.scale))?Number(initial.scale):1)))),[height,setHeight]=useState(Number(combat.projectileHeight)||0),[rotation,setRotation]=useState(Number(combat.projectileRotation)||0);
 const [rotationMode,setRotationMode]=useState(combat.projectileRotationMode||"auto"),[rotationOffset,setRotationOffset]=useState(Number(combat.projectileRotationOffset)||0),[rotationSmoothing,setRotationSmoothing]=useState(Number(combat.projectileRotationSmoothing??35)),[rotationKeyframes,setRotationKeyframes]=useState(combat.projectileRotationKeyframes||[{progress:0,angle:0},{progress:1,angle:0}]);
 const [launchX,setLaunchX]=useState((Number((initial.anchor||{x:defaultAnchorX}).x)-.5)*frameWidth),[launchY,setLaunchY]=useState((Number((initial.anchor||{y:.42}).y)-.5)*frameHeight),[playing,setPlaying]=useState(false);
 useEffect(()=>{
  const nextAttachment=asset.fxProfile?.profile?.projectileAttachment||{};
  const nextAnchor=nextAttachment.anchor||{x:defaultAnchorX,y:.42};
  const nextCombat=asset.combat||{};
  setSelectedId(nextAttachment.assetId||nextCombat.projectile?.id||"");
  setPresetId(nextAttachment.presetId||"explosive-shell");
  setAnchor(nextAnchor);
  setProjectileBaked(Boolean(nextCombat.projectileBaked));
  setPathPoints(Array.isArray(nextCombat.projectilePathPoints)&&nextCombat.projectilePathPoints.length>=2?nextCombat.projectilePathPoints:[{progress:0,x:0,y:0},{progress:.5,x:0,y:110},{progress:1,x:0,y:0}]);
  setSpeed(Number.isFinite(Number(nextCombat.projectileSpeed))?Number(nextCombat.projectileSpeed):280);
  setCollisionRadius(Number(nextCombat.projectileCollisionRadius)||22);
  setProjectileSizePercent(Math.max(25,Math.min(200,(Number.isFinite(Number(nextCombat.projectileSizePercent))?Number(nextCombat.projectileSizePercent):100)*(Number.isFinite(Number(nextAttachment.scale))?Number(nextAttachment.scale):1))));
  setHeight(Number(nextCombat.projectileHeight)||0);
  setRotation(Number(nextCombat.projectileRotation)||0);
  setRotationMode(nextCombat.projectileRotationMode||"auto");
  setRotationOffset(Number(nextCombat.projectileRotationOffset)||0);
  setRotationSmoothing(Number(nextCombat.projectileRotationSmoothing??35));
  setRotationKeyframes(nextCombat.projectileRotationKeyframes||[{progress:0,angle:0},{progress:1,angle:0}]);
  setLaunchX((Number(nextAnchor.x)-.5)*frameWidth);
  setLaunchY((Number(nextAnchor.y)-.5)*frameHeight);
 },[
  asset.id,asset.fxProfile?.profile?.projectileAttachment?.assetId,asset.fxProfile?.profile?.projectileAttachment?.presetId,
  asset.fxProfile?.profile?.projectileAttachment?.anchor?.x,asset.fxProfile?.profile?.projectileAttachment?.anchor?.y,
  asset.fxProfile?.profile?.projectileAttachment?.scale,asset.combat?.projectile?.id,asset.combat?.projectileBaked,
  asset.combat?.projectilePathPoints,asset.combat?.projectileSpeed,asset.combat?.projectileCollisionRadius,
  asset.combat?.projectileSizePercent,asset.combat?.projectileHeight,asset.combat?.projectileRotation,
  asset.combat?.projectileRotationMode,asset.combat?.projectileRotationOffset,asset.combat?.projectileRotationSmoothing,
  asset.combat?.projectileRotationKeyframes,defaultAnchorX,frameWidth,frameHeight
 ]);
 const imageUrl=asset.previewUrl||asset.path||"",projectilePrefix="fx-projectile-";
 const activeProjectile=library.find(item=>item.id===selectedId)||null;
 async function refresh(){const r=await fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"تعذر قراءة مكتبة القذائف.");const items=sortStudioAssetsByLibraryOrder((d.assets||[]).filter(item=>["projectile","plantProjectile","monsterProjectile"].includes(item.type)&&item.status!=="archived"));setLibrary(items);return items;}
 useEffect(()=>{let active=true;fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"تعذر قراءة مكتبة القذائف.");if(active)setLibrary(sortStudioAssetsByLibraryOrder((d.assets||[]).filter(item=>["projectile","plantProjectile","monsterProjectile"].includes(item.type)&&item.status!=="archived")));}).catch(error=>{if(active)setMessage(error.message||"تعذر قراءة مكتبة القذائف.");});return()=>{active=false;};},[kind]);
 // Selecting a template only PREVIEWS it. Nothing is uploaded or committed until "تطبيق القالب" is pressed.
 useEffect(()=>{
  if(!pendingPreset){
   // eslint-disable-next-line react-hooks/set-state-in-effect -- clear the prior object URL when the preview is dismissed
   setPendingUrl("");return;
  }
  let active=true,url="";
  makeProjectilePng(pendingPreset.shape,pendingPreset.color).then(blob=>{if(!active)return;url=URL.createObjectURL(blob);setPendingUrl(url);}).catch(()=>{});
  return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[pendingPreset]);
 async function uploadAsset(id,name,blob,grid={frameCount:1,rows:1,columns:1}){const form=new FormData();form.set("id",id);form.set("type",kind);form.set("name",name);form.set("file",blob,blob.name||"projectile.png");form.set("frameCount",String(grid.frameCount||1));form.set("rows",String(grid.rows||1));form.set("columns",String(grid.columns||1));const r=await fetch("/api/studio/assets",{method:"POST",credentials:"same-origin",body:form});const d=await r.json();if(!r.ok)throw new Error(d.error||"فشل حفظ القذيفة.");return d.asset;}
 /**
  * @param applyPresetDefaults true when the user just applied a NEW template (use its defaults);
  *        false when re-saving (anchor/scale/link) — then every value tuned in the editor is preserved.
  */
 async function saveLoadout(projectileRecord,presetKey,anchorValue,trajectory,applyPresetDefaults=false,forceSeparateProjectile=false){
  if(disabled)throw new Error("تحرير مكتبة القذائف معطل حالياً.");
  let latestAsset=asset;
  if(!draftMode){
   const latestResponse=await fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"});
   const latestData=await latestResponse.json().catch(()=>({}));
   if(!latestResponse.ok)throw new Error(latestData.error||"تعذر تحديث بيانات الشخصية قبل ربط القذيفة.");
   latestAsset=(latestData.assets||[]).find(item=>item.id===asset.id);
   if(!latestAsset)throw new Error("لم يتم العثور على أحدث نسخة من الشخصية في مكتبة Studio.");
   if(latestAsset.status==="archived")throw new Error("لا يمكن ربط قذيفة بشخصية مؤرشفة.");
  }
  const latestCombat=latestAsset.combat||{};
  const projectileId=projectileRecord.id;
  const effectivePresetKey=!applyPresetDefaults&&projectileRecord.projectileProfile?.presetId||presetKey;
  const selectedPreset=PRESETS.find(item=>item.id===effectivePresetKey)||PRESETS[0];
  const sameProjectile=initial.assetId===projectileId;
  const projectileEffects=!applyPresetDefaults&&Array.isArray(projectileRecord.projectileProfile?.effects)?projectileRecord.projectileProfile.effects:!applyPresetDefaults&&Array.isArray(projectileRecord.effects)?projectileRecord.effects:!applyPresetDefaults&&sameProjectile&&Array.isArray(initial.effects)?initial.effects:selectedPreset.effects;
  const uniqueEffects=[...new Set(Array.isArray(latestAsset.effects)?latestAsset.effects:[])];
  const characterEffects=uniqueEffects.slice(0,4);
  const lob=LOB_PRESETS.includes(effectivePresetKey);
  const impactType=["ice-shard","crystal","energy-bolt"].includes(effectivePresetKey)?"spark":["poison-orb","bubble","seed-shot"].includes(effectivePresetKey)?"splash":lob?"puff":"spark";
  const previous=latestAsset.fxProfile?.profile||{};
  const prevProjectile=projectileRecord.projectileProfile?.projectile||(sameProjectile?previous.projectile:null)||{};
  const defaults={
   scale:1,speed:lob?.48:.9,arc:lob?.34:.08,spin:["boomerang","shuriken"].includes(effectivePresetKey)?7:lob?3:0,
   trail:{enabled:true,rate:lob?34:18,color:selectedPreset.color,size:lob?[.025,.06]:[.012,.035],life:lob?[220,420]:[120,260],alpha:[.72,0]},
   impact:{enabled:true,type:impactType,count:lob?22:12,color:selectedPreset.color,size:lob?[.04,.11]:[.02,.06],life:lob?[260,560]:[150,320],speed:lob?1:.75}
  };
  // New template → its defaults win. Plain re-save → whatever the user already tuned wins.
  const pick=(own,fallback)=>applyPresetDefaults?fallback:(own??fallback);
  const mergeBlock=(own,fallback)=>applyPresetDefaults?{...(own||{}),...fallback}:{...fallback,...(own||{})};
  const profile={...previous,
   attack:{...(previous.attack||{}),preset:pick(previous.attack?.preset,lob?"lob":"shoot"),role:previous.attack?.role||"ranged"},
   projectile:{...prevProjectile,source:"sheet",scale:pick(prevProjectile.scale,defaults.scale),speed:pick(prevProjectile.speed,defaults.speed),arc:pick(prevProjectile.arc,defaults.arc),spin:pick(prevProjectile.spin,defaults.spin),
    trail:mergeBlock(prevProjectile.trail,defaults.trail),impact:mergeBlock(prevProjectile.impact,defaults.impact)},
   projectileAttachment:{assetId:projectileId,path:projectileRecord.path,previewUrl:projectileRecord.previewUrl||projectileRecord.path,flipX:projectileRecord.projectileProfile?.projectile?.flipX===true,frameCount:Math.max(1,Number(projectileRecord.frameCount)||1),rows:Math.max(1,Number(projectileRecord.rows)||1),columns:Math.max(1,Number(projectileRecord.columns)||1),presetId:effectivePresetKey,anchor:anchorValue,scale:1,effects:projectileEffects,kind:attachmentKind}};
  const requestedCombat={...latestCombat,mode:"projectile",projectile:{id:projectileId,path:projectileRecord.path,filename:projectileRecord.name||projectileRecord.id,managed:true,ownership:"shared",frameCount:Math.max(1,Number(projectileRecord.frameCount)||1),rows:Math.max(1,Number(projectileRecord.rows)||1),columns:Math.max(1,Number(projectileRecord.columns)||1)},projectileSpeed:trajectory.speed,projectileCollisionRadius:trajectory.collisionRadius,projectileSizePercent:trajectory.projectileSizePercent,projectileBaked:forceSeparateProjectile?false:projectileBaked,projectileHeight:trajectory.height,projectileRotation:trajectory.rotation,projectileRotationMode:trajectory.rotationMode,projectileRotationOffset:trajectory.rotationOffset,projectileRotationSmoothing:trajectory.rotationSmoothing,projectileRotationKeyframes:trajectory.rotationKeyframes,projectileTrajectoryType:"custom",projectilePathPoints:trajectory.points,projectileCurveX:0,projectileCurveY:trajectory.height,projectileLaunchOffsetX:0,projectileLaunchOffsetY:0,projectileTargetOffsetX:0,projectileTargetOffsetY:0};
  if(draftMode){
   const draft={projectileAssetId:projectileId,projectileAttachment:profile.projectileAttachment,fxProfile:{version:1,profile},projectileCombat:requestedCombat,effects:characterEffects};
   onDraftChange(draft);
   if(forceSeparateProjectile)setProjectileBaked(false);
   return {asset:{...asset,...draft},truncated:uniqueEffects.length>characterEffects.length};
  }
  const r=await fetch("/api/studio/assets",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id:asset.id,operation:"set-projectile-loadout",profile,effects:characterEffects,combat:requestedCombat,expectedRevision:latestAsset.revision||1})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"تعذر حفظ القذيفة وتأثيراتها.");
  onSaved?.(d.asset);
  if(forceSeparateProjectile)setProjectileBaked(false);
  return {asset:d.asset,truncated:uniqueEffects.length>characterEffects.length};
 }
 async function choosePreset(item){
  if(disabled||!item)return;
  setBusy(true);setMessage("");
  try{const items=await refresh();const id=projectilePrefix+item.id;let projectile=items.find(a=>[id,"fx-plant-"+item.id,"fx-monster-"+item.id].includes(a.id));if(!projectile)projectile=await uploadAsset(id,item.name,await makeProjectilePng(item.shape,item.color),{frameCount:1,rows:1,columns:1});
   setSelectedId(projectile.id);setPresetId(item.id);setPendingPreset(null);setFile(null);const result=await saveLoadout(projectile,item.id,anchor,{points:pathPoints,speed,collisionRadius,projectileSizePercent,height,rotation,rotationMode,rotationOffset,rotationSmoothing,rotationKeyframes,launchX,launchY},true,true);await refresh();setMessage("تم إنشاء القذيفة وربطها بالشخصية وحفظ تأثيراتها."+(result.truncated?" ملاحظة: يُحفظ أول 4 تأثيرات فقط لكل شخصية.":""));
  }catch(e){setMessage(e.message||"تعذر تطبيق القذيفة.");}finally{setBusy(false);}
 }
 async function uploadCustom(){if(disabled||!file)return;setBusy(true);setMessage("");try{
  const ascii=file.name.toLowerCase().replace(/\.[^.]+$/,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,30);
  const id=projectilePrefix+(ascii||"custom")+"-"+await hashFile(file);
  const existing=library.find(item=>item.id===id);
  if(!Number.isInteger(projectileFrameCount)||projectileFrameCount<1||projectileFrameCount>24||!Number.isInteger(projectileRows)||!Number.isInteger(projectileColumns)||projectileRows<1||projectileColumns<1||projectileRows*projectileColumns!==projectileFrameCount){setMessage("عدد الإطارات يجب أن يساوي الصفوف × الأعمدة، من 1 إلى 24.");return;}if(file.type==="image/gif"&&projectileFrameCount!==1){setMessage("يُستخدم GIF كإطار ثابت واحد؛ استخدم PNG أو WebP لشبكة إطارات متحركة.");return;}
   const projectile=existing||await uploadAsset(id,file.name,file,{frameCount:projectileFrameCount,rows:projectileRows,columns:projectileColumns});
  setSelectedId(projectile.id);setPendingPreset(null);await saveLoadout(projectile,presetId,anchor,{points:pathPoints,speed,collisionRadius,projectileSizePercent,height,rotation,rotationMode,rotationOffset,rotationSmoothing,rotationKeyframes,launchX,launchY},false,true);await refresh();setFile(null);setMessage("تم رفع القذيفة وربطها وحفظها.");
 }catch(e){setMessage(e.message||"تعذر رفع القذيفة.");}finally{setBusy(false);}}
 async function selectSavedProjectile(id){
  if(disabled)return;
  setSelectedId(id);setPendingPreset(null);setFile(null);
  if(!id)return;
  const saved=library.find(item=>item.id===id);
  if(!saved)return;
  const matchingPreset=PRESETS.find(item=>[projectilePrefix+item.id,"fx-plant-"+item.id,"fx-monster-"+item.id].includes(id));
  const savedPreset=saved.projectileProfile?.presetId||matchingPreset?.id||"custom-projectile";
  setPresetId(savedPreset);
  setProjectileFrameCount(Math.max(1,Number(saved.frameCount)||1));
  setProjectileRows(Math.max(1,Number(saved.rows)||1));
  setProjectileColumns(Math.max(1,Number(saved.columns)||1));
  setBusy(true);setMessage("");
  try{
    await saveLoadout(saved,savedPreset,anchor,{points:pathPoints,speed,collisionRadius,projectileSizePercent,height,rotation,rotationMode,rotationOffset,rotationSmoothing,rotationKeyframes,launchX,launchY},false,true);
    setMessage(`تم اختيار «${saved.name||saved.id}» وربطها بالشخصية وحفظ مؤثراتها. تم إظهار القذيفة المنفصلة.`);
  }catch(error){setMessage(error.message||"تعذر ربط القذيفة المحددة.");}
  finally{setBusy(false);}
}
 async function saveCurrent(){if(disabled||!selectedId)return;setBusy(true);setMessage("");try{const result=await saveLoadout(activeProjectile,presetId,anchor,{points:pathPoints,speed,collisionRadius,projectileSizePercent,height,rotation,rotationMode,rotationOffset,rotationSmoothing,rotationKeyframes,launchX,launchY},false);setMessage((projectileBaked?"تم حفظ ربط القذيفة وتأثيراتها؛ لن تظهر قذيفة منفصلة.":"تم حفظ القذيفة وموضع الإطلاق والمؤثرات مع الشخصية.")+(result.truncated?" ملاحظة: يُحفظ أول 4 تأثيرات فقط لكل شخصية.":""));}catch(e){setMessage(e.message||"تعذر الحفظ.");}finally{setBusy(false);}}
 return <section className="fx-projectile-panel fx-projectile-library" data-testid="fx-projectile-library" style={{"--fx-projectile-library-height":`${libraryHeight}px`}}>
  <fieldset disabled={disabled||busy} aria-label="إعدادات مكتبة القذائف" style={{display:"contents",border:0,margin:0,padding:0,minWidth:0,width:"100%"}}>
  <header className="fx-projectile-library-header">
   <div><small>PROJECTILE WORKSHOP</small><h2>مكتبة القذائف القابلة لإعادة الاستخدام</h2><p>اختر قذيفة لربطها مباشرة بهذه الشخصية، أو أضف قذيفة جديدة. تُحفظ القذائف ومؤثراتها كأصول مشتركة يمكن استخدامها مع النباتات والوحوش.</p></div>
   <div className="fx-projectile-library-count"><strong>{library.length}</strong><span>قذيفة محفوظة</span></div>
  </header>
  <div className="fx-projectile-library-height-control"><label htmlFor="fx-projectile-library-height">ارتفاع المكتبة</label><input id="fx-projectile-library-height" type="range" min="420" max="1100" step="20" value={libraryHeight} onChange={event=>setLibraryHeight(Number(event.target.value))} aria-label="تحديد ارتفاع مكتبة القذائف"/><output htmlFor="fx-projectile-library-height">{libraryHeight} px</output></div>

  <section className="fx-projectile-library-section" aria-label="القذائف المحفوظة">
   <div className="fx-projectile-library-section-heading"><div><h3>القذائف المحفوظة</h3><p>اضغط على بطاقة القذيفة لربطها بالشخصية فوراً.</p></div><span>{library.length} عنصر</span></div>
   {library.length>0?<div className="fx-projectile-library-grid" aria-label="القذائف المحفوظة">{library.map(projectile=><button type="button" key={projectile.id} disabled={busy} className={selectedId===projectile.id?"active":""} aria-pressed={selectedId===projectile.id} onClick={()=>selectSavedProjectile(projectile.id)}>
    <span className="fx-projectile-library-card-media"><StudioAssetThumbnail asset={projectile} src={projectile.previewUrl||projectile.path} alt={projectile.name||projectile.id} className="fx-projectile-library-thumb"/></span>
    <span className="fx-projectile-library-card-name">{projectile.name||projectile.id}</span>
    <span className="fx-projectile-library-card-status">{selectedId===projectile.id?"محددة لهذه الشخصية":"اختيار وربط القذيفة"}</span>
   </button>)}</div>:<div className="fx-projectile-library-empty">لا توجد قذائف محفوظة بعد. اختر قالباً أو ارفع صورة لإضافة أول قذيفة.</div>}
  </section>

  <section className="fx-projectile-library-section" aria-label="قوالب القذائف">
   <div className="fx-projectile-library-section-heading"><div><h3>قوالب جاهزة</h3><p>أنشئ قذيفة من قالب، ثم طبّقها على الشخصية.</p></div><span>{PRESETS.length} قالب</span></div>
   <div className="fx-projectile-presets">{PRESETS.map(p=>{const saved=library.find(item=>[projectilePrefix+p.id,"fx-plant-"+p.id,"fx-monster-"+p.id].includes(item.id));return <button type="button" key={p.id} disabled={busy} className={(pendingPreset?.id||presetId)===p.id?"active":""} onClick={()=>setPendingPreset(p)}>{saved?.previewUrl||saved?.path?<StudioAssetThumbnail asset={saved} src={saved.previewUrl||saved.path} alt="" decorative className="fx-projectile-preset-thumb"/>:<strong>{p.icon}</strong>}<span>{p.name}</span></button>;})}</div>
   {pendingPreset&&<div className="fx-projectile-library-pending"><div><strong>معاينة القالب: {pendingPreset.name}</strong><span>لم يتم إنشاء القذيفة أو حفظ أي تغيير بعد.</span></div>{pendingUrl&&<img className="fx-projectile-pending-preview" src={pendingUrl} alt={pendingPreset.name}/>}<div className="fx-projectile-library-pending-actions"><button type="button" disabled={busy} onClick={()=>choosePreset(pendingPreset)}>تطبيق القالب وربطه</button><button type="button" disabled={busy} onClick={()=>setPendingPreset(null)}>إلغاء</button></div></div>}
  </section>

  <section className="fx-projectile-library-section" aria-label="إضافة قذيفة">
   <div className="fx-projectile-library-section-heading"><div><h3>إضافة قذيفة جديدة</h3><p>ارفع صورة PNG أو WebP أو GIF؛ يمكن إضافة Sprite Sheet متعدد الإطارات.</p></div></div>
   <div className="fx-projectile-library-upload">
    <label className="fx-projectile-library-file">صورة القذيفة<input type="file" accept="image/png,image/webp,image/gif" onChange={e=>{setFile(e.target.files?.[0]||null);setProjectileFrameCount(1);setProjectileRows(1);setProjectileColumns(1);}}/></label>
    {file&&<div className="fx-projectile-grid" aria-label="إعداد إطارات القذيفة"><label>عدد الإطارات<input type="number" min="1" max="24" value={projectileFrameCount} onChange={event=>setProjectileFrameCount(Number(event.target.value))}/></label><label>الصفوف<input type="number" min="1" max="24" value={projectileRows} onChange={event=>setProjectileRows(Number(event.target.value))}/></label><label>الأعمدة<input type="number" min="1" max="24" value={projectileColumns} onChange={event=>setProjectileColumns(Number(event.target.value))}/></label><small>يجب أن يساوي عدد الإطارات حاصل ضرب الصفوف والأعمدة.</small></div>}
    <button type="button" className="fx-projectile-library-upload-button" disabled={busy||!file} onClick={uploadCustom}>{busy?"جارٍ الرفع والربط…":"رفع القذيفة وربطها"}</button>
   </div>
   <p className="fx-projectile-library-note">يُستخدم GIF كصورة ثابتة (الإطار الأول). للحركة استخدم PNG أو WebP على هيئة Sprite Sheet.</p>
  </section>

  {activeProjectile&&<>
   <section className="fx-projectile-library-section fx-projectile-library-active" aria-label="القذيفة المرتبطة">
    <div className="fx-projectile-library-section-heading"><div><h3>القذيفة المرتبطة بالشخصية</h3><p>تفاصيل القذيفة ومؤثراتها المحفوظة.</p></div><span className="fx-projectile-library-linked">مرتبطة</span></div>
    <div className="fx-projectile-selected">
     <div className="fx-projectile-selected-head"><StudioAssetThumbnail asset={activeProjectile} src={activeProjectile.previewUrl||activeProjectile.path} alt={activeProjectile.name||activeProjectile.id} className="fx-projectile-selected-image"/><div><strong>{activeProjectile.name||activeProjectile.id}</strong><small>قذيفة مشتركة · {activeProjectile.id}</small></div></div>
     {["fire","hit"].map(trigger=>{const effects=[...new Set([...(activeProjectile.projectileProfile?.effects||[]),...(activeProjectile.effects||[])])].filter(id=>getEffect(id)?.trigger===trigger);return effects.length?<div className="fx-projectile-effect-group" key={trigger}><b>{trigger==="fire"?"مؤثرات الإطلاق":"مؤثرات الإصابة"}</b><div>{effects.map(id=><span key={id}>{getEffect(id)?.nameAr||id}</span>)}</div></div>:null;})}
    </div>
    <label className="fx-projectile-baked"><input type="checkbox" checked={projectileBaked} onChange={event=>setProjectileBaked(event.target.checked)}/> القذيفة مرسومة مسبقاً داخل إطارات الشخصية</label><small>فعّل هذا الخيار إذا كانت القذيفة ظاهرة بالفعل داخل صور أطلس الشخصية.</small>
    {projectileBaked?<div className="fx-projectile-baked-note">لن يرسم المحرك قذيفة ثانية أثناء المعركة. سيبقى أصل القذيفة وتأثيراته المشتركة محفوظة.</div>:<section className="fx-atlas-trajectory"><h3>ضبط مسار القذيفة داخل اللعبة</h3>
     <ProjectileTrajectoryEditor imageUrl={activeProjectile.previewUrl||activeProjectile.path} plantUrl={imageUrl} frameCount={Math.max(1,Number(activeProjectile.frameCount)||1)} rows={Math.max(1,Number(activeProjectile.rows)||1)} columns={Math.max(1,Number(activeProjectile.columns)||1)} plantFrameCount={Math.max(1,Number(asset.frameCount)||Number(asset.rows||1)*Number(asset.columns||1))} plantRows={Math.max(1,Number(asset.rows)||1)} plantColumns={Math.max(1,Number(asset.columns)||1)} plantSizePercent={Number(asset.combat?.sizePercent)||100} characterLabel={asset.type==="monster"?"الوحش":"النبتة"} targetLabel={asset.type==="monster"?"النبتة":"الوحش"} direction={asset.type==="monster"?(asset.flipX?"left-to-right":"right-to-left"):(asset.flipX?"right-to-left":"left-to-right")} points={pathPoints} setPoints={setPathPoints} plantFps={Number(asset.fps)||8} speed={speed} setSpeed={setSpeed} collisionRadius={collisionRadius} setCollisionRadius={setCollisionRadius} projectileSizePercent={projectileSizePercent} setProjectileSizePercent={setProjectileSizePercent} height={height} setHeight={setHeight} rotation={rotation} setRotation={setRotation} rotationMode={rotationMode} setRotationMode={setRotationMode} rotationOffset={rotationOffset} setRotationOffset={setRotationOffset} rotationSmoothing={rotationSmoothing} setRotationSmoothing={setRotationSmoothing} rotationKeyframes={rotationKeyframes} setRotationKeyframes={setRotationKeyframes} launchX={launchX} setLaunchX={value=>{setLaunchX(value);setAnchor(current=>({...current,x:Math.max(0,Math.min(1,.5+Number(value||0)/frameWidth))}));}} launchY={launchY} setLaunchY={value=>{setLaunchY(value);setAnchor(current=>({...current,y:Math.max(0,Math.min(1,.5+Number(value||0)/frameHeight))}));}} playing={playing} setPlaying={setPlaying} disabled={disabled||busy}/>
    </section>}
    <button className="fx-projectile-save" type="button" disabled={busy||!selectedId||!activeProjectile} onClick={saveCurrent}>{busy?"جارٍ الحفظ…":projectileBaked?"حفظ ربط القذيفة وتأثيراتها":"حفظ القذيفة ومسارها مع الشخصية"}</button>
   </section>
  </>}
  {message&&<p className="fx-projectile-message" role="status">{message}</p>}
  <p className="fx-projectile-library-footnote">القذيفة أصل مشترك بين النباتات والوحوش؛ حذف الشخصية لا يحذف القذيفة أو تأثيراتها.</p>
  </fieldset>
 </section>;
}
