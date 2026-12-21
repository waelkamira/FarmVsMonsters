"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import "./battle-hud-editor.css";

const W=1120,H=700;
const CATALOG=[
 ["energy","عداد الطاقة","⚡",150,36,160,52],["score","النقاط","✦",240,36,100,52],["health","صحة المزرعة","♥",350,36,110,52],
 ["wave","مؤشر الموجة","🏁",600,38,190,48],["monster-count","عداد الوحوش","👾",820,38,100,48],["stage-progress","تقدم المرحلة","◉",930,38,100,48],
 ["plant-tray","لوحة النباتات","🌿",560,150,520,132],["plant-card-1","بطاقة النبات 1","🌳",470,150,82,100],["plant-card-2","بطاقة النبات 2","🌋",560,150,82,100],["plant-card-3","بطاقة النبات 3","🎃",650,150,82,100],
 ["pause","زر الإيقاف","Ⅱ",1010,38,58,58],["speed","زر السرعة","≫",1060,38,58,58],["settings","زر الإعدادات","⚙",1100,38,58,58],["menu","زر القائمة","☰",1060,38,58,58],
 ["message","رسالة الحالة","▤",560,575,650,70],["instruction","شريط الإرشادات","ⓘ",560,646,650,36],["shovel","أداة الإزالة","⛏",950,640,52,52],["boost","زر التعزيز","✧",1030,640,52,52],
 ["battlefield","مساحة المعركة","▦",560,390,850,410],["farmer","شخصية المزارع","🧑‍🌾",160,430,90,130]
].map(([id,label,icon,x,y,width,height])=>({id,label,icon,x,y,width,height,visible:true,opacity:1,rotation:0,z:10,asset:""}));
const clone=v=>JSON.parse(JSON.stringify(v));
function initial(){return {version:1,stage:1,canvas:{width:W,height:H},elements:CATALOG.map(x=>({...x}))};}
export default function BattleHudEditor(){
 const [stage,setStage]=useState(1),[doc,setDoc]=useState(initial),[selected,setSelected]=useState("plant-tray"),[zoom,setZoom]=useState(0.7),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[tab,setTab]=useState("properties"),[sha,setSha]=useState(null);
 const canvasRef=useRef(null),drag=useRef(null),fileRefs=useRef({});
 const current=doc.elements.find(e=>e.id===selected)||null;
 const update=useCallback((id,patch)=>setDoc(d=>({...d,elements:d.elements.map(e=>e.id===id?{...e,...patch}:e)})),[]);
 const load=useCallback(async(n)=>{setBusy(true);try{const r=await fetch("/api/studio/battle-hud?stage="+n,{cache:"no-store",credentials:"same-origin"});if(r.ok){const v=await r.json();setDoc(v.layout?.elements?.length?v.layout:{...initial(),stage:n});setSha(v.sha||null);}else {const v=await r.json().catch(()=>({}));throw Error(v.error||"تعذر تحميل التصميم من فرع Studio");}setSelected("plant-tray");}catch{setDoc({...initial(),stage:n});}finally{setBusy(false);}},[]);
 useEffect(()=>{load(stage);},[stage,load]);
 const pointerDown=(e,item)=>{e.preventDefault();e.stopPropagation();setSelected(item.id);const rect=canvasRef.current.getBoundingClientRect();drag.current={id:item.id,x:e.clientX,y:e.clientY,originX:item.x,originY:item.y,scale:rect.width/W};e.currentTarget.setPointerCapture?.(e.pointerId);};
 const pointerMove=e=>{if(!drag.current)return;const d=drag.current;update(d.id,{x:Math.round(Math.max(0,Math.min(W,d.originX+(e.clientX-d.x)/d.scale))),y:Math.round(Math.max(0,Math.min(H,d.originY+(e.clientY-d.y)/d.scale)))});};
 const pointerUp=()=>{drag.current=null;};
 const add=(base)=>{const copy={...base,id:base.id+"-"+Date.now(),label:base.label+" (جديد)",x:W/2,y:H/2};setDoc(d=>({...d,elements:[...d.elements,copy]}));setSelected(copy.id);};
 const upload=async(id,file)=>{if(!file)return;const reader=new FileReader();reader.onload=()=>update(id,{asset:String(reader.result),assetName:file.name});reader.readAsDataURL(file);};
 const save=async()=>{setBusy(true);setNotice("");try{const r=await fetch("/api/studio/battle-hud",{method:"PUT",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({stage,layout:{...doc,stage},sha})});const v=await r.json();if(!r.ok)throw Error(v.error||"تعذر حفظ التصميم");setSha(v.sha||null);setNotice("تم حفظ تصميم المرحلة "+stage+" على فرع Studio");}catch(e){setNotice(e.message);}finally{setBusy(false);}};
 const exportDoc=()=>{const blob=new Blob([JSON.stringify({...doc,stage},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="battle-hud-stage-"+stage+".json";a.click();URL.revokeObjectURL(url);};
 const importDoc=e=>{const file=e.target.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const value=JSON.parse(String(reader.result));if(!Array.isArray(value.elements))throw Error();setDoc({...value,stage});setNotice("تم تحميل التصميم");}catch{setNotice("ملف التصميم غير صالح");}};reader.readAsText(file);e.target.value="";};
 const reset=()=>{if(confirm("إعادة عناصر هذه المرحلة إلى التخطيط الافتراضي؟"))setDoc({...initial(),stage});};
 return <main className="bh-editor" dir="rtl">
  <header className="bh-head"><div><small>FARM VS MONSTERS · STUDIO</small><h1>محرر شاشة المعركة</h1><p>صمّم كل عناصر HUD لكل مرحلة بالسحب والإفلات، وارفع الرسومات والأزرار الخاصة بك.</p></div><div className="bh-actions"><Link href="/studio">العودة إلى Studio</Link><button onClick={save} disabled={busy}>حفظ تصميم المرحلة</button></div></header>
  <section className="bh-toolbar"><label>المرحلة <select value={stage} onChange={e=>setStage(Number(e.target.value))}>{Array.from({length:100},(_,i)=><option key={i+1} value={i+1}>المرحلة {i+1}</option>)}</select></label><label>تكبير مساحة العمل <input type="range" min=".35" max="1" step=".05" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/><b>{Math.round(zoom*100)}%</b></label><button onClick={exportDoc}>تصدير التصميم</button><label className="bh-file-button">استيراد تصميم<input type="file" accept=".json,application/json" onChange={importDoc}/></label><button className="danger" onClick={reset}>إعادة ضبط المرحلة</button>{notice&&<span className="bh-notice">{notice}</span>}</section>
  <div className="bh-workspace"><aside className="bh-sidebar"><div className="bh-tabs"><button className={tab==="properties"?"active":""} onClick={()=>setTab("properties")}>خصائص العنصر</button><button className={tab==="library"?"active":""} onClick={()=>setTab("library")}>العناصر</button></div>
   {tab==="library"? <div className="bh-library"><p>اختر عنصراً لإضافته إلى شاشة المعركة. يمكنك إضافة أكثر من نسخة.</p>{CATALOG.map(item=><button key={item.id} onClick={()=>add(item)}><b>{item.icon}</b><span>{item.label}</span><i>+</i></button>)}</div>:
   current?<div className="bh-properties"><h3>{current.icon} {current.label}</h3><label>اسم العنصر<input value={current.label} onChange={e=>update(current.id,{label:e.target.value})}/></label><div className="bh-number-grid">{[["X","x"],["Y","y"],["العرض","width"],["الارتفاع","height"],["الدوران","rotation"],["ترتيب الطبقة","z"]].map(([label,key])=><label key={key}>{label}<input type="number" value={current[key]} onChange={e=>update(current.id,{[key]:Number(e.target.value)})}/></label>)}</div><label>الشفافية <input type="range" min="0" max="1" step=".05" value={current.opacity} onChange={e=>update(current.id,{opacity:Number(e.target.value)})}/></label><label className="bh-check"><input type="checkbox" checked={current.visible} onChange={e=>update(current.id,{visible:e.target.checked})}/> إظهار العنصر</label><label className="bh-upload">رفع صورة / إطار / زر<input type="file" accept="image/*" onChange={e=>upload(current.id,e.target.files?.[0])}/></label>{current.asset&&<div className="bh-asset-preview"><img src={current.asset} alt="معاينة الأصل"/><button onClick={()=>update(current.id,{asset:"",assetName:""})}>إزالة الصورة</button></div>}<button className="bh-delete" onClick={()=>{setDoc(d=>({...d,elements:d.elements.filter(x=>x.id!==current.id)}));setSelected("");}}>حذف العنصر</button><p className="bh-help">اسحب العنصر داخل مساحة المعاينة لتغيير موضعه. استخدم حقول العرض والارتفاع لضبط حجمه بدقة.</p></div>:<p className="bh-empty">حدد عنصراً من المعاينة أو أضفه من مكتبة العناصر.</p>}
  </aside>
  <section className="bh-stage"><div className="bh-stage-top"><b>معاينة المرحلة {stage}</b><span>1120 × 700 · اسحب العناصر بالماوس</span></div><div className="bh-viewport"><div className="bh-canvas" ref={canvasRef} style={{width:W*zoom,height:H*zoom}} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onClick={()=>setSelected("")}>
   <div className="bh-backdrop"/>{doc.elements.filter(e=>e.visible).map(e=><button key={e.id} className={"bh-object "+(selected===e.id?"selected":"")} style={{left:e.x*zoom,top:e.y*zoom,width:e.width*zoom,height:e.height*zoom,opacity:e.opacity,transform:"translate(-50%,-50%) rotate("+e.rotation+"deg)",zIndex:e.z}} onPointerDown={ev=>pointerDown(ev,e)} onClick={ev=>{ev.stopPropagation();setSelected(e.id);}} title={e.label}>
    {e.asset?<img src={e.asset} alt=""/>:<><span>{e.icon}</span><small>{e.label}</small></>}
   </button>)}</div></div></section></div>
 </main>;
}
