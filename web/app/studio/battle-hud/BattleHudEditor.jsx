"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import "./battle-hud-editor.css";
import { loadBattleHudDraft, saveBattleHudDraft } from "../../../game/studio/battleHudDraftStore.mjs";

const W=1120,H=680;
const CATALOG=[
 ["energy","الطاقة","⚡",82,30,124,42],
 ["score","العملات","✦",214,30,88,42],
 ["health","صحة المزرعة","♥",310,30,88,42],
 ["stage-progress","النباتات المزروعة","🌱",406,30,88,42],
 ["defeated","الوحوش المهزومة","☠",506,30,96,42],
 ["wave","مؤشر تقدم الموجة","🏁",680,30,170,38],
 ["monster-count","عداد الموجة","👾",875,30,87,38],
 ["menu","زر الإعدادات والصوت","⚙",1060,30,42,42],
 ["message","رسالة الحالة","▤",560,575,650,70],
 ["instruction","إرشادات المعركة","ⓘ",560,646,650,36],
 ["custom-button","زر تفاعلي جديد","＋",820,640,110,54],
 ["farmer","شخصية المزارع","🧑‍🌾",220,500,90,130]
].map(([id,label,icon,x,y,width,height])=>({id,label,icon,x,y,width,height,visible:id!=="message",opacity:1,rotation:0,z:10}));
const isLegacyStandaloneAudio=id=>id==="audio"||id.startsWith("audio-");
const plantElementId=id=>"plant-card-"+String(id).replace(/[^a-zA-Z0-9_-]/g,"-");
const PLANT_CONTAINER_ID="plant-cards-container";
const isGroupChild=(item,group)=>Boolean(group&&(item.parentId===group.id||(Array.isArray(group.childIds)&&group.childIds.includes(item.id))));
function buildPlantCardElements(plants,existing=[],plantCardIds=null){
 const previous=existing.filter(item=>item.id.startsWith("plant-card-"));
 const byId=new Map(plants.map(plant=>[String(plant.id),plant]));
 const selectedIds=Array.isArray(plantCardIds)?plantCardIds:plants.map(plant=>plant.id);
 const gap=Math.min(92,440/Math.max(1,selectedIds.length-1));
 return selectedIds.map((id,index)=>{
  const plant=byId.get(String(id));
  if(!plant)return null;
  const old=previous.find(item=>item.plantId===plant.id)||previous.find(item=>!item.plantId&&item.id==="plant-card-"+(index+1));
  return {...old,id:plantElementId(plant.id),plantId:plant.id,parentId:PLANT_CONTAINER_ID,groupId:PLANT_CONTAINER_ID,label:plant.name,icon:"🌱",x:old?.x??560+(index-(selectedIds.length-1)/2)*gap,y:old?.y??144,width:old?.width??84,height:old?.height??108,visible:old?.visible??true,opacity:1,rotation:old?.rotation??0,z:old?.z??10};
 }).filter(Boolean);
}
function buildPlantContainerElement(cards,existing=[]){
 const old=existing.find(item=>item.id===PLANT_CONTAINER_ID);
 if(old)return {...old,type:"group",childIds:cards.map(item=>item.id)};
 if(!cards.length)return {id:PLANT_CONTAINER_ID,type:"group",childIds:[],label:"حاوية بطاقات النباتات",icon:"▣",x:560,y:185,width:580,height:150,visible:true,opacity:1,rotation:0,z:8};
 const left=Math.min(...cards.map(item=>item.x-item.width/2))-18;
 const top=Math.min(...cards.map(item=>item.y-item.height/2))-18;
 const right=Math.max(...cards.map(item=>item.x+item.width/2))+18;
 const bottom=Math.max(...cards.map(item=>item.y+item.height/2))+18;
 return {id:PLANT_CONTAINER_ID,type:"group",childIds:cards.map(item=>item.id),label:"حاوية بطاقات النباتات",icon:"▣",x:(left+right)/2,y:(top+bottom)/2,width:Math.max(150,right-left),height:Math.max(130,bottom-top),visible:true,opacity:1,rotation:0,z:8};
}
function expandPlantContainerToFit(container,cards){
 if(!container||!cards.length)return container;
 const left=Math.min(container.x-container.width/2,...cards.map(item=>item.x-item.width/2-18));
 const top=Math.min(container.y-container.height/2,...cards.map(item=>item.y-item.height/2-18));
 const right=Math.max(container.x+container.width/2,...cards.map(item=>item.x+item.width/2+18));
 const bottom=Math.max(container.y+container.height/2,...cards.map(item=>item.y+item.height/2+18));
 return {...container,x:(left+right)/2,y:(top+bottom)/2,width:Math.max(150,right-left),height:Math.max(130,bottom-top)};
}
async function readJsonResponse(response,fallback){const raw=await response.text();let value;try{value=raw?JSON.parse(raw):null;}catch{throw new Error(fallback+" (HTTP "+response.status+"): "+raw.slice(0,180));}if(!response.ok)throw new Error(value?.error||fallback+" (HTTP "+response.status+")");if(!value)throw new Error(fallback+" (HTTP "+response.status+"): استجابة فارغة");return value;}
function initial(){return {version:1,stage:1,canvas:{width:W,height:H},background:"",elements:CATALOG.filter(x=>!["custom-button"].includes(x.id)).map(x=>({...x}))};}
const LAYER_GROUPS=[{id:"plant-cards",label:"بطاقات النباتات"},{id:"indicators",label:"مؤشرات الحالة والموجة"},{id:"controls",label:"الأزرار والتحكم"},{id:"characters",label:"الشخصيات"},{id:"messages",label:"النصوص والرسائل"},{id:"backgrounds",label:"الصور الزخرفية · خلف عناصر اللعب"},{id:"other",label:"عناصر أخرى"}];
function layerGroupFor(item){if(item.id==="custom-image"||item.id.startsWith("custom-image-"))return "backgrounds";if(item.id===PLANT_CONTAINER_ID||item.id.startsWith("plant-card-"))return "plant-cards";if(["energy","score","health","stage-progress","defeated","wave","monster-count"].includes(item.id))return "indicators";if(item.id==="menu"||item.id.startsWith("custom-button"))return "controls";if(item.id==="farmer")return "characters";if(["message","instruction"].includes(item.id))return "messages";return "other";}
export default function BattleHudEditor(){
 const [stage,setStage]=useState(1),[stageConfigured,setStageConfigured]=useState(false),[stageAvailabilityKnown,setStageAvailabilityKnown]=useState(false),[doc,setDoc]=useState(initial),[plantCards,setPlantCards]=useState([]),[availablePlantCards,setAvailablePlantCards]=useState([]),[newPlantId,setNewPlantId]=useState(""),[selected,setSelected]=useState(""),[zoom,setZoom]=useState(0.7),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[tab,setTab]=useState("properties"),[headSha,setHeadSha]=useState(null),[allLayouts,setAllLayouts]=useState({}),[baseLayouts,setBaseLayouts]=useState({}),[ready,setReady]=useState(false),[previewMode,setPreviewMode]=useState(false),[battleFrameReady,setBattleFrameReady]=useState(false),[battleFrameError,setBattleFrameError]=useState(""),[battleFrameAttempt,setBattleFrameAttempt]=useState(0),[battleFrameBindings,setBattleFrameBindings]=useState([]),[battleFrameMissing,setBattleFrameMissing]=useState([]),[battleTestMode,setBattleTestMode]=useState(false);
 const canvasRef=useRef(null),iframeRef=useRef(null),drag=useRef(null),nextElementId=useRef(0),loadedDocSignature=useRef(""),autoSavingRef=useRef(false);
 const current=doc.elements.find(e=>e.id===selected)||null;
 const plantContainer=doc.elements.find(e=>e.id===PLANT_CONTAINER_ID)||null;
 const plantGroupLocked=Boolean(plantContainer?.locked||doc.elements.some(item=>isGroupChild(item,plantContainer)&&item.locked));
 const update=useCallback((id,patch)=>setDoc(d=>{
  if(d.elements.find(item=>item.id===id)?.locked)return d;
  let elements=d.elements.map(item=>item.id===id?{...item,...patch}:item);
  if(isGroupChild(d.elements.find(item=>item.id===id),elements.find(item=>item.id===PLANT_CONTAINER_ID))&&["x","y","width","height"].some(key=>Object.prototype.hasOwnProperty.call(patch,key))){
   const container=elements.find(item=>item.id===PLANT_CONTAINER_ID);
   const cards=elements.filter(item=>isGroupChild(item,container));
   const expanded=container?.locked?container:expandPlantContainerToFit(container,cards);
   if(expanded)elements=elements.map(item=>item.id===PLANT_CONTAINER_ID?expanded:item.plantCardsFrame===true?{...item,x:Number(expanded.x),y:Number(expanded.y),width:Math.max(80,Number(expanded.width)||80),height:Math.max(80,Number(expanded.height)||80),rotation:Number(expanded.rotation)||0}:item);
  }
  return {...d,elements};
 }),[]);
 const updatePlantContainer=useCallback(patch=>setDoc(d=>{
  const container=d.elements.find(item=>item.id===PLANT_CONTAINER_ID);
  if(!container||container.locked)return d;
  const next={...container,...patch};
  const scaleX=Number(container.width)>0?Number(next.width)/Number(container.width):1;
  const scaleY=Number(container.height)>0?Number(next.height)/Number(container.height):1;
  return {...d,elements:d.elements.map(item=>{
   if(item.id===PLANT_CONTAINER_ID)return next;
   if(item.plantCardsFrame===true)return {...item,x:Number(next.x),y:Number(next.y),width:Math.max(80,Number(next.width)||80),height:Math.max(80,Number(next.height)||80),rotation:Number(next.rotation)||0};
   if(!isGroupChild(item,container)||item.locked)return item;
   return {...item,x:Number(next.x)+(item.x-container.x)*scaleX,y:Number(next.y)+(item.y-container.y)*scaleY,width:Math.max(24,Math.round(item.width*scaleX)),height:Math.max(24,Math.round(item.height*scaleY))};
  })};
 }),[]);
 const removePlantCard=id=>{
  if(doc.elements.find(item=>item.id===id)?.locked){setNotice("هذه البطاقة مقفلة. افتح قفلها قبل حذفها.");return;}
  const removedPlantId=doc.elements.find(item=>item.id===id)?.plantId;
  setDoc(d=>{const childIds=d.elements.filter(item=>item.id.startsWith("plant-card-")&&item.id!==id).map(item=>item.id);return {...d,plantCardIdsExplicit:true,plantCardIds:(d.plantCardIds||d.elements.filter(item=>item.id.startsWith("plant-card-")).map(item=>item.plantId)).filter(plantId=>plantElementId(plantId)!==id),groups:{...(d.groups||{}),[PLANT_CONTAINER_ID]:{id:PLANT_CONTAINER_ID,type:"group",childIds}},elements:d.elements.filter(item=>item.id!==id).map(item=>item.id===PLANT_CONTAINER_ID?{...item,childIds}:item)};});
  if(removedPlantId)setNewPlantId(removedPlantId);
 };
 const addPlantCard=()=>{
  const existingIds=new Set(doc.elements.filter(item=>item.id.startsWith("plant-card-")).map(item=>String(item.plantId)));
  const plant=availablePlantCards.find(item=>String(item.id)===String(newPlantId)&&!existingIds.has(String(item.id)))||availablePlantCards.find(item=>!existingIds.has(String(item.id)));
  const cards=doc.elements.filter(item=>item.id.startsWith("plant-card-"));
  if(!plant){setNotice("لا توجد نباتات أخرى متاحة لإضافتها إلى بطاقات هذه المرحلة.");return;}
  if(cards.length>=6){setNotice("وصلت إلى الحد الأقصى المدعوم حالياً: 6 بطاقات نباتات.");return;}
  const container=doc.elements.find(item=>item.id===PLANT_CONTAINER_ID)||buildPlantContainerElement(cards,doc.elements)||{id:PLANT_CONTAINER_ID,x:560,y:144,width:520,height:150,z:8};
  const nextIds=[...(doc.plantCardIds||cards.map(item=>item.plantId)),plant.id];
  const nextCards=buildPlantCardElements(availablePlantCards,[...doc.elements,{...container}],nextIds);
   const lowerThanHud=Math.min(0,...doc.elements.map(other=>Number(other.z)||0))-10;
  const width=Math.max(container.width,(nextCards.length*92)+36);
  const nextContainer={...container,type:"group",childIds:[],width};
  const gap=Math.min(92,(width-36)/Math.max(1,nextCards.length-1));
  const nextElements=nextCards.map((item,index)=>({...item,parentId:PLANT_CONTAINER_ID,groupId:PLANT_CONTAINER_ID,x:container.x+(index-(nextCards.length-1)/2)*gap,y:container.y,z:lowerThanHud}));
  const left=nextElements.length?Math.min(...nextElements.map(item=>item.x-item.width/2))-18:container.x-container.width/2;
  const right=nextElements.length?Math.max(...nextElements.map(item=>item.x+item.width/2))+18:container.x+container.width/2;
  nextContainer.width=Math.max(nextContainer.width,right-left);nextContainer.childIds=nextElements.map(item=>item.id);
  setDoc(d=>({...d,plantCardIdsExplicit:true,plantCardIds:nextIds,groups:{...(d.groups||{}),[PLANT_CONTAINER_ID]:{id:PLANT_CONTAINER_ID,type:"group",childIds:nextElements.map(item=>item.id)}},elements:[...d.elements.filter(item=>!item.id.startsWith("plant-card-")&&item.id!==PLANT_CONTAINER_ID),nextContainer,...nextElements]}));
  setSelected(plantElementId(plant.id));
  setNewPlantId(availablePlantCards.find(item=>!nextIds.includes(item.id))?.id||"");
 };
 const removeLastPlantCard=()=>{
  const cards=doc.elements.filter(item=>item.id.startsWith("plant-card-"));
  if(!cards.length){setNotice("لا توجد بطاقات لإزالتها.");return;}
  removePlantCard(cards[cards.length-1].id);
  setSelected(PLANT_CONTAINER_ID);
 };
 const returnToHudEditor=()=>{
  setPreviewMode(false);
  if(battleTestMode){setBattleTestMode(false);setBattleFrameReady(false);setBattleFrameError("");setBattleFrameBindings([]);setBattleFrameMissing([]);}
 };
 const selectPlantContainer=()=>{returnToHudEditor();setSelected(PLANT_CONTAINER_ID);setTab("properties");};
 const unlockPlantControls=()=>{
  returnToHudEditor();
  setDoc(d=>({...d,elements:d.elements.map(item=>item.id===PLANT_CONTAINER_ID||item.id.startsWith("plant-card-")?{...item,locked:false,visible:true}:item)}));
  setSelected(PLANT_CONTAINER_ID);
  setTab("properties");
  setNotice("تم إظهار وفتح قفل حاوية بطاقات النباتات وبطاقاتها. يمكنك الآن تحريكها وتغيير أحجامها.");
 };
 const toggleLock=id=>setDoc(d=>({...d,elements:d.elements.map(item=>item.id===id?{...item,locked:!item.locked}:item)}));
 const moveLayer=useCallback((id,direction)=>setDoc(d=>{const target=d.elements.find(item=>item.id===id);if(!target||target.locked)return d;const group=layerGroupFor(target);const ordered=d.elements.filter(item=>layerGroupFor(item)===group).sort((a,b)=>(Number(b.z)||0)-(Number(a.z)||0));const from=ordered.findIndex(item=>item.id===id);const to=from+direction;if(from<0||to<0||to>=ordered.length)return d;const [moved]=ordered.splice(from,1);ordered.splice(to,0,moved);const depths=new Map(ordered.map((item,index)=>[item.id,(ordered.length-index)*10]));return {...d,elements:d.elements.map(item=>depths.has(item.id)?{...item,z:depths.get(item.id)}:item)};}),[]);
 const load=useCallback(async(n)=>{
  setReady(false);setBusy(true);setNotice("");setStageAvailabilityKnown(false);
  try{
   const draft=await loadBattleHudDraft().catch(()=>null);
   const responses=await Promise.allSettled([
    fetch("/api/studio/battle-hud?stage="+n+"&preview=1",{cache:"no-store",credentials:"same-origin"}),
    fetch("/api/studio/stage-encounters",{cache:"no-store",credentials:"same-origin"}),
    fetch("/api/studio/assets",{cache:"no-store",credentials:"same-origin"})
   ]);
   let layoutPayload=null,stagePayload={stages:{}},assetsPayload={assets:[]},assetWarning="";
   if(responses[0].status==="fulfilled"){
    try{layoutPayload=await readJsonResponse(responses[0].value,"تعذر تحميل تصميم HUD");}
    catch(error){if(!draft)throw error;assetWarning="تعذر الاتصال بمصدر التصميم؛ تم فتح المسودة المحلية.";}
   }else if(!draft)throw new Error("تعذر تحميل التصميم ولا توجد مسودة محلية محفوظة.");
   if(responses[1].status==="fulfilled"){
    try{stagePayload=await readJsonResponse(responses[1].value,"تعذر تحميل إعدادات المرحلة");setStageAvailabilityKnown(true);}
    catch(error){assetWarning=assetWarning||error.message;}
   }else assetWarning=assetWarning||"تعذر تحميل إعدادات المرحلة؛ عُرضت المسودة المحلية دون بيانات المرحلة.";
   if(responses[2].status==="fulfilled"){
    try{assetsPayload=await readJsonResponse(responses[2].value,"تعذر تحميل مكتبة النباتات");}
    catch(error){assetWarning=assetWarning||error.message;}
   }else assetWarning=assetWarning||"تعذر تحميل مكتبة النباتات.";
   const stageDataAvailable=responses[1].status==="fulfilled"&&Boolean(stagePayload.stages?.[String(n)]);setStageConfigured(stageDataAvailable);const stagePlants=(stagePayload.stages?.[String(n)]?.plants||[]).filter(item=>item.visible!==false&&item.enabled!==false&&item.unlocked!==false);
   const assetsById=new Map((assetsPayload.assets||[]).filter(item=>item.type==="plant"&&item.status!=="archived").map(item=>[String(item.id).toLowerCase(),item]));
   const toPlantCard=asset=>({id:asset.id,name:asset.name||asset.id,cost:Number(asset.combat?.energyCost)||0,image:asset.previewUrl||asset.path||"",status:asset.status});
   const allPlants=(assetsPayload.assets||[]).filter(item=>item.type==="plant"&&item.status!=="archived").map(toPlantCard);
   const plants=stagePlants.map(entry=>assetsById.get(String(entry.id).toLowerCase())).filter(Boolean).map(toPlantCard);
   if(plants.length!==stagePlants.length&&!assetWarning)assetWarning="بعض نباتات المرحلة لا تتوفر أصولها في مكتبة Studio.";
   setPlantCards(plants);setAvailablePlantCards(allPlants);setNewPlantId(allPlants.find(item=>!plants.some(plant=>plant.id===item.id))?.id||"");
   const remoteLayout=layoutPayload?.layout;
   const draftChangedStages=Array.isArray(draft?.changedStages)?draft.changedStages:Object.keys(draft?.layouts||{});const draftLayout=draft?.layouts?.[String(n)];
   const sourceLayout=layoutPayload?(draftChangedStages.includes(String(n))?(draftLayout||remoteLayout):remoteLayout):(draftLayout||remoteLayout);
   const hasSavedLayout=Boolean(sourceLayout?.elements?.length||sourceLayout?.background);
   const rawLayout=hasSavedLayout?{...initial(),...sourceLayout}:{...initial(),stage:n};
   const legacyElementPlantIds=(rawLayout.elements||[]).filter(item=>item.id.startsWith("plant-card-")&&item.plantId).map(item=>item.plantId);
   const savedPlantIds=rawLayout.plantCardIdsExplicit===true?(Array.isArray(rawLayout.plantCardIds)?rawLayout.plantCardIds:legacyElementPlantIds):(Array.isArray(rawLayout.plantCardIds)&&rawLayout.plantCardIds.length?rawLayout.plantCardIds:legacyElementPlantIds.length?legacyElementPlantIds:plants.map(plant=>plant.id));
   const cards=buildPlantCardElements(allPlants,rawLayout.elements||[],savedPlantIds);
   const existingContainer=rawLayout.elements?.find(item=>item.id===PLANT_CONTAINER_ID);
   const container=stageDataAvailable?(buildPlantContainerElement(cards,rawLayout.elements||[])||existingContainer):existingContainer;
   const shouldRestorePlantGroup=stageDataAvailable||savedPlantIds.length>0;
   const groupCards=shouldRestorePlantGroup?cards:[];
   const groupContainer=shouldRestorePlantGroup?(buildPlantContainerElement(groupCards,rawLayout.elements||[])||container):container;
   const elements=shouldRestorePlantGroup?[...(rawLayout.elements||[]).filter(item=>!item.id.startsWith("plant-card-")&&item.id!==PLANT_CONTAINER_ID),...(groupContainer?[{...groupContainer,type:"group",childIds:groupCards.map(item=>item.id)}]:[]),...groupCards.map(item=>({...item,parentId:PLANT_CONTAINER_ID,groupId:PLANT_CONTAINER_ID}))]:[...(rawLayout.elements||[])];
   const withWaveProgress=elements.some(item=>item.id==="wave-progress-bar")?elements:[...elements,{id:"wave-progress-bar",label:"شريط تقدم الموجات",icon:"📊",x:560,y:82,width:620,height:30,visible:true,opacity:1,rotation:0,z:47,waveProgressBar:true}];
   const layout={...rawLayout,plantCardIds:groupCards.map(item=>item.plantId),groups:{...(rawLayout.groups||{}),[PLANT_CONTAINER_ID]:{id:PLANT_CONTAINER_ID,type:"group",childIds:groupCards.map(item=>item.id)}},elements:withWaveProgress.map(item=>{if(item.id==="custom-image"||item.id.startsWith("custom-image-"))return {...item,z:0,decorativeLayer:"background"};return item;}).filter(item=>item.id!=="battlefield"&&item.id!=="plant-tray"&&!isLegacyStandaloneAudio(item.id))};
   const loadedDocument={...layout,stage:n,background:layout.background||""};
   setDoc(loadedDocument);
   loadedDocSignature.current=JSON.stringify(loadedDocument);
   setHeadSha(draft?.headSha||layoutPayload?.headSha||null);
   const remoteLayouts=layoutPayload?.layouts&&typeof layoutPayload.layouts==="object"?layoutPayload.layouts:{};
   const nextBaseLayouts=draft?.baseLayouts&&typeof draft.baseLayouts==="object"?{...draft.baseLayouts}:draft?{}:{...remoteLayouts};
   if(!draftChangedStages.includes(String(n))&&!Object.prototype.hasOwnProperty.call(nextBaseLayouts,String(n)))nextBaseLayouts[String(n)]=remoteLayouts[String(n)]??null;
   setBaseLayouts(nextBaseLayouts);
   const mergedLayoutsRaw=layoutPayload?.layouts&&typeof layoutPayload.layouts==="object"?{...layoutPayload.layouts,...Object.fromEntries(draftChangedStages.filter(key=>draft?.layouts?.[key]).map(key=>[key,draft.layouts[key]]))}:(draft?.layouts||{[String(n)]:layout});
   const mergedLayouts=Object.fromEntries(Object.entries(mergedLayoutsRaw).map(([key,value])=>[key,{...value,elements:(value.elements||[]).filter(item=>item.id!=="plant-tray"&&!isLegacyStandaloneAudio(item.id))}]));setAllLayouts(mergedLayouts);
   if(assetWarning)setNotice(assetWarning);
   setReady(true);setSelected((groupCards[0]?.id)||PLANT_CONTAINER_ID);
  }catch(error){
   setStageConfigured(false);setStageAvailabilityKnown(false);
   setNotice(error.message||"تعذر تحميل معاينة المرحلة");setHeadSha(null);setAllLayouts({});
   setDoc({...initial(),stage:n});setPlantCards([]);setAvailablePlantCards([]);
  }finally{setBusy(false);}
 },[]);
 // This effect starts asynchronous API reads; all state updates happen after those requests resolve.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{load(stage);},[stage,load]);
 useEffect(()=>{
  if(!ready)return;
  const documentValue={...doc,stage};
  const signature=JSON.stringify(documentValue);
  if(signature===loadedDocSignature.current)return;
  const timeout=window.setTimeout(async()=>{
   if(signature===loadedDocSignature.current)return;
   autoSavingRef.current=true;
   try{
    const previous=await loadBattleHudDraft().catch(()=>null);
    if(signature===loadedDocSignature.current)return;
    const layouts={...allLayouts,[String(stage)]:documentValue};
    const changedStages=[...new Set([...(previous?.changedStages||[]),String(stage)])];
    const savedBaseLayouts={...(previous?.baseLayouts&&typeof previous.baseLayouts==="object"?previous.baseLayouts:{}),...baseLayouts};
    await saveBattleHudDraft({version:1,layouts,changedStages,headSha,baseLayouts:savedBaseLayouts});
    loadedDocSignature.current=signature;
    setAllLayouts(layouts);
    setBaseLayouts(savedBaseLayouts);
    setNotice("تم حفظ التعديلات تلقائياً محلياً. لن تُزامن إلى GitHub أو تُنشر للاعبين إلا من مركز الإصدار.");
   }catch(error){setNotice(error.message||"تعذر الحفظ التلقائي للمسودة المحلية.");}
   finally{autoSavingRef.current=false;}
  },700);
  return()=>window.clearTimeout(timeout);
 },[doc,stage,ready,allLayouts,baseLayouts,headSha]);
 useEffect(()=>{
  if(!stageConfigured||!stageAvailabilityKnown||busy)return;
  const timeout=window.setTimeout(()=>{
   setBattleFrameError(current=>current||"لم تؤكد ساحة Phaser جاهزيتها خلال 25 ثانية. تحقق من أخطاء تحميل اللعبة.");
  },25000);
  const handleBattleFrameMessage=event=>{
   if(event.origin!==window.location.origin||event.source!==iframeRef.current?.contentWindow)return;
   if(event.data?.type==="farm-studio-battle-hud-bindings"&&Number(event.data.stage)===stage){
    setBattleFrameBindings(Array.isArray(event.data.elements)?event.data.elements:[]);
    setBattleFrameMissing(Array.isArray(event.data.missing)?event.data.missing:[]);
   }
   if(event.data?.type==="farm-studio-battle-scene-ready"&&Number(event.data.stage)===stage){
    window.clearTimeout(timeout);
    setBattleFrameError("");
    setBattleFrameReady(true);
   }
   if(event.data?.type==="farm-studio-battle-scene-error"&&Number(event.data.stage)===stage){
    window.clearTimeout(timeout);
    setBattleFrameReady(false);
    setBattleFrameError("تعذر تشغيل معاينة Phaser ("+(event.data.phase||"runtime")+"): "+(event.data.message||"خطأ غير محدد"));
   }
  };
  window.addEventListener("message",handleBattleFrameMessage);
  return()=>{window.clearTimeout(timeout);window.removeEventListener("message",handleBattleFrameMessage);};
 },[stage,battleFrameAttempt,stageConfigured,stageAvailabilityKnown,busy,battleTestMode]);
 useEffect(()=>{
  if(!battleFrameReady)return;
  iframeRef.current?.contentWindow?.postMessage({type:"farm-studio-battle-hud-layout",stage,layout:{...doc,stage}},window.location.origin);
 },[battleFrameReady,doc,stage]);
 useEffect(()=>{
  if(!battleFrameReady)return;
  // A freshly loaded frame starts clean; do not tie this to document changes,
  // because every pointer-move updates the document while a drag is active.
  iframeRef.current?.contentWindow?.postMessage({type:"farm-studio-battle-hud-editor-grid",stage,visible:false},window.location.origin);
 },[battleFrameReady,stage,battleFrameAttempt]);
 useEffect(()=>{
  if(previewMode)iframeRef.current?.contentWindow?.postMessage({type:"farm-studio-battle-hud-editor-grid",stage,visible:false},window.location.origin);
 },[previewMode,stage]);
 const boundElementById=new Map(battleFrameBindings.map(item=>[item.id,item]));
  const handlePlantGroupPointerDown=e=>{
  if(plantGroupLocked){
   e.preventDefault();e.stopPropagation();
   unlockPlantControls();
   return;
  }
  if(plantContainer)pointerDown(e,plantContainer);
 };
 const pointerDown=(e,item,mode="move")=>{
  e.preventDefault();e.stopPropagation();
  if(item.locked){setSelected(item.id);setTab("properties");setNotice("هذا العنصر مقفل. فُتحت خصائصه لتتمكن من إلغاء القفل ثم تحريكه أو تغيير حجمه.");return;}
  const scale=Number.isFinite(zoom)&&zoom>0?zoom:1;
  setSelected(item.id);
  iframeRef.current?.contentWindow?.postMessage({type:"farm-studio-battle-hud-editor-grid",stage,visible:true},window.location.origin);
  drag.current={id:item.id,mode,pointerId:e.pointerId,x:e.clientX,y:e.clientY,originX:item.x,originY:item.y,originWidth:item.width,originHeight:item.height,scale};
  // Window-level pointer listeners own the full drag lifecycle. Do not capture on
  // the editor overlay: its hit targets are re-rendered as the layout changes.
  document.documentElement.classList.add("bh-hud-dragging");
 };
 const pointerMove=useCallback(e=>{
  const d=drag.current;
  if(!d||d.pointerId!==e.pointerId)return;
  e.preventDefault();
  const dx=(e.clientX-d.x)/d.scale,dy=(e.clientY-d.y)/d.scale;
  if(d.mode==="resize"){
   const patch={width:Math.round(Math.max(24,d.originWidth+dx)),height:Math.round(Math.max(24,d.originHeight+dy))};
   if(d.id===PLANT_CONTAINER_ID)updatePlantContainer(patch);else update(d.id,patch);
  }else{
   const patch={x:Math.round(Math.max(0,Math.min(W,d.originX+dx))),y:Math.round(Math.max(0,Math.min(H,d.originY+dy)))};
   if(d.id===PLANT_CONTAINER_ID)updatePlantContainer(patch);else update(d.id,patch);
  }
 },[update,updatePlantContainer]);
 const pointerUp=useCallback(e=>{
  if(drag.current&&e?.pointerId!==undefined&&drag.current.pointerId!==e.pointerId)return;
  drag.current=null;
  document.documentElement.classList.remove("bh-hud-dragging");
  iframeRef.current?.contentWindow?.postMessage({type:"farm-studio-battle-hud-editor-grid",stage,visible:false},window.location.origin);
 },[stage]);
 // Keep the entire drag lifecycle on window. React updates card geometry during
 // pointermove, so a captured/replaced overlay target must never own pointer state.
 useEffect(()=>{
  window.addEventListener("pointermove",pointerMove,{passive:false});
  window.addEventListener("pointerup",pointerUp);
  window.addEventListener("pointercancel",pointerUp);
  window.addEventListener("blur",pointerUp);
  return()=>{
   window.removeEventListener("pointermove",pointerMove);
   window.removeEventListener("pointerup",pointerUp);
   window.removeEventListener("pointercancel",pointerUp);
   window.removeEventListener("blur",pointerUp);
   drag.current=null;
   document.documentElement.classList.remove("bh-hud-dragging");
  };
 },[pointerMove,pointerUp]);
 const add=(base)=>{let id;do{nextElementId.current+=1;id=base.id+"-"+nextElementId.current;}while(doc.elements.some(item=>item.id===id));const copy={...base,id,label:base.label+" (جديد)",x:W/2,y:H/2,action:base.id==="custom-button"?"pause":undefined};setDoc(d=>({...d,elements:[...d.elements,copy]}));setSelected(copy.id);};
  const uploadBackground=file=>{if(!file)return;const reader=new FileReader();reader.onload=()=>setDoc(d=>({...d,background:String(reader.result),backgroundName:file.name}));reader.readAsDataURL(file);};
 const uploadElementImage=(file,replaceId=null)=>{
  if(!file)return;
  if(!file.type.startsWith("image/")){setNotice("اختر ملف صورة صالحاً.");return;}
  if(file.size>8*1024*1024){setNotice("حجم صورة العنصر يجب ألا يتجاوز 8 ميغابايت.");return;}
  const reader=new FileReader();
  reader.onerror=()=>setNotice("تعذرت قراءة ملف الصورة.");
  reader.onload=()=>{
   const source=String(reader.result||"");
   const probe=new Image();
   probe.onerror=()=>setNotice("تعذر فتح الصورة المختارة.");
   probe.onload=()=>{
    if(replaceId){
     update(replaceId,{asset:source,assetName:file.name});
     setNotice("تم استبدال صورة العنصر. احفظ المعاينة لتثبيت التعديل.");
     return;
    }
    let id;
    do{nextElementId.current+=1;id="custom-image-"+nextElementId.current;}while(doc.elements.some(item=>item.id===id));
    const fit=Math.min(1,320/Math.max(1,probe.naturalWidth),240/Math.max(1,probe.naturalHeight));
    const width=Math.max(24,Math.round(probe.naturalWidth*fit)),height=Math.max(24,Math.round(probe.naturalHeight*fit));
    const item={id,label:file.name.replace(/\.[^.]+$/,"")||"صورة خلفية",icon:"🖼",x:W/2,y:H/2,width,height,aspectRatio:probe.naturalWidth/Math.max(1,probe.naturalHeight),visible:true,opacity:1,rotation:0,z:0,decorativeLayer:"background",asset:source,assetName:file.name,fit:"contain",plantCardsFrame:false,waveProgressFrame:false};
    setDoc(d=>({...d,elements:[...d.elements,item]}));
    setSelected(id);setTab("properties");setNotice("أضيفت الصورة كعنصر مستقل. اسحبها أو غيّر حجمها ثم احفظ المعاينة.");
   };
   probe.src=source;
  };
  reader.readAsDataURL(file);
 };
 const save=async()=>{if(!ready){setNotice("تعذر تحميل التصميم الحالي؛ أعد تحميل المرحلة قبل الحفظ.");return false;}setBusy(true);setNotice("");try{const layouts={...allLayouts,[String(stage)]:{...doc,stage}};const previous=await loadBattleHudDraft().catch(()=>null);const changedStages=[...new Set([...(previous?.changedStages||[]),String(stage)])];const savedBaseLayouts={...(previous?.baseLayouts&&typeof previous.baseLayouts==="object"?previous.baseLayouts:{}),...baseLayouts};await saveBattleHudDraft({version:1,layouts,changedStages,headSha,baseLayouts:savedBaseLayouts});loadedDocSignature.current=JSON.stringify({...doc,stage});setAllLayouts(layouts);setBaseLayouts(savedBaseLayouts);setNotice("تم حفظ المسودة محلياً فقط. ستتم مزامنتها عند النشر من مركز الإصدار.");return true;}catch(e){setNotice(e.message||"تعذر حفظ المسودة المحلية.");return false;}finally{setBusy(false);}};
 const toggleBattleTest=async()=>{if(battleTestMode){setBattleTestMode(false);setBattleFrameReady(false);setBattleFrameError("");setBattleFrameBindings([]);setBattleFrameMissing([]);return;}if(!ready||!stageConfigured){setNotice("لا يمكن اختبار هذه المرحلة قبل تحميل بيانات معركة صالحة.");return;}const saved=await save();if(!saved)return;setPreviewMode(false);setBattleFrameReady(false);setBattleFrameError("");setBattleFrameBindings([]);setBattleFrameMissing([]);setBattleTestMode(true);};
 const exportDoc=()=>{const blob=new Blob([JSON.stringify({...doc,stage},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="battle-hud-stage-"+stage+".json";a.click();URL.revokeObjectURL(url);};
 const importDoc=e=>{const file=e.target.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const value=JSON.parse(String(reader.result));if(!Array.isArray(value.elements))throw Error();setDoc({...value,stage});setNotice("تم تحميل التصميم");}catch{setNotice("ملف التصميم غير صالح");}};reader.readAsText(file);e.target.value="";};
 const reset=()=>{if(confirm("إعادة عناصر هذه المرحلة إلى التخطيط الافتراضي؟")){const base=initial();const cards=buildPlantCardElements(plantCards);const container=buildPlantContainerElement(cards);setDoc({...base,stage,plantCardIds:cards.map(item=>item.plantId),elements:[...base.elements,...(container?[container]:[]),...cards]});}};
  const autoArrange=()=>{
   const topPositions={
    energy:{x:76,y:36,width:108,height:44},
    score:{x:210,y:36,width:100,height:44},
    health:{x:344,y:36,width:104,height:44},
    "stage-progress":{x:480,y:36,width:112,height:44},
    defeated:{x:620,y:36,width:112,height:44},
    wave:{x:770,y:36,width:154,height:42},
    "monster-count":{x:940,y:36,width:104,height:42},
    menu:{x:1060,y:36,width:44,height:44}
   };
   const cards=doc.elements.filter(item=>item.id.startsWith("plant-card-")).sort((a,b)=>a.x-b.x);
   const count=cards.length;
   const frame=doc.elements.find(item=>item.plantCardsFrame===true);
   const frameWidth=frame?Math.max(260,Math.min(640,Number(frame.width)||420)):0;
   const frameHeight=frame?Math.max(90,Math.min(240,Number(frame.height)||150)):0;
   const cardWidth=frame&&count?Math.max(36,Math.min(84,(frameWidth-36-(count-1)*6)/count)):84;
   const cardHeight=Math.round(cardWidth*1.28);
   const cardGap=cardWidth+6;
   const trayWidth=frame?frameWidth+28:Math.max(150,count*90+36);
   const trayHeight=frame?frameHeight+24:148;
   const cardCenterY=185;
   const nextElements=doc.elements.map(item=>{
    if(topPositions[item.id])return {...item,...topPositions[item.id]};
    if(item.id==="wave-progress-bar")return {...item,x:560,y:70,width:620,height:28};
    if(item.id===PLANT_CONTAINER_ID)return {...item,x:560,y:cardCenterY,width:trayWidth,height:trayHeight,z:8};
    if(item.id.startsWith("plant-card-")){
     const index=cards.findIndex(card=>card.id===item.id);
     return {...item,x:560+(index-(count-1)/2)*cardGap,y:cardCenterY,width:cardWidth,height:cardHeight,z:10};
    }
    if(item.id.startsWith("custom-image-")&&item.plantCardsFrame)return {...item,x:560,y:cardCenterY,width:trayWidth,height:trayHeight};
    return item;
   });
   setDoc(d=>({...d,elements:nextElements}));
   const firstCard=cards[0]?.id;
   setSelected(firstCard||PLANT_CONTAINER_ID);
   setNotice("تم تنظيم العدادات وشريط الموجة وبطاقات النباتات. راجع المعاينة ثم احفظ المسودة.");
  };
 return <main className="bh-editor" dir="rtl">
  <header className="bh-head"><div><small>FARM VS MONSTERS · STUDIO</small><h1>محرر شاشة المعركة</h1><p>صمّم عناصر الشاشة وعاين المعركة الحقيقية. كل حفظ يبقى محلياً حتى تستخدم مركز الإصدار.</p></div><nav className="studio-page-editor-tabs" aria-label="محررات صفحات اللعبة"><Link href="/studio/battle-hud" className="studio-page-editor-tab is-active" aria-current="page">محرر شاشة المعركة</Link><Link href="/studio/plant-selection" className="studio-page-editor-tab">اختر نباتاتك!</Link></nav><div className="bh-actions"><Link href="/studio/release">مركز الإصدار</Link><Link href="/studio">العودة إلى Studio</Link><button onClick={save} aria-label="حفظ محلي" disabled={busy||!ready} title={ready?"حفظ المسودة محلياً على هذا الجهاز؛ المزامنة من مركز الإصدار فقط":"انتظر تحميل تصميم المرحلة أولاً"}>حفظ المسودة محلياً</button></div></header>
  <div className="bh-workflow" aria-label="سير عمل تصميم شاشة المعركة"><span className="bh-workflow-step done">١ · تصميم العناصر</span><span className={"bh-workflow-step "+(previewMode&&battleFrameReady?"done":"current")}>٢ · معاينة Phaser الفعلية</span><span className={"bh-workflow-step "+(previewMode&&battleFrameReady?"current":"")}>٣ · حفظ محلي</span><span className="bh-workflow-step">٤ · النشر من مركز الإصدار</span></div><section className="bh-toolbar"><label>المرحلة <select value={stage} onChange={e=>{setBattleFrameReady(false);setBattleFrameError("");setBattleFrameBindings([]);setBattleFrameMissing([]);setStageAvailabilityKnown(false);setStageConfigured(false);setStage(Number(e.target.value));}}>{Array.from({length:100},(_,i)=><option key={i+1} value={i+1}>المرحلة {i+1}</option>)}</select></label><label>تكبير مساحة العمل <input type="range" min=".35" max="1" step=".05" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/><b>{Math.round(zoom*100)}%</b></label><button type="button" className="bh-auto-arrange" onClick={autoArrange} disabled={!ready||busy}>✦ تنظيم تلقائي للواجهة</button><button type="button" onClick={selectPlantContainer} disabled={!ready||busy}>تحديد حاوية بطاقات النباتات</button><button type="button" onClick={unlockPlantControls} disabled={!ready||busy}>إظهار وفتح قفل بطاقات النباتات</button><button onClick={()=>setPreviewMode(v=>!v)}>{previewMode?"العودة إلى التحرير":"معاينة بدون علامات التحرير"}</button><button onClick={exportDoc}>تصدير التصميم</button><label className="bh-file-button">استيراد تصميم<input type="file" accept=".json,application/json" onChange={importDoc}/></label><label className="bh-file-button">تغيير خلفية المرحلة<input type="file" accept="image/*" onChange={e=>uploadBackground(e.target.files?.[0])}/></label><label className="bh-file-button">رفع صورة عنصر<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" onChange={e=>{uploadElementImage(e.target.files?.[0]);e.target.value="";}}/></label>{doc.background&&<button onClick={()=>setDoc(d=>({...d,background:"",backgroundName:""}))}>استعادة خلفية المرحلة الأصلية</button>}<button className="danger" onClick={reset}>إعادة ضبط المرحلة</button>{notice&&<span className="bh-notice">{notice}</span>}</section>
  <div className="bh-workspace"><aside className="bh-sidebar"><div className="bh-tabs"><button className={tab==="properties"?"active":""} onClick={()=>setTab("properties")}>خصائص العنصر</button><button className={tab==="library"?"active":""} onClick={()=>setTab("library")}>العناصر</button><button className={tab==="layers"?"active":""} onClick={()=>setTab("layers")}>الطبقات</button></div>
   {tab==="layers"?<div className="bh-layers"><p>رتّب عناصر شاشة المعركة حسب الطبقة، وأخفِ العناصر أو أظهرها دون حذفها.</p>{LAYER_GROUPS.map(group=>{const items=doc.elements.filter(item=>layerGroupFor(item)===group.id).sort((a,b)=>(Number(b.z)||0)-(Number(a.z)||0));return items.length?<section className="bh-layer-group" key={group.id}><h4>{group.label}</h4>{items.map(item=><div className={"bh-layer-row"+(selected===item.id?" selected":"")} key={item.id}><button className="bh-layer-select" onClick={()=>{setSelected(item.id);setTab("properties");}}>{item.icon} {item.label}</button><button type="button" aria-label={(item.locked?"فتح قفل ":"قفل ")+item.label} title={item.locked?"فتح القفل":"قفل العنصر"} onClick={()=>toggleLock(item.id)}>{item.locked?"🔒":"🔓"}</button><button type="button" aria-label={(item.visible?"إخفاء ":"إظهار ")+item.label} title={item.visible?"إخفاء العنصر":"إظهار العنصر"} disabled={item.locked} onClick={()=>update(item.id,{visible:!item.visible})}>{item.visible?"◉":"○"}</button>{!item.id.startsWith("custom-image-")&&<><button type="button" aria-label={"رفع طبقة "+item.label} title="رفع الطبقة" disabled={item.locked} onClick={()=>moveLayer(item.id,-1)}>↑</button><button type="button" aria-label={"خفض طبقة "+item.label} title="خفض الطبقة" disabled={item.locked} onClick={()=>moveLayer(item.id,1)}>↓</button></>}</div>)}</section>:null;})}</div>:tab==="library"? <div className="bh-library"><p>اختر عنصراً لإضافته إلى شاشة المعركة. يمكنك إضافة أكثر من نسخة.</p>{CATALOG.map(item=><button key={item.id} onClick={()=>add(item)}><b>{item.icon}</b><span>{item.label}</span><i>+</i></button>)}</div>:
   current?<div className="bh-properties"><h3>{current.icon} {current.label}</h3><button type="button" className="bh-lock-toggle" aria-pressed={Boolean(current.locked)} onClick={()=>toggleLock(current.id)}>{current.locked?"🔓 فتح قفل العنصر":"🔒 قفل العنصر"}</button>{current.locked&&<p className="bh-help" role="status">العنصر مقفل: لا يمكن تحريكه أو تغيير حجمه أو تعديل خصائصه حتى تفتح القفل.</p>}<fieldset disabled={Boolean(current.locked)} style={{border:0,padding:0,margin:0,minWidth:0,width:"100%"}}>{current.id===PLANT_CONTAINER_ID?<><p className="bh-help">هذا الإطار يجمع كل بطاقات النباتات. حرّكه أو غيّر حجمه لتتحرك البطاقات وتتغير أبعادها معاً.</p><div className="bh-number-grid">{[["X","x"],["Y","y"],["العرض","width"],["الارتفاع","height"]].map(([label,key])=><label key={key}>{label}<input type="number" min={key==="width"||key==="height"?80:0} value={current[key]} onChange={e=>updatePlantContainer({[key]:Math.max(key==="width"||key==="height"?80:0,Number(e.target.value))})}/></label>)}</div><div className="bh-plant-card-actions"><select aria-label="اختر النبتة الجديدة" value={newPlantId} onChange={e=>setNewPlantId(e.target.value)} disabled={doc.elements.filter(item=>item.id.startsWith("plant-card-")).length>=6}>{availablePlantCards.filter(plant=>!doc.elements.some(item=>item.id.startsWith("plant-card-")&&item.plantId===plant.id)).map(plant=><option key={plant.id} value={plant.id}>{plant.name}</option>)}</select><button type="button" onClick={addPlantCard} disabled={doc.elements.filter(item=>item.id.startsWith("plant-card-")).length>=6||!availablePlantCards.some(item=>item.id===newPlantId)}>＋ إضافة بطاقة نبات</button><button type="button" className="bh-delete" onClick={removeLastPlantCard} disabled={!doc.elements.some(item=>item.id.startsWith("plant-card-"))}>− إزالة آخر بطاقة</button><span>{doc.elements.filter(item=>item.id.startsWith("plant-card-")).length} / 6 بطاقات</span>{doc.elements.filter(item=>item.id.startsWith("plant-card-")).length===0&&<span className="bh-empty-note">الحاوية جاهزة، لكن لا توجد بطاقات بعد. اختر نبتة من القائمة ثم اضغط «إضافة بطاقة نبات».</span>}</div></>:<><label>اسم العنصر<input value={current.label} onChange={e=>update(current.id,{label:e.target.value})}/></label>{current.id==="wave-progress-bar"&&<p className="bh-help">هذا هو الشريط الأخضر البرمجي نفسه. اسحبه من المعاينة لتغيير موضعه، واسحب مقبض الزاوية لتغيير حجمه. لا تحتاج إلى رفع صورة للتحكم به؛ صورة الإطار اختيارية ومستقلة.</p>}{current.id.startsWith("custom-image-")&&<><p className="bh-help">هذه صورة خلفية للمعركة: تظهر فوق خلفية ساحة المعركة مباشرة وتحت بطاقات النباتات والأزرار وكل العناصر البرمجية، ولا تحجب وظائفها.</p><label>استبدال صورة العنصر<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" onChange={e=>{uploadElementImage(e.target.files?.[0],current.id);e.target.value="";}}/></label>{current.asset&&<img src={current.asset} alt={current.label} className="bh-element-image-preview"/>}<label className="bh-check"><input type="checkbox" checked={current.waveProgressFrame===true} onChange={e=>update(current.id,{waveProgressFrame:e.target.checked,plantCardsFrame:e.target.checked?false:current.plantCardsFrame})}/> استخدام كإطار لشريط الموجات</label><label className="bh-check"><input type="checkbox" checked={current.plantCardsFrame===true} onChange={e=>update(current.id,{plantCardsFrame:e.target.checked,waveProgressFrame:e.target.checked?false:current.waveProgressFrame})}/> استخدام كإطار لحاوية بطاقات النباتات</label></>}<div className="bh-number-grid">{[["X","x"],["Y","y"],["العرض","width"],["الارتفاع","height"],["الدوران","rotation"],["ترتيب الطبقة","z"]].filter(([label,key])=>!(current.id.startsWith("custom-image-")&&key==="z")).map(([label,key])=><label key={key}>{label}<input type="number" value={current[key]} onChange={e=>update(current.id,{[key]:Number(e.target.value)})}/></label>)}</div>{current.id.startsWith("custom-button")&&<label>وظيفة الزر<select value={current.action||"pause"} onChange={e=>update(current.id,{action:e.target.value})}><option value="pause">إيقاف اللعبة</option><option value="settings">الإعدادات</option><option value="speed">سرعة اللعبة</option><option value="audio">الصوت</option><option value="journal">سجل المزرعة</option><option value="inventory">المخزون</option><option value="plants">النباتات</option><option value="phases">المراحل</option><option value="monsters">الوحوش</option></select></label>}<label className="bh-check"><input type="checkbox" checked={current.visible} onChange={e=>update(current.id,{visible:e.target.checked})}/> إظهار العنصر</label><button className="bh-delete" onClick={()=>{if(current.id.startsWith("plant-card-"))removePlantCard(current.id);else setDoc(d=>({...d,elements:d.elements.filter(x=>x.id!==current.id)}));setSelected("");}}>حذف العنصر</button><p className="bh-help">اسحب العنصر داخل مساحة المعاينة لتغيير موضعه. استخدم حقول العرض والارتفاع لضبط حجمه بدقة.</p></>}</fieldset></div>:<div className="bh-empty bh-inspector-empty"><b>لم يتم تحديد عنصر</b><span>اختر عنصراً من ساحة المعركة لتعديل موضعه وحجمه وخصائصه. اسحب العنصر للتحريك واسحب المقبض الأخضر لتغيير الحجم.</span>{plantCards.length===0&&<span className="bh-empty-note">لا توجد بطاقات نباتات مرتبطة بهذه المرحلة حالياً. أضف النباتات أولاً من إعدادات المرحلة حتى تظهر بطاقاتها هنا.</span>}</div>}
  </aside>
  <section className="bh-stage"><div className="bh-stage-top"><b>ساحة المعركة الفعلية · المرحلة {stage}</b><span>{busy?"جارٍ تحميل بيانات المرحلة…":!stageAvailabilityKnown?"تعذر التحقق من إعدادات المرحلة":!stageConfigured?"بيانات المعركة لهذه المرحلة غير مهيأة":battleFrameError?"تعذر تشغيل Phaser":battleFrameReady?"اتصال Phaser جاهز · عناصر اللعبة الفعلية":"جارٍ تحميل عناصر اللعبة الفعلية…"}</span></div>{battleFrameError&&<div className="bh-preview-error" role="alert"><span>{battleFrameError}</span><button type="button" onClick={()=>{setBattleFrameReady(false);setBattleFrameError("");setBattleFrameBindings([]);setBattleFrameMissing([]);setBattleFrameAttempt(value=>value+1);}}>إعادة تشغيل المعاينة</button></div>}<div className="bh-viewport"><button type="button" className={"bh-battle-test-toggle"+(battleTestMode?" active":"")} onClick={toggleBattleTest} disabled={busy} aria-pressed={battleTestMode}>{battleTestMode?"إنهاء الاختبار":"▶ اختبار المعركة"}</button><div className="bh-canvas" ref={canvasRef} style={{width:W*zoom,height:H*zoom}} onClick={e=>{if(e.target===e.currentTarget)setSelected("");}}>
   {busy?<div className="bh-stage-loading" role="status">جارٍ تحميل بيانات المرحلة…</div>:stageConfigured?<iframe ref={iframeRef} className={"bh-live-battle"+(previewMode?" bh-live-battle-interactive":"")+(battleTestMode?" bh-live-battle-test-mode":"")} data-stage={stage} key={stage+"-"+battleFrameAttempt+"-"+(battleTestMode?"test":"editor")} src={battleTestMode?"/game?stage="+stage+"&studioPlaytest=1&studioHudPreview=1":"/game?stage="+stage+"&studioHudPreview=1&studioHudEditor=1"} title={"ساحة المعركة الحقيقية للمرحلة "+stage} tabIndex={previewMode||battleTestMode?0:-1} aria-hidden={!previewMode&&!battleTestMode} />:stageAvailabilityKnown?<div className="bh-stage-unavailable" role="status"><b>هذه المرحلة غير مهيأة للعب بعد</b><span>لا توجد لها بيانات مرحلة معتمدة في Studio (الخلفية، النباتات، والموجات). يمكنك إعداد تصميم HUD وحفظه، وستظهر المعاينة الحقيقية عند إضافة بيانات المرحلة.</span></div>:<div className="bh-stage-unavailable" role="alert"><b>تعذر التحقق من إعدادات المرحلة</b><span>لم نتمكن من قراءة بيانات المرحلة من Studio؛ لم نعرض ساحة افتراضية حتى لا تبدو المعاينة كأنها مرحلة حقيقية.</span></div>}
   {!previewMode&&!battleTestMode&&<div className="bh-editor-hit-layer" aria-label="طبقة تحديد عناصر HUD">{doc.elements.filter(e=>e.visible).map(e=><button key={e.id} type="button" aria-label={e.label} className={"bh-object bh-hit-target "+(e.id===PLANT_CONTAINER_ID?"bh-plant-cards-container":"")+(e.id.startsWith("plant-card-")?" bh-plant-card-hit-target":"")+(e.plantCardsFrame===true?" bh-plant-cards-frame":"")+(selected===e.id?" selected":"")+(e.locked?" locked":"")} style={{left:e.x*zoom,top:e.y*zoom,width:e.width*zoom,height:e.height*zoom,opacity:1,transform:"translate(-50%,-50%) rotate("+e.rotation+"deg)",zIndex:e.id===PLANT_CONTAINER_ID?10000:e.plantCardsFrame===true?0:e.id.startsWith("plant-card-")?20000:10+(Number(e.z)||0),pointerEvents:"auto"}} onPointerDown={ev=>pointerDown(ev,e)} onClick={ev=>{ev.stopPropagation();setSelected(e.id);}} title={e.label} data-live-value={boundElementById.get(e.id)?.liveValue||undefined} data-plant-id={boundElementById.get(e.id)?.plantId||undefined} data-plant-cost={boundElementById.get(e.id)?.plantCost||undefined} data-plant-texture={boundElementById.get(e.id)?.plantTextureKey||undefined} data-plant-artwork-visible={boundElementById.get(e.id)?.plantArtworkVisible?"true":"false"} data-live-x={boundElementById.get(e.id)?.x??undefined} data-live-y={boundElementById.get(e.id)?.y??undefined} data-live-width={boundElementById.get(e.id)?.width??undefined} data-live-height={boundElementById.get(e.id)?.height??undefined}>
    {selected===e.id&&!e.locked&&e.id!==PLANT_CONTAINER_ID&&<i className="bh-resize-handle" onPointerDown={ev=>pointerDown(ev,e,"resize")} title="تغيير الحجم بالماوس"/>}
   </button>)}{!previewMode&&!battleTestMode&&plantContainer&&<button type="button" aria-label="تحريك مجموعة بطاقات النباتات" className={"bh-plant-group-drag-handle"+(plantGroupLocked?" locked":"")} style={{left:plantContainer.x*zoom,top:(plantContainer.y-plantContainer.height/2+8)*zoom}} onPointerDown={handlePlantGroupPointerDown} title={plantGroupLocked?"اضغط هنا لفتح قفل الحاوية وكل بطاقاتها، ثم اسحبها للتحريك":"اسحب هذا المقبض لتحريك كل بطاقات النباتات"}>{plantGroupLocked?"🔓 اضغط لفتح القفل":"⠿ اسحب لتحريك المجموعة"}</button>}{!previewMode&&!battleTestMode&&current?.id===PLANT_CONTAINER_ID&&!current.locked&&<button type="button" aria-label="تغيير حجم حاوية بطاقات النباتات" className="bh-resize-handle bh-plant-group-resize-handle" style={{left:(current.x+current.width/2)*zoom,top:(current.y+current.height/2)*zoom}} onPointerDown={ev=>pointerDown(ev,current,"resize")} title="تغيير حجم حاوية بطاقات النباتات"/>}</div>}{!previewMode&&!battleTestMode&&battleFrameMissing.length>0&&<div className="bh-binding-warning" role="status">تعذر ربط {battleFrameMissing.length} عنصر HUD بمكونات Phaser الفعلية: {battleFrameMissing.map(item=>item.id+" ("+(item.reason||"سبب غير محدد")+")").join("، ")}</div>}</div></div></section></div>
 </main>;
}
