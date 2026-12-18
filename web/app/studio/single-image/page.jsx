"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import StudioAssetThumbnail from "../../components/StudioAssetThumbnail.jsx";
import AtlasAnimationPreview from "../../fx-studio/AtlasImportAnimationPreview.jsx";
import UnifiedMonsterCombatEditor from "../../fx-studio/UnifiedMonsterCombatEditor.jsx";
import FxProjectileLibrary from "../../fx-studio/FxProjectileLibrary.jsx";
import {drawStudioAtlasThumbnailFrame} from "../../../game/studio/atlasPreview.mjs";
import {createFullSpriteMotionController,getFullSpriteMotionDefaults} from "../../../game/studio/fullSpriteMotion.mjs";
import {normalizeMonsterBehavior} from "../../../game/studio/monsterEventRuntime.mjs";
import MonsterBehaviorEditor from "./MonsterBehaviorEditor.jsx";
import MonsterTestArena from "./MonsterTestArena.jsx";
import {createSingleImageMonsterProfile,SINGLE_IMAGE_MONSTER_STATES,SINGLE_IMAGE_MONSTER_TEMPLATES} from "../../../game/studio/singleImageMonsterProfile.mjs";
import {createMonsterStatusEffectProfile,MONSTER_STATUS_EFFECT_DEFINITIONS} from "../../../game/studio/monsterStatusEffects.mjs";
import MonsterStatusEffectsEditor,{MonsterStatusEffectButtons} from "./MonsterStatusEffectsEditor.jsx";
import "./single-image.css";
const STATUS_LABELS={land:"هبوط",burn:"حرق",freeze:"تجمّد","electric-shock":"صعق كهربائي",poison:"تسمّم","stun-stars":"ذهول",attack:"هجوم",hit:"إصابة",death:"موت",explosion:"انفجار"};
const EMPTY_PROFILE=createSingleImageMonsterProfile();
const DEFAULT_MONSTER={baseArchetype:"standard",hpMultiplier:1,speedMultiplier:1,damageMultiplier:1,attackIntervalMultiplier:1,widthScale:1,heightScale:1,spawnWeight:0,firstWave:1};
const animationProfile={idle:{startFrame:0,endFrame:0,fps:1,loop:true},move:{startFrame:0,endFrame:0,fps:1,loop:true},attack:{startFrame:0,endFrame:0,fps:1,loop:false}};
const MOTION_STATE_UI={
 burn:{motion:"burn",toggle:"hurt",label:"الحرق",fields:[["duration","مدة الحركة (ms)",0,3000,20],["sway","اهتزاز الدوران",0,40,1],["bob","اهتزاز عمودي",0,.1,.002],["speed","سرعة الوميض",0,24,.1]]},
 freeze:{motion:"freeze",toggle:"hurt",label:"التجمّد",fields:[["duration","مدة التجمّد (ms)",0,3000,20],["sway","ارتعاش خفيف",0,8,.1],["intensity","شدة الارتعاش",0,2.5,.05]]},
 poison:{motion:"poison",toggle:"hurt",label:"التسمّم",fields:[["duration","مدة الحركة (ms)",0,3000,20],["sway","تأرجح الجسم",0,40,1],["speed","سرعة التأرجح",0,20,.1]]},
 "electric-shock":{motion:"electric-shock",toggle:"hurt",label:"الصعق الكهربائي",fields:[["duration","مدة الصعق (ms)",0,3000,20],["sway","شدة الاهتزاز",0,40,1],["speed","سرعة النبض",0,24,.1]]},
 "stun-stars":{motion:"stun-stars",toggle:"hurt",label:"الذهول",fields:[["duration","مدة الذهول (ms)",0,3000,20],["sway","زاوية التمايل",0,40,1],["speed","سرعة التمايل",0,20,.1]]},
 land:{motion:"land",toggle:"hurt",label:"الهبوط",fields:[["duration","مدة الهبوط (ms)",0,3000,20],["squashX","التمدد الأفقي",0,.6,.01],["squashY","الانضغاط الرأسي",0,.6,.01]]},
 explosion:{motion:"explosion",toggle:"hurt",label:"الانفجار",fields:[["duration","مدة الانفجار (ms)",0,3000,20],["pop","قوة التمدد",0,.8,.01],["drop","هبوط الجسم",0,100,1],["fall","زاوية الدوران",0,180,1]]},
 idle:{motion:"idle",toggle:"idle",label:"الخمول",fields:[["breath","تنفّس الجسم",0,.12,.002],["sway","تأرجح الجسم",0,15,.5],["bob","ارتفاع التمايل",0,.08,.001],["speed","سرعة الإيقاع",0,4,.1]]},
 walk:{motion:"walk",toggle:"locomotion",label:"المشي",fields:[["breath","تنفّس الجسم",0,.12,.002],["sway","تأرجح الجسم",0,18,.5],["bob","ارتفاع الخطوة",0,.12,.002],["lean","ميل الجسم للأمام",0,30,.5],["speed","سرعة الخطوات",0,20,.1]]},
 run:{motion:"run",toggle:"locomotion",label:"الركض",fields:[["breath","تنفّس الجسم",0,.15,.002],["sway","تأرجح الجسم",0,22,.5],["bob","ارتفاع الخطوة",0,.16,.002],["lean","ميل الجسم للأمام",0,35,.5],["speed","سرعة الركض",0,24,.1]]},
 jump:{motion:"jump",toggle:"jump",label:"القفز",fields:[["duration","مدة القفزة (ms)",0,3000,20],["height","ارتفاع القفزة",0,200,1],["squashX","تمدد أفقي",0,.5,.01],["squashY","انضغاط رأسي",0,.5,.01]]},
 attack:{motion:"attack",toggle:"attack",label:"الهجوم",fields:[["duration","مدة الهجوم (ms)",0,3000,20],["windup","مرحلة الاستعداد",0,1,.01],["strike","مدة الضربة",0,1,.01],["recover","مرحلة التعافي",0,1,.01],["lean","اندفاع الجسم",0,60,1],["squashX","التمدد الأفقي",0,.6,.01],["squashY","الانضغاط الرأسي",0,.6,.01]]},
 hit:{motion:"hurt",toggle:"hurt",label:"الإصابة",fields:[["duration","مدة رد الفعل (ms)",0,3000,20],["recoil","قوة الارتداد",0,40,1],["tilt","زاوية الميل",0,60,1],["squashX","التمدد الأفقي",0,.6,.01],["squashY","الانضغاط الرأسي",0,.6,.01]]},
 death:{motion:"death",toggle:"death",label:"الموت",fields:[["duration","مدة السقوط (ms)",0,3000,20],["fall","زاوية السقوط",0,180,1],["drop","هبوط الجسم",0,100,1],["squash","الانضغاط النهائي",0,.8,.01]]},
 spawn:{motion:"spawn",toggle:"spawn",label:"الظهور",fields:[["duration","مدة الظهور (ms)",0,3000,20],["pop","قوة الظهور",0,.8,.01]]}
};
async function fetchWithXhrFallback(url,options={}){
 try{return await fetch(url,options);}catch(error){
  if(!(error instanceof TypeError))throw error;
  return await new Promise((resolve,reject)=>{
   const xhr=new XMLHttpRequest();xhr.open(options.method||"GET",url,true);xhr.withCredentials=true;
   if(options.headers)for(const [key,value] of Object.entries(options.headers))xhr.setRequestHeader(key,value);
   xhr.onload=()=>{const text=xhr.responseText;resolve({ok:xhr.status>=200&&xhr.status<300,status:xhr.status,json:async()=>{try{return JSON.parse(text);}catch{return {error:text||"استجابة الخادم ليست JSON صالحاً."};}}});};
   xhr.onerror=()=>reject(new Error("تعذر الاتصال بخادم الاستديو. تحقق من اتصال الشبكة، وأوقف مؤقتاً إضافات المتصفح التي تعدّل طلبات الشبكة ثم أعد المحاولة."));
   xhr.onabort=()=>reject(new Error("تم إلغاء رفع ملفات الوحش قبل اكتماله."));
   xhr.send(options.body??null);
  });
 }
}
const motionDefaults=getFullSpriteMotionDefaults("monster");
function motionEditorFor(state){return MOTION_STATE_UI[state]||{motion:"hurt",toggle:"hurt",label:STATUS_LABELS[state]||state,fields:MOTION_STATE_UI.hit.fields};}
function StateMotionControls({state,profile,stateDefinitions,onToggle,onChange}){
 const baseConfig=motionEditorFor(state),config={...baseConfig,label:stateDefinitions.find(item=>item.id===state)?.label||baseConfig.label},defaults=motionDefaults[config.motion]||motionDefaults.idle,overrides=profile.stateMotionOverrides?.[state]||profile.motionOverrides?.[config.motion]||{};
 return <section className="single-card single-state-controls" aria-live="polite">
  <div className="single-section-head"><div><small>LIVE STATE CONTROLS</small><h3>إعدادات حالة: {config.label}</h3></div><span>تتغير حسب وضع المعاينة</span></div>
  <p className="single-note">هذه الإعدادات تخص الحالة المحددة فقط، وتحفظ مع الوحش وتُستخدم في معاينة الاستديو ومحرك المعركة.</p>
  <label className="single-state-enable"><input type="checkbox" checked={state==="jump"?profile.jump:profile.states?.[state]!==false} onChange={event=>onToggle(state,event.target.checked)}/> تفعيل حركة {config.label}</label>
  <div className="single-grid">{config.fields.map(([field,label,min,max,step])=>{const value=Number(overrides[field]??defaults[field]??0);return <label key={field}>{label}<b>{value}</b><input type="range" min={min} max={max} step={step} value={value} onChange={event=>onChange(state,config.motion,field,event.target.value)}/></label>;})}</div>
  <label>قوة تأثير هذه الحركة <b>{Number(overrides.intensity??profile.intensity).toFixed(2)}</b><input type="range" min="0" max="2.5" step=".05" value={overrides.intensity??profile.intensity} onChange={event=>onChange(state,config.motion,"intensity",event.target.value)}/></label>
 </section>;
}
function MotionPreview({src,statusSources,profile,stateDefinitions,selectedState,onStateChange,flipX,onFlip,statusPreview,previewMode,previewControls,assetId,spriteSheet=false,rows=1,columns=1,frameCount=1,atlasFormat="",atlasFrames=[],busy=false}) {
 const imageRef=useRef(null);const controllerRef=useRef(null);const selectedStateRef=useRef(selectedState);const flipXRef=useRef(flipX);const effectHostRef=useRef(null);const effectGameRef=useRef(null);const effectSpriteRef=useRef(null);const effectFxRef=useRef(null);const [effectReady,setEffectReady]=useState(0);const effectBaseRef=useRef(null);const rawPreviewSrc=statusSources?.[selectedState]||src;const hasPackedAtlasFrames=Boolean(atlasFormat&&Array.isArray(atlasFrames)&&atlasFrames.length>0);const firstAtlasFrameKey=hasPackedAtlasFrames?JSON.stringify(atlasFrames[0]):"";const cropBaseSheet=Boolean(rawPreviewSrc===src&&(hasPackedAtlasFrames||(spriteSheet&&(Number(frameCount)>1||Number(rows)*Number(columns)>1))));const [firstFrameResult,setFirstFrameResult]=useState({source:"",data:""});const firstFrameSrc=firstFrameResult.source===rawPreviewSrc?firstFrameResult.data:"";const previewSrc=cropBaseSheet?(firstFrameSrc||rawPreviewSrc):rawPreviewSrc;
 useEffect(()=>{const controller=createFullSpriteMotionController({archetype:"monster",profile:{enabled:profile.enabled,intensity:profile.intensity,speed:profile.speed,idle:profile.idle,locomotion:profile.locomotion,attack:profile.attack,hurt:profile.hurt,death:profile.death,spawn:profile.spawn,jump:profile.jump},overrides:profile.motionOverrides||{}});controllerRef.current=controller;let frame=0,last=0,active=true;
 const tick=(now)=>{if(!active)return;const delta=last?Math.min(50,now-last):16;last=now;const activeState=selectedStateRef.current;const next={x:0,y:0,rotation:0,sx:1,sy:1,alpha:1,...(controller.update(delta,{motionOverride:profile.stateMotionOverrides?.[activeState],enabled:profile.states?.[activeState]!==false})||{})};if(imageRef.current){const sprite=effectSpriteRef.current,host=effectHostRef.current;let effectX=0,effectY=0,effectSx=1,effectSy=1,effectRotation=0,effectAlpha=1;if(sprite?.active&&host){const hostRect=host.getBoundingClientRect(),baseWidth=Math.max(1,imageRef.current.offsetWidth),baseHeight=Math.max(1,imageRef.current.offsetHeight),angle=Number(next.rotation)||0,radians=angle*Math.PI/180,originOffset=baseHeight*.22,baseX=hostRect.width/2+Number(next.x||0)+Math.sin(radians)*originOffset*Math.abs(next.sy||1),baseY=hostRect.height/2+Number(next.y||0)+originOffset-Math.cos(radians)*originOffset*Math.abs(next.sy||1),baseScaleX=baseWidth*Math.max(.001,Math.abs(next.sx||1))/Math.max(1,sprite.frame.realWidth),baseScaleY=baseHeight*Math.max(.001,Math.abs(next.sy||1))/Math.max(1,sprite.frame.realHeight),baseAlpha=1,previous=effectBaseRef.current;if(!previous){sprite.setPosition(baseX,baseY).setScale(baseScaleX,baseScaleY).setAngle(angle).setFlipX(Boolean(flipXRef.current)).setAlpha(baseAlpha);}else{sprite.x+=baseX-previous.x;sprite.y+=baseY-previous.y;sprite.scaleX*=baseScaleX/previous.scaleX;sprite.scaleY*=baseScaleY/previous.scaleY;sprite.angle+=angle-previous.angle;sprite.alpha*=baseAlpha/previous.alpha;sprite.setFlipX(Boolean(flipXRef.current));}effectBaseRef.current={x:baseX,y:baseY,scaleX:baseScaleX,scaleY:baseScaleY,angle,alpha:baseAlpha};effectX=sprite.x-baseX;effectY=sprite.y-baseY;effectSx=sprite.scaleX/baseScaleX;effectSy=sprite.scaleY/baseScaleY;effectRotation=sprite.angle-angle;effectAlpha=sprite.alpha/baseAlpha;}imageRef.current.style.transform="translate("+(Number(next.x||0)+effectX)+"px,"+(Number(next.y||0)+effectY)+"px) rotate("+(Number(next.rotation||0)+effectRotation)+"deg) scale("+(next.sx*(flipXRef.current?-1:1)*effectSx)+","+(next.sy*effectSy)+")";imageRef.current.style.opacity=String(next.alpha*effectAlpha);}frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
 return()=>{active=false;cancelAnimationFrame(frame);controller.destroy();controllerRef.current=null;};
 },[profile.enabled,profile.intensity,profile.speed,profile.idle,profile.locomotion,profile.attack,profile.hurt,profile.death,profile.spawn,profile.jump,profile.motionOverrides,profile.stateMotionOverrides,profile.states]);
 useEffect(()=>{
  let active=true;
  if(!cropBaseSheet||!rawPreviewSrc)return()=>{active=false;};
  const image=new window.Image();
  image.onload=()=>{
   if(!active)return;
   const canvas=document.createElement("canvas");
   const context=canvas.getContext("2d");
   if(!context)return;
   if(firstAtlasFrameKey){
    const firstAtlasFrame=JSON.parse(firstAtlasFrameKey);
    if(!drawStudioAtlasThumbnailFrame(context,image,firstAtlasFrame,{width:512,height:512}))return;
   }else{
    const gridColumns=Math.max(1,Math.floor(Number(columns)||1));
    const gridRows=Math.max(1,Math.floor(Number(rows)||1));
    const frameWidth=Math.floor(image.naturalWidth/gridColumns);
    const frameHeight=Math.floor(image.naturalHeight/gridRows);
    if(frameWidth<1||frameHeight<1)return;
    canvas.width=frameWidth;canvas.height=frameHeight;
    context.imageSmoothingEnabled=false;
    context.drawImage(image,0,0,frameWidth,frameHeight,0,0,frameWidth,frameHeight);
   }
   setFirstFrameResult({source:rawPreviewSrc,data:canvas.toDataURL("image/png")});
  };
  image.src=rawPreviewSrc;
  return()=>{active=false;image.onload=null;image.onerror=null;};
 },[rawPreviewSrc,cropBaseSheet,rows,columns,firstAtlasFrameKey]);
 useEffect(()=>{
  const host=effectHostRef.current;if(!host)return;
  let active=true,game=null;
  (async()=>{
   try{
    // Phaser and its uploaded PVZ adapter touch browser globals during module evaluation.
    // Load both only after this client component has mounted in the browser.
    const [PhaserModule,pvzModule]=await Promise.all([
     import("phaser"),
     import("../../../game/vfx/effects/PVZStatusEffects.mjs")
    ]);
    if(!active)return;
    const Phaser=PhaserModule.default||PhaserModule;
    const PVZStatusEffects=pvzModule.PVZStatusEffects;
    class MonsterEffectOverlayScene extends Phaser.Scene {
     constructor(){super({key:"single-image-monster-effect-overlay"});}
     preload(){if(previewSrc)this.load.image("single-image-monster-effect-sprite",previewSrc);}
     create(){
      PVZStatusEffects.init(this);
      let sprite;
      if(this.textures.exists("single-image-monster-effect-sprite"))sprite=this.add.image(160,135,"single-image-monster-effect-sprite").setOrigin(.5,.5);
      else{const g=this.add.graphics();g.fillStyle(0x79bd55,1);g.fillRoundedRect(112,60,96,150,28);g.generateTexture("single-image-monster-effect-placeholder",96,150);g.destroy();sprite=this.add.image(160,135,"single-image-monster-effect-placeholder").setOrigin(.5,.5);}
      sprite.setAlpha(0);
      effectSpriteRef.current=sprite;
      effectBaseRef.current=null;
      sprite.setVisible(false);
      effectFxRef.current=PVZStatusEffects.attach(this,sprite);
      if(active)setEffectReady(value=>value+1);
     }
    }
    game=new Phaser.Game({type:Phaser.AUTO,width:320,height:270,parent:host,transparent:true,backgroundColor:"rgba(0,0,0,0)",banner:false,audio:{noAudio:true},scale:{mode:Phaser.Scale.RESIZE},scene:[MonsterEffectOverlayScene]});
    effectGameRef.current=game;
   }catch(error){
    if(active)console.error("تعذر تحميل معاينة تأثيرات الوحش:",error);
   }
  })();
  return()=>{active=false;effectFxRef.current?.destroy?.();effectFxRef.current=null;effectSpriteRef.current=null;effectBaseRef.current=null;game?.destroy(true);if(effectGameRef.current===game)effectGameRef.current=null;};
 },[previewSrc]);
 useEffect(()=>{
  const fx=effectFxRef.current,sprite=effectSpriteRef.current;
  if(!fx)return;
  fx.clear();
  if(previewMode!=="effect"||!sprite?.active||!statusPreview?.token||!statusPreview.id||statusPreview.assetId!==assetId)return;
  fx.add(statusPreview.id,{statusDurationMs:statusPreview.config?.durationMs,visual:statusPreview.config?.visual,src:{x:Math.max(0,sprite.x-150),y:sprite.y}});
 },[statusPreview?.token,effectReady,previewSrc,statusPreview?.assetId,assetId,previewMode]);
 useEffect(()=>{selectedStateRef.current=selectedState;const state=selectedState==="hit"?"hurt":/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(selectedState)&&selectedState.length<=48?selectedState:"idle";controllerRef.current?.setState(state);},[selectedState]);
 useEffect(()=>{flipXRef.current=flipX;if(imageRef.current)imageRef.current.style.transform="scaleX("+(flipX?-1:1)+")";},[flipX]);

 return <><div className="sim-stage"><div className="sim-grid"/>{previewSrc?<img key={previewSrc} ref={imageRef} src={previewSrc} alt="معاينة حالة الوحش" style={{transform:"scaleX("+(flipX?-1:1)+")",opacity:1}}/>:<div className="sim-empty">ارفع صورة الوحش لبدء المعاينة</div>}<div ref={effectHostRef} className="sim-effect-overlay" aria-hidden="true"/>{previewControls}</div></>;
}
function AtlasImportedMonsterEditor({asset,assets,onSaved,readOnly}) {
 const combatEditors=<>
  <FxProjectileLibrary key={asset.id+":"+(asset.revision||1)+":projectiles"} asset={asset}/>
  <UnifiedMonsterCombatEditor key={asset.id+":"+(asset.revision||1)+":unified-combat"} asset={asset} assets={assets} onSaved={onSaved} disabled={readOnly}/>
 </>;
 return <div className="single-atlas-monster-editor">
  <AtlasAnimationPreview
   key={asset.id+":"+(asset.revision||1)+":atlas"}
   asset={asset}
   onSaved={onSaved}
   audioFiles={Array.isArray(asset.atlasAudio)?asset.atlasAudio:[]}
   belowFrameLibrary={combatEditors}
  />
 </div>;
}
export default function SingleImageStudioPage(){
 const [checking,setChecking]=useState(true),[authenticated,setAuthenticated]=useState(false),[token,setToken]=useState(""),[storage,setStorage]=useState("");
 const [assets,setAssets]=useState([]),[selectedId,setSelectedId]=useState(""),[id,setId]=useState(""),[name,setName]=useState("");
 const [baseFile,setBaseFile]=useState(null),[projectileFile,setProjectileFile]=useState(null),[behavior,setBehavior]=useState("melee");
 const [statusFiles,setStatusFiles]=useState({}),[removedStates,setRemovedStates]=useState([]),[customStates,setCustomStates]=useState([]),[newStateId,setNewStateId]=useState(""),[newStateLabel,setNewStateLabel]=useState(""),[removeProjectile,setRemoveProjectile]=useState(false),[profile,setProfile]=useState(EMPTY_PROFILE),[monsterProfile,setMonsterProfile]=useState(DEFAULT_MONSTER),[monsterStatusEffects,setMonsterStatusEffects]=useState(()=>createMonsterStatusEffectProfile());
 const [hp,setHp]=useState(150),[damage,setDamage]=useState(30),[cooldown,setCooldown]=useState(1800),[projectileSettings,setProjectileSettings]=useState({range:500,speed:460,collisionRadius:22,sizePercent:100,height:110,launchX:0,launchY:0,targetX:0,targetY:0,curveX:0,curveY:110,trajectory:"straight",rotation:0});
 const [previewState,setPreviewState]=useState("idle"),[flipX,setFlipX]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[search,setSearch]=useState("");
 const [statusPreview,setStatusPreview]=useState({assetId:"",id:null,config:null,token:0});
 const [previewMode,setPreviewMode]=useState("state");
 const [selectedEffectId,setSelectedEffectId]=useState(MONSTER_STATUS_EFFECT_DEFINITIONS[0]?.id||"electric");
 const previewStatusEffect=useCallback((id,config)=>{setSelectedEffectId(id);setPreviewMode("effect");setStatusPreview(current=>({assetId:selectedId,id,config,token:current.token+1}));},[selectedId]);
 const [audioAssets,setAudioAssets]=useState([]),[projectileAssets,setProjectileAssets]=useState([]),[monsterBehavior,setMonsterBehavior]=useState({version:2,attacks:[{id:"primary",label:"الهجوم الأساسي",kind:"melee",enabled:true,cooldownMs:1800}],events:{}});
 const basePreview=useMemo(()=>baseFile?URL.createObjectURL(baseFile):"",[baseFile]);
 const refresh=useCallback(async(preferred="")=>{const response=await fetchWithXhrFallback("/api/studio/assets",{cache:"no-store",credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر تحميل مكتبة الوحوش.");const list=(data.assets||[]).filter(a=>a.type==="monster"&&a.status!=="archived");setAssets(list);setAudioAssets((data.assets||[]).filter(a=>a.type==="audio"&&a.status!=="archived"));setProjectileAssets((data.assets||[]).filter(a=>a.type==="monsterProjectile"&&a.status!=="archived"));setSelectedId(current=>{const next=preferred||current;return list.some(a=>a.id===next)?next:"";});return list;},[]);
 useEffect(()=>()=>{if(basePreview)URL.revokeObjectURL(basePreview);},[basePreview]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- open the requested monster from the main Studio library
 useEffect(()=>{const requested=new URLSearchParams(window.location.search).get("asset");if(requested)setSelectedId(requested);},[]);
 useEffect(()=>{let active=true;(async()=>{try{const r=await fetch("/api/studio/session",{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error();if(!active)return;const session=await r.json();setStorage(session.storage||"");setAuthenticated(true);await refresh();}catch{if(active)setAuthenticated(false);}finally{if(active)setChecking(false);}})();return()=>{active=false;};},[refresh]);
 const selected=assets.find(a=>a.id===selectedId)||null;
 const isAtlasImportedMonster=Boolean(selected?.type==="monster"&&selected.atlasFormat&&selected.atlasFrameConfig&&selected.atlasAnimations&&typeof selected.atlasAnimations==="object");
 const stateDefinitions=useMemo(()=>[...SINGLE_IMAGE_MONSTER_STATES.map(state=>({id:state,label:STATUS_LABELS[state]||state})),...customStates.filter(state=>!SINGLE_IMAGE_MONSTER_STATES.includes(state.id))],[customStates]);
 const statusSources=useMemo(()=>Object.fromEntries([...new Set([...SINGLE_IMAGE_MONSTER_STATES,...Object.keys(selected?.stateAnimations||{}),...customStates.map(state=>state.id)])].filter(state=>!removedStates.includes(state)).map(state=>[state,statusFiles[state]?URL.createObjectURL(statusFiles[state]):selected?.stateAnimations?.[state]?.previewUrl||selected?.stateAnimations?.[state]?.path||""]).filter(([,src])=>Boolean(src))),[statusFiles,removedStates,selected,customStates]);
 const projectilePreview=useMemo(()=>projectileFile?URL.createObjectURL(projectileFile):selected?.combat?.projectile?.previewUrl||selected?.combat?.projectile?.path||"",[projectileFile,selected]);
 useEffect(()=>()=>{for(const src of Object.values(statusSources))if(src.startsWith("blob:"))URL.revokeObjectURL(src);},[statusSources]);
 useEffect(()=>()=>{if(projectilePreview.startsWith("blob:"))URL.revokeObjectURL(projectilePreview);},[projectilePreview]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate the editor when the selected library record changes
 useEffect(()=>{if(!selected)return;setId(selected.id);setName(selected.name||selected.id);setProfile(createSingleImageMonsterProfile(selected.singleImageProfile||{}));setFlipX(Boolean(selected.flipX));setMonsterBehavior(normalizeMonsterBehavior(selected.monsterProductionProfile?.behavior||selected.monsterBehavior||{}).behavior);setMonsterProfile({...DEFAULT_MONSTER,...(selected.monsterProfile||{})});setMonsterStatusEffects(createMonsterStatusEffectProfile(selected.monsterStatusEffects||{}));setHp(selected.combat?.hp||150);setDamage(selected.combat?.damage||30);setCooldown(selected.combat?.cooldownMs||1800);setBehavior(selected.combat?.mode||"melee");setStatusFiles({});setRemovedStates([]);setCustomStates(Object.entries(selected.stateAnimations||{}).filter(([state])=>!SINGLE_IMAGE_MONSTER_STATES.includes(state)).map(([state,value])=>({id:state,label:value.label||state})));setRemoveProjectile(false);setProjectileSettings({range:selected.combat?.range||500,speed:selected.combat?.projectileSpeed||460,collisionRadius:selected.combat?.projectileCollisionRadius||22,sizePercent:selected.combat?.projectileSizePercent||100,height:selected.combat?.projectileHeight??110,launchX:selected.combat?.projectileLaunchOffsetX||0,launchY:selected.combat?.projectileLaunchOffsetY||0,targetX:selected.combat?.projectileTargetOffsetX||0,targetY:selected.combat?.projectileTargetOffsetY||0,curveX:selected.combat?.projectileCurveX||0,curveY:selected.combat?.projectileCurveY||110,trajectory:selected.combat?.projectileTrajectoryType==="curve"?"bezier":selected.combat?.projectileTrajectoryType||"straight",rotation:selected.combat?.projectileRotation||0});setBaseFile(null);setProjectileFile(null);setPreviewState("idle");},[selected]);
 const filtered=useMemo(()=>assets.filter(a=>(a.name+" "+a.id).toLowerCase().includes(search.toLowerCase())),[assets,search]);
 const visibleAssets=filtered.slice(0,100);
 function updateProfile(field,value){setProfile(current=>createSingleImageMonsterProfile({...current,[field]:value}));}
 const onFlip = toggleFacingDirection;
 async function toggleFacingDirection(){
  const next=!flipX;
  setFlipX(next);
  if(!selected?.id){setMessage("تم عكس اتجاه المعاينة. سيُحفظ الاتجاه مع الوحش عند حفظه.");return;}
  if(storage==="github"){setMessage("تم عكس اتجاه المعاينة فقط. وضع المستودع البعيد للقراءة فقط؛ افتح الاستديو المحلي لحفظ الاتجاه وإرساله إلى اللعبة.");return;}
  setBusy(true);setMessage("جارٍ حفظ اتجاه الشخصية وتحديث سجل الوحش…");
  try{
   const response=await fetch("/api/studio/assets",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id:selected.id,operation:"set-facing-direction",flipX:next})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||"تعذر حفظ اتجاه الشخصية.");
   const refreshed=await refresh(selected.id);
   const saved=refreshed.find(asset=>asset.id===selected.id);
   if(!saved||Boolean(saved.flipX)!==next)throw new Error("لم يتأكد تحديث اتجاه الشخصية في مكتبة الوحوش.");
   setMessage(data.message||(next?"تم حفظ اتجاه الشخصية نحو اليسار وربطه بسجل اللعبة.":"تم حفظ اتجاه الشخصية نحو اليمين وربطه بسجل اللعبة."));
  }catch(error){setFlipX(!next);setMessage(error.message||"تعذر حفظ اتجاه الشخصية.");}
  finally{setBusy(false);}
 }
 function updateStateEnabled(state,value){setProfile(current=>createSingleImageMonsterProfile({...current,...(state==="jump"?{jump:value}:{}),states:{...(current.states||{}),[state]:value}}));}
 function updateStateFile(state,file){setStatusFiles(current=>({...current,[state]:file||null}));if(file)setRemovedStates(current=>current.filter(value=>value!==state));}
 function addCustomState(){if(stateDefinitions.length>=24){setMessage("وصلت إلى الحد الأقصى: 24 حالة إجمالاً لكل وحش.");return;}const stateId=newStateId.trim().toLowerCase(),label=newStateLabel.trim();if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stateId)||stateId.length>48){setMessage("استخدم معرّفاً إنجليزياً مثل acid-burn.");return;}if(!label||label.length>48){setMessage("أدخل اسماً واضحاً للحالة (حتى 48 حرفاً).");return;}if(stateDefinitions.some(state=>state.id===stateId)){setMessage("معرّف الحالة موجود مسبقاً.");return;}setCustomStates(current=>[...current,{id:stateId,label}]);setNewStateId("");setNewStateLabel("");setMessage("أضيفت الحالة. ارفع صورتها ثم احفظ الوحش.");}
 function updateMotionOverride(selectedState,motion,key,value){setProfile(current=>createSingleImageMonsterProfile({...current,stateMotionOverrides:{...(current.stateMotionOverrides||{}),[selectedState]:{...(current.stateMotionOverrides?.[selectedState]||{}),[key]:Number(value)}}}));}
 function toggleRemoveState(state){setRemovedStates(current=>current.includes(state)?current.filter(value=>value!==state):[...current,state]);setStatusFiles(current=>({...current,[state]:null}));}
 async function login(){setBusy(true);setMessage("");try{const r=await fetch("/api/studio/session",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({token})});const d=await r.json();if(!r.ok)throw Error(d.error||"تعذر تسجيل الدخول.");setStorage(d.storage||"");setAuthenticated(true);setToken("");await refresh();}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 async function save(event){event.preventDefault();if(!baseFile&&!selected){setMessage("ارفع الصورة الأساسية للوحش أولاً.");return;}const isCutoutRigAsset=Boolean(selected?.cutoutRigProfile);const needsSingleImageConversion=Boolean(selected&&!isCutoutRigAsset&&selected.singleImageProfile?.mode!=="single-image");const hasLegacyFrames=Boolean(selected&&!isCutoutRigAsset&&(Number(selected.frameCount||1)>1||Number(selected.rows||1)*Number(selected.columns||1)>1||Object.values(selected.stateAnimations||{}).some(state=>Number(state.frameCount||1)>1||Number(state.rows||1)*Number(state.columns||1)>1)||(Array.isArray(selected.animationStates)&&selected.animationStates.some(state=>Number(state.frameCount||1)>1||Number(state.rows||1)*Number(state.columns||1)>1))));if(selected&&!baseFile&&(needsSingleImageConversion||hasLegacyFrames)){setMessage("ارفع صورة أساسية ثابتة بإطار واحد لتحويل هذا الوحش إلى نظام الصورة الواحدة وإزالة أي حركات قديمة متعددة الإطارات.");return;}if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id.trim())){setMessage("استخدم معرّفاً إنجليزياً صغيراً مثل swamp-ogre.");return;}if(baseFile&&!["image/png","image/webp"].includes(baseFile.type)){setMessage("الصورة الأساسية يجب أن تكون PNG أو WebP ثابتة.");return;}if(projectileFile&&!["image/png","image/webp"].includes(projectileFile.type)){setMessage("القذيفة يجب أن تكون PNG أو WebP.");return;}
 setBusy(true);setMessage("جارٍ حفظ الوحش وصوره وإعداداته…");
 try{
  const form=new FormData();const stateIds=Object.entries(statusFiles).filter(([,file])=>Boolean(file)).map(([state])=>state);const values={type:"monster",id:id.trim(),name:name.trim()||id.trim(),rows:"1",columns:"1",frameCount:"1",replace:String(Boolean(selected)),singleImageStateIds:JSON.stringify(stateIds),singleImageRemoveStateIds:JSON.stringify(removedStates),singleImageStateLabels:JSON.stringify(Object.fromEntries(stateDefinitions.map(state=>[state.id,state.label]))),singleImageResetStates:String(Boolean((hasLegacyFrames||needsSingleImageConversion)&&baseFile)),removeProjectile:String(removeProjectile),behavior:projectileFile?"projectile":behavior,hp:String(hp),damage:String(damage),cooldownMs:String(cooldown),range:String(projectileSettings.range),projectileSpeed:String(projectileSettings.speed),projectileCollisionRadius:String(projectileSettings.collisionRadius),projectileSizePercent:String(projectileSettings.sizePercent),projectileHeight:String(projectileSettings.height),projectileEffectColor:"#ffc247",projectileRotation:String(projectileSettings.rotation),projectileTrajectoryType:projectileSettings.trajectory,projectileCurveX:String(projectileSettings.curveX),projectileCurveY:String(projectileSettings.curveY),projectileLaunchOffsetX:String(projectileSettings.launchX),projectileLaunchOffsetY:String(projectileSettings.launchY),projectileTargetOffsetX:String(projectileSettings.targetX),projectileTargetOffsetY:String(projectileSettings.targetY),sizePercent:"100",flipX:String(flipX),animationProfile:JSON.stringify(animationProfile),monsterProfile:JSON.stringify(monsterProfile),monsterBehavior:JSON.stringify(monsterBehavior),monsterStatusEffects:JSON.stringify(monsterStatusEffects),projectileFrameCount:"1",projectileRows:"1",projectileColumns:"1"};
  if(!isCutoutRigAsset)values.singleImageProfile=JSON.stringify({...profile,updatedAt:new Date().toISOString()});Object.entries(values).forEach(([key,value])=>form.set(key,value));if(baseFile)form.set("file",baseFile);if(projectileFile)form.set("projectileFile",projectileFile);for(const state of stateIds)form.set("singleImageState_"+state,statusFiles[state]);
  const response=await fetchWithXhrFallback("/api/studio/monsters",{method:"POST",credentials:"same-origin",body:form});const data=await response.json();if(!response.ok)throw Error(data.error||"فشل حفظ الوحش.");const saved=data.asset;
  const savedId=saved?.id||id.trim();
  if(!saved||saved.type!=="monster")throw new Error("تم الحفظ لكن الخادم لم يُرجع سجل الوحش للتحقق من إضافته إلى المكتبة.");const libraryRecord={...saved,previewUrl:saved.path,...(saved.stateAnimations?{stateAnimations:Object.fromEntries(Object.entries(saved.stateAnimations).map(([state,value])=>[state,{...value,previewUrl:value.path}]))}:{})};
  const refreshed=await refresh(savedId);
  if(!refreshed.some(asset=>asset.id===savedId)){setAssets(current=>[...current.filter(asset=>asset.id!==savedId),libraryRecord]);setSelectedId(savedId);}
  setSelectedId(savedId);setBaseFile(null);setProjectileFile(null);setStatusFiles({});setRemovedStates([]);setRemoveProjectile(false);
  if(!selected){
   const prepared=await fetch("/api/studio/assets",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id:savedId,operation:"prepare-test"})});
   const preparedData=await prepared.json();
   if(prepared.ok){const afterPrepare=await refresh(savedId);if(!afterPrepare.some(asset=>asset.id===savedId)){setAssets(current=>[...current.filter(asset=>asset.id!==savedId),{...libraryRecord,status:"testing"}]);setSelectedId(savedId);}setMessage("تم حفظ الوحش وإضافته إلى مكتبة اختبار الوحوش. أصبح متاحاً للاختبار داخل اللعبة، ولم يُنشر للاعبين بعد.");}
   else setMessage("تم حفظ الوحش في مكتبة الاستديو كمسودة، لكن تعذّر إدراجه في مكتبة اختبار اللعبة: "+(preparedData.error||"تعذر تجهيز الأصل.")+" يمكنك مراجعة جاهزيته من قسم الاختبار أدناه.");
  }else setMessage("تم تحديث الوحش وحفظ صوره وإعداداته في مكتبة الاستديو.");
 }catch(error){setMessage(error.message||"تعذر حفظ الوحش.");}finally{setBusy(false);}
 }
  if(checking)return <main className="single-image-shell" dir="rtl"><p>جارٍ التحقق من الجلسة…</p></main>;
 if(!authenticated)return <main className="single-image-shell" dir="rtl"><header><div><small>FARM VS MONSTERS · MONSTER WORKSPACE</small><h1>نظام الصورة الواحدة</h1><p>محرك الوحوش السريع: صورة واحدة، حركة برمجية، وحالات اختيارية.</p></div><Link href="/studio">العودة إلى الاستديو ↗</Link></header><form className="single-login" onSubmit={e=>{e.preventDefault();login();}}><label>رمز دخول الاستديو<input type="password" value={token} onChange={e=>setToken(e.target.value)} required/></label><button disabled={busy}>دخول</button>{message&&<p role="status">{message}</p>}</form></main>;
 return <main className="single-image-shell" dir="rtl">
  <header><div><small>FARM VS MONSTERS · SINGLE IMAGE ENGINE</small><h1>نظام الصورة الواحدة</h1><p>إنتاج الوحوش دون Rig أو Sprite Sheets للحركة. كل صورة تظل إطاراً واحداً.</p></div><nav><Link href="/studio">الاستديو الرئيسي ↗</Link><Link href="/fx-studio">قوالب الحركة والمؤثرات في FX Studio ↗</Link><Link href="/studio/atlas-import">استيراد شخصية جديدة عبر Atlas ↗</Link></nav></header>
  <div className="single-image-layout">
   <aside className="single-library"><div className="single-section-head"><div><small>MONSTER LIBRARY</small><h2>وحوش النظام</h2></div><b>{assets.length}</b></div><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث عن وحش…"/><div className="single-library-list">{visibleAssets.map(asset=><button type="button" key={asset.id} className={selectedId===asset.id?"selected":""} onClick={()=>setSelectedId(asset.id)}><StudioAssetThumbnail asset={asset} src={asset.previewUrl||asset.path} fallbackSrc={asset.previewUrl&&asset.previewUrl!==asset.path?asset.path:""} alt="" decorative className="single-library-thumb"/><span><b>{asset.name||asset.id}</b><small>{asset.id}</small></span><em>{asset.status==="published"?"منشور":asset.status==="testing"?"اختبار":"مسودة"}</em></button>)}</div>{filtered.length>100&&<small className="single-library-limit">يعرض أول 100 نتيجة من {filtered.length}. استخدم البحث لتضييق القائمة.</small>}<button type="button" className="single-new" onClick={()=>{setSelectedId("");setId("");setName("");setBaseFile(null);setProjectileFile(null);setStatusFiles({});setRemovedStates([]);setCustomStates([]);setNewStateId("");setNewStateLabel("");setRemoveProjectile(false);setFlipX(false);setProjectileSettings({range:500,speed:460,collisionRadius:22,sizePercent:100,height:110,launchX:0,launchY:0,targetX:0,targetY:0,curveX:0,curveY:110,trajectory:"straight",rotation:0});setProfile(EMPTY_PROFILE);setMonsterBehavior({version:2,attacks:[{id:"primary",label:"الهجوم الأساسي",kind:"melee",enabled:true,cooldownMs:1800}],events:{}});setMonsterProfile(DEFAULT_MONSTER);setMonsterStatusEffects(createMonsterStatusEffectProfile());setBehavior("melee");setPreviewState("idle");}}>＋ وحش جديد</button></aside>
   <section className="single-editor">
    {isAtlasImportedMonster
      ? <div className="single-editor-title"><div><small>ATLAS MONSTER EDITOR</small><h2>تحرير وحش Atlas</h2><p>تحرير بيانات Atlas وحركاته وإعدادات قتاله من نفس أدوات الاستيراد.</p></div><div className="single-editor-links"><span className="single-pill">ATLAS · SOURCE OF TRUTH</span></div></div>
      : <>
    <div className="single-editor-title"><div><small>STEP 01 · IMAGE & IDENTITY</small><h2>{selected?"تعديل الوحش":"إضافة وحش جديد"}</h2><p>صورة PNG أو WebP واحدة، بخلفية شفافة قدر الإمكان. لا تقسيم ولا إطارات.</p></div><div className="single-editor-links">{selected&&<Link href={"/fx-studio?asset="+encodeURIComponent(selected.id)}>فتح قوالب FX Studio لهذا الوحش ↗</Link>}<span className="single-pill">NO RIG · 1 FRAME</span></div></div>
    <div className="single-facing-toolbar"><div><strong>اتجاه الشخصية</strong><small>اعكس اتجاه الوحش قبل ضبط الحركة أو حفظه</small></div><button type="button" className="single-facing-action" aria-pressed={flipX} onClick={onFlip} disabled={busy}>⇄ {flipX?"إعادة الاتجاه الأصلي":"عكس اتجاه الوحش"}</button></div>
      </>}
    {isAtlasImportedMonster
      ? <AtlasImportedMonsterEditor asset={selected} assets={assets} onSaved={refresh} readOnly={storage==="github"}/>
      : <form onSubmit={save}>
     <div className="single-grid"><label>معرّف الوحش<input value={id} onChange={e=>setId(e.target.value)} placeholder="swamp-ogre" required/></label><label>اسم الوحش<input value={name} onChange={e=>setName(e.target.value)} placeholder="وحش المستنقع" required/></label></div>
     <label className="single-upload"><span>الصورة الأساسية للوحش</span><small>{selected?"ارفع صورة بديلة أو اترك الحقل فارغاً للاحتفاظ بالصورة الحالية.":"ارفع صورة واحدة فقط — PNG أو WebP"}</small><input type="file" accept="image/png,image/webp" onChange={e=>setBaseFile(e.target.files?.[0]||null)}/></label>
     <MotionPreview src={basePreview||selected?.previewUrl||selected?.path} spriteSheet={!basePreview&&Boolean(selected?.spriteSheet)} rows={selected?.rows||1} columns={selected?.columns||1} frameCount={selected?.frameCount||1} atlasFormat={selected?.atlasFormat||""} atlasFrames={selected?.atlasFrames||[]} statusSources={statusSources} profile={profile} stateDefinitions={stateDefinitions} selectedState={previewState} onStateChange={setPreviewState} flipX={flipX} onFlip={toggleFacingDirection} statusPreview={statusPreview} previewMode={previewMode} previewControls={<MonsterStatusEffectButtons previewMode={previewMode} selectedId={selectedEffectId} selectedState={previewState} onSelectEffect={(id)=>previewStatusEffect(id,monsterStatusEffects.effects[id])} onSelectState={(state)=>{setPreviewMode("state");setPreviewState(state);}}/>} assetId={selectedId} busy={busy}/><MonsterStatusEffectsEditor value={monsterStatusEffects} selectedId={selectedEffectId} onChange={setMonsterStatusEffects} onPreview={previewStatusEffect} disabled={storage==="github"} previewMode={previewMode} stateControls={previewMode==="state"?<StateMotionControls state={previewState} profile={profile} stateDefinitions={stateDefinitions} onToggle={updateStateEnabled} onChange={updateMotionOverride}/>:null}/>
     <section className="single-card"><div className="single-section-head"><div><small>STEP 02 · PROCEDURAL MOTION</small><h3>قالب الحركة البرمجية</h3></div><span>الصورة كاملة تتحرك</span></div><label>قالب الحركة<select value={profile.templateId} onChange={e=>updateProfile("templateId",e.target.value)}>{SINGLE_IMAGE_MONSTER_TEMPLATES.map(t=><option key={t.id} value={t.id}>{{"monster-standard":"وحش قياسي","monster-heavy":"وحش ثقيل","monster-fast":"وحش سريع","monster-boss":"زعيم"}[t.id]}</option>)}</select></label><div className="single-grid"><label>قوة الحركة <b>{profile.intensity.toFixed(2)}</b><input type="range" min="0" max="2.5" step=".05" value={profile.intensity} onChange={e=>updateProfile("intensity",Number(e.target.value))}/></label><label>سرعة الحركة <b>{profile.speed.toFixed(2)}</b><input type="range" min="0" max="3" step=".05" value={profile.speed} onChange={e=>updateProfile("speed",Number(e.target.value))}/></label></div><div className="single-toggles">{[["idle","الخمول"],["locomotion","المشي والركض"],["attack","الهجوم"],["hurt","الارتداد عند الإصابة"],["death","الموت"],["spawn","الظهور"]].map(([key,label])=><label key={key}><input type="checkbox" checked={profile[key]} onChange={e=>updateProfile(key,e.target.checked)}/>{label}</label>)}</div><p className="single-note">تُحفظ هذه القيم مع الوحش وتؤثر في معاينة الاستديو ومحرك المعركة.</p></section>
     <section className="single-card"><div className="single-section-head"><div><small>STEP 03 · STATUS IMAGES</small><h3>صور الحالات الخاصة</h3></div><span>كل حالة صورة واحدة</span></div><p className="single-note">هذه الصور اختيارية. عند عدم رفع صورة لحالة معينة يستخدم المحرك الصورة الأساسية مع تأثيرات اللعبة الحالية.</p><div className="single-status-grid">{stateDefinitions.map(({id:state,label})=>{const saved=Boolean(selected?.stateAnimations?.[state]?.path)&&!removedStates.includes(state);return <div className="single-status-upload" key={state}><b>{label}</b><small>{statusFiles[state]?"صورة جديدة جاهزة للحفظ":saved?"صورة محفوظة — يمكنك استبدالها أو حذفها":"لا توجد صورة مخصصة — يستخدم المحرك الصورة الأساسية"}</small><label className="single-status-file">رفع / استبدال<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>updateStateFile(state,e.target.files?.[0]||null)}/></label>{saved&&!statusFiles[state]&&<img className="single-status-thumb" src={selected.stateAnimations[state].previewUrl||selected.stateAnimations[state].path} alt={"صورة حالة "+label}/>}{statusFiles[state]&&<em>{statusFiles[state].name}</em>}{(saved||removedStates.includes(state))&&<button type="button" className="single-remove" onClick={()=>toggleRemoveState(state)}>{removedStates.includes(state)?"إلغاء الحذف":"حذف صورة الحالة"}</button>}</div>})}</div><div className="single-custom-state"><b>إضافة حالة مخصصة</b><div className="single-grid"><label>معرّف الحالة<input value={newStateId} onChange={e=>setNewStateId(e.target.value)} placeholder="acid-burn"/></label><label>اسم الحالة<input value={newStateLabel} onChange={e=>setNewStateLabel(e.target.value)} placeholder="حرق حمضي"/></label></div><button type="button" onClick={addCustomState}>＋ إضافة الحالة</button><small>حتى 24 حالة (بما فيها الحالات الأساسية) لكل وحش. يجب أن يطابق المعرّف اسم التأثير الذي يستدعيها في المعركة.</small></div></section>

     <section className="single-card"><div className="single-section-head"><div><small>STEP 05 · PROJECTILE</small><h3>القذيفة الخاصة بالوحش</h3></div><span>اختياري</span></div><label>طريقة الهجوم<select value={projectileFile?"projectile":behavior} onChange={e=>{setBehavior(e.target.value);setRemoveProjectile(false);}}><option value="melee">هجوم قريب</option><option value="projectile">إطلاق قذيفة</option></select></label><label className="single-upload"><span>صورة القذيفة (إطار واحد)</span><small>PNG أو WebP ثابتة — اتركها فارغة للاحتفاظ بالقذيفة الحالية.</small><input type="file" accept="image/png,image/webp" onChange={e=>{setProjectileFile(e.target.files?.[0]||null);setRemoveProjectile(false);}}/>{projectilePreview&&!removeProjectile&&<img className="single-projectile-thumb" src={projectilePreview} alt="معاينة القذيفة الخاصة"/>}</label>{selected?.combat?.projectile?.path&&!projectileFile&&!removeProjectile&&<><p className="single-note">القذيفة الحالية: {selected.combat.projectile.id}</p><button type="button" className="single-remove" onClick={()=>{setRemoveProjectile(true);setBehavior("melee");}}>إزالة القذيفة المحفوظة</button></>}{removeProjectile&&<p className="single-note">سيتم حذف ارتباط القذيفة عند حفظ الوحش. <button type="button" className="single-remove" onClick={()=>setRemoveProjectile(false)}>تراجع</button></p>}<div className="single-grid"><label>مدى الهجوم<input type="number" min="24" max="500" value={projectileSettings.range} onChange={e=>setProjectileSettings(s=>({...s,range:Number(e.target.value)}))}/></label><label>سرعة القذيفة<input type="number" min="60" max="1200" value={projectileSettings.speed} onChange={e=>setProjectileSettings(s=>({...s,speed:Number(e.target.value)}))}/></label><label>ارتفاع القوس<input type="number" min="-300" max="300" value={projectileSettings.height} onChange={e=>setProjectileSettings(s=>({...s,height:Number(e.target.value)}))}/></label><label>نصف قطر الاصطدام<input type="number" min="4" max="100" value={projectileSettings.collisionRadius} onChange={e=>setProjectileSettings(s=>({...s,collisionRadius:Number(e.target.value)}))}/></label><label>مسار القذيفة<select value={projectileSettings.trajectory} onChange={e=>setProjectileSettings(s=>({...s,trajectory:e.target.value}))}><option value="straight">مستقيم</option><option value="arc">قوسي</option><option value="sine">موجي</option><option value="bezier">منحني (Bezier)</option></select></label><label>حجم القذيفة (%)<input type="number" min="25" max="200" value={projectileSettings.sizePercent} onChange={e=>setProjectileSettings(s=>({...s,sizePercent:Number(e.target.value)}))}/></label><label>إزاحة الإطلاق X<input type="number" min="-300" max="300" value={projectileSettings.launchX} onChange={e=>setProjectileSettings(s=>({...s,launchX:Number(e.target.value)}))}/></label><label>إزاحة الإطلاق Y<input type="number" min="-300" max="300" value={projectileSettings.launchY} onChange={e=>setProjectileSettings(s=>({...s,launchY:Number(e.target.value)}))}/></label><label>إزاحة الاصطدام X<input type="number" min="-100" max="100" value={projectileSettings.targetX} onChange={e=>setProjectileSettings(s=>({...s,targetX:Number(e.target.value)}))}/></label><label>إزاحة الاصطدام Y<input type="number" min="-100" max="100" value={projectileSettings.targetY} onChange={e=>setProjectileSettings(s=>({...s,targetY:Number(e.target.value)}))}/></label><label>انحناء المسار X<input type="number" min="-180" max="180" value={projectileSettings.curveX} onChange={e=>setProjectileSettings(s=>({...s,curveX:Number(e.target.value)}))}/></label><label>انحناء المسار Y<input type="number" min="-300" max="300" value={projectileSettings.curveY} onChange={e=>setProjectileSettings(s=>({...s,curveY:Number(e.target.value)}))}/></label></div></section>
     <MonsterBehaviorEditor value={monsterBehavior} onChange={setMonsterBehavior} customMotionStates={stateDefinitions} audioAssets={audioAssets} projectileAssets={projectileAssets} onAudioUploaded={refresh} onProjectileUploaded={refresh} onAttackModeChange={setBehavior} previewSrc={basePreview||selected?.previewUrl||selected?.path||""} spriteSheet={!basePreview&&Boolean(selected?.spriteSheet)} rows={selected?.rows||1} columns={selected?.columns||1} frameCount={selected?.frameCount||1} busy={busy||storage==="github"}/>
     <section className="single-card"><div className="single-section-head"><div><small>STEP 06 · COMBAT PROFILE</small><h3>تصنيف وخصائص الوحش</h3></div></div><div className="single-grid"><label>نوع الوحش<select value={monsterProfile.baseArchetype} onChange={e=>setMonsterProfile(p=>({...p,baseArchetype:e.target.value}))}>{["standard","tank","fast","ranged","armored","boss"].map(v=><option key={v} value={v}>{{standard:"عادي",tank:"مدرّع ثقيل",fast:"سريع",ranged:"بعيد المدى",armored:"مصفح",boss:"زعيم"}[v]}</option>)}</select></label><label>نقاط الصحة<input type="number" min="1" max="50000" value={hp} onChange={e=>setHp(Number(e.target.value))}/></label><label>ضرر الهجوم<input type="number" min="0" max="5000" value={damage} onChange={e=>setDamage(Number(e.target.value))}/></label><label>مضاعف سرعة الوحش<input type="number" min="0.25" max="2" step="0.05" value={monsterProfile.speedMultiplier} onChange={e=>setMonsterProfile(current=>({...current,speedMultiplier:Number(e.target.value)}))}/></label><label>فترة الهجوم (ms)<input type="number" min="250" max="30000" value={cooldown} onChange={e=>setCooldown(Number(e.target.value))}/></label></div></section>
     {storage==="github"&&<p className="single-message">المستودع البعيد للقراءة فقط من هذه الواجهة. افتح المشروع في بيئة التطوير المحلية لحفظ تعديلات الوحوش ثم ارفعها إلى GitHub.</p>}<button className="single-save" type="submit" disabled={busy||storage==="github"}>{busy?"جارٍ الحفظ…":"حفظ الوحش وإعداداته"}</button>{message&&<p className="single-message" role="status" aria-live="polite">{message}</p>}
     {selected?<MonsterTestArena asset={selected} onAssetUpdated={refresh} readOnly={storage==="github"}/>:<section className="single-card monster-test-arena"><h3>ساحة اختبار الوحش</h3><p className="single-note">احفظ الوحش أولاً لتجهيز ساحة اختبار BattleScene الخاصة به.</p></section>}
     {storage==="github"&&<p className="single-note">وضع المستودع البعيد للقراءة فقط. احفظ واختبر من بيئة التطوير المحلية أولاً.</p>}

    </form>}
   </section>
  </div>
  <footer>نظام مستقل للوحوش — صورة كاملة واحدة + حركة برمجية + صور حالات اختيارية + قذيفة شخصية.</footer>
 </main>;
}
