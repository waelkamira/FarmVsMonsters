"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {loadPlantSelectionDraft,savePlantSelectionDraft} from "../../../game/studio/plantSelectionDraftStore.mjs";
import "./plant-selection-editor.css";

const REGIONS=[
 {id:"title",label:"العنوان"},
 {id:"selected",label:"النباتات المختارة"},
 {id:"plants",label:"مخزن النباتات"},
 {id:"monsters",label:"لوحة الوحوش"},
 {id:"actions",label:"أزرار أسفل الصفحة"}
];
const emptyLayout=()=>({version:1,regions:{},background:"",backgroundName:""});
export default function PlantSelectionEditor(){
 const frame=useRef(null),drag=useRef(null),[layout,setLayout]=useState(emptyLayout),[active,setActive]=useState("title"),[rects,setRects]=useState({}),[busy,setBusy]=useState(true),[notice,setNotice]=useState(""),[zoom,setZoom]=useState(1),[headSha,setHeadSha]=useState(null),[baseLayout,setBaseLayout]=useState(null);
 const refreshRects=useCallback(()=>{
  const doc=frame.current?.contentWindow?.document;if(!doc)return;
  const next={};
  for(const item of REGIONS){const el=doc.querySelector('[data-studio-layout-region="'+item.id+'"]');if(!el)continue;const r=el.getBoundingClientRect();const host=frame.current.getBoundingClientRect();next[item.id]={left:(r.left-host.left)/zoom,top:(r.top-host.top)/zoom,width:r.width/zoom,height:r.height/zoom};}
  setRects(next);
 },[zoom]);
 const send=useCallback((value)=>frame.current?.contentWindow?.postMessage({type:"fvm-plant-selection-layout",layout:value},window.location.origin),[]);
 useEffect(()=>{let activeEffect=true;(async()=>{try{const [draft,response]=await Promise.all([loadPlantSelectionDraft(),fetch("/api/studio/plant-selection",{cache:"no-store",credentials:"same-origin"})]);const remote=await response.json().catch(()=>({}));if(!response.ok)throw Error(remote.error||"تعذر قراءة نسخة قالب اختيار النباتات من فرع Studio.");if(!activeEffect)return;const baseSha=draft?.headSha||remote.headSha||null;const originalLayout=draft?.baseLayout??remote.layout??null;setHeadSha(baseSha);setBaseLayout(originalLayout);if(draft)setLayout({...emptyLayout(),...draft,headSha:baseSha,baseLayout:originalLayout});else setLayout({...emptyLayout(),headSha:baseSha,baseLayout:originalLayout,regions:remote.layout?.regions||{},background:remote.previewBackground||remote.layout?.background||""});}catch(e){if(activeEffect)setNotice(e.message);}finally{if(activeEffect)setBusy(false);}})();return()=>{activeEffect=false;};},[]);
 useEffect(()=>{if(!busy){send(layout);const id=window.setTimeout(refreshRects,500);return()=>window.clearTimeout(id);}},[busy,layout,send,refreshRects]);
 useEffect(()=>{const onMessage=e=>{if(e.origin!==window.location.origin||e.source!==frame.current?.contentWindow)return;if(e.data?.type==="fvm-plant-selection-layout-ready"){send(layout);window.setTimeout(refreshRects,500);}};window.addEventListener("message",onMessage);return()=>window.removeEventListener("message",onMessage);},[refreshRects,send,layout]);
 const persist=async(next)=>{const saved={...next,headSha,baseLayout};setLayout(saved);try{await savePlantSelectionDraft(saved);setNotice("حُفظت المسودة محلياً على هذا الجهاز. النشر متاح من مركز الإصدار فقط.");}catch(e){setNotice(e.message||"تعذر حفظ المسودة.");}};
 const upload=event=>{const file=event.target.files?.[0];event.target.value="";if(!file)return;if(!file.type.startsWith("image/")){setNotice("اختر ملف صورة صالحاً.");return;}if(file.size>900*1024){setNotice("حجم صورة القالب يجب ألا يتجاوز 900 كيلوبايت حتى يمكن مزامنتها بأمان.");return;}const reader=new FileReader();reader.onerror=()=>setNotice("تعذرت قراءة الصورة.");reader.onload=()=>{const image=new Image();image.onerror=()=>setNotice("الصورة غير صالحة.");image.onload=()=>{persist({...layout,background:String(reader.result),backgroundName:file.name,designWidth:image.naturalWidth,designHeight:image.naturalHeight});};image.src=String(reader.result);};reader.readAsDataURL(file);};
 const pointerDown=(event,id,mode)=>{event.preventDefault();event.stopPropagation();setActive(id);const r=rects[id];if(!r)return;drag.current={id,mode,pointerId:event.pointerId,x:event.clientX,y:event.clientY,origin:{...r},region:{...(layout.regions?.[id]||{})}};};
 useEffect(()=>{const move=e=>{const d=drag.current;if(!d||d.pointerId!==e.pointerId)return;const host=frame.current?.getBoundingClientRect();if(!host)return;const dx=(e.clientX-d.x)/host.width*100,dy=(e.clientY-d.y)/host.height*100;const old=d.region;const next={...layout,regions:{...layout.regions,[d.id]:d.mode==="resize"?{...old,scaleX:Math.max(.35,Math.min(3,(old.scaleX||1)*(d.origin.width+dx*host.width/100)/Math.max(1,d.origin.width))),scaleY:Math.max(.35,Math.min(3,(old.scaleY||1)*(d.origin.height+dy*host.height/100)/Math.max(1,d.origin.height)))}:{...old,x:(old.x||0)+dx,y:(old.y||0)+dy}}};setLayout(next);};const up=()=>{if(!drag.current)return;drag.current=null;refreshRects();};window.addEventListener("pointermove",move);window.addEventListener("pointerup",up);window.addEventListener("pointercancel",up);return()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up);window.removeEventListener("pointercancel",up);};},[layout,refreshRects]);
 const reset=()=>persist({...emptyLayout()});
 return <main className="ps-editor" dir="rtl">
  <header className="ps-head"><div><small>FARM VS MONSTERS · STUDIO / PAGE EDITOR</small><h1>محرر «اختر نباتاتك!»</h1><p>تحكم في قالب شاشة اختيار النباتات فقط. عناصر النباتات والوحوش والأزرار تبقى حقيقية وتفاعلية.</p></div><nav><Link href="/studio/battle-hud">محرر شاشة المعركة</Link><Link href="/studio/release">مركز الإصدار</Link><Link href="/studio">Studio</Link></nav></header>
  <div className="ps-toolbar"><label>صورة قالب الشاشة <input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload}/></label><button type="button" onClick={()=>persist(layout)}>حفظ المسودة محلياً</button><button type="button" onClick={reset}>استعادة التخطيط الافتراضي</button><label>تكبير المعاينة <input type="range" min=".55" max="1.25" step=".05" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/>{Math.round(zoom*100)}%</label><span role="status">{notice|| (busy?"جارٍ تحميل المسودة…":"اسحب إطار المنطقة لتحريكها، ومقبضه لتغيير حجمها.")}</span></div>
  <div className="ps-workspace"><aside className="ps-sidebar"><h2>مناطق الشاشة</h2>{REGIONS.map(item=><button type="button" key={item.id} className={active===item.id?"active":""} onClick={()=>setActive(item.id)}>{item.label}</button>)}<p>المواضع محفوظة كنسب من مساحة المعاينة لتبقى متناسبة مع أحجام الشاشات. لا يغيّر هذا المحرر قواعد الاختيار أو بيانات المرحلة.</p>{layout.background&&<><img src={layout.background} alt="معاينة صورة القالب"/><button type="button" onClick={()=>persist({...layout,background:"",backgroundName:""})}>إزالة صورة القالب</button></>}</aside>
   <section className="ps-preview"><div className="ps-preview-head"><b>معاينة شاشة اللعبة الفعلية</b><span>المرحلة 1 · اختر نباتاتك</span></div><div className="ps-frame-wrap" style={{zoom}}><iframe ref={frame} src="/stage/1/select?studioLayoutPreview=1" title="معاينة شاشة اختيار النباتات" onLoad={()=>{send(layout);window.setTimeout(refreshRects,700);}}/><div className="ps-overlay">{REGIONS.map(item=>{const r=rects[item.id];if(!r)return null;return <button key={item.id} type="button" className={"ps-region"+(active===item.id?" active":"")} style={{left:r.left,top:r.top,width:r.width,height:r.height}} onPointerDown={e=>pointerDown(e,item.id,"move")} aria-label={"تحريك "+item.label} title={"اسحب لتحريك "+item.label}>{item.label}{active===item.id&&<i onPointerDown={e=>pointerDown(e,item.id,"resize")} title="تغيير الحجم"/>}</button>;})}</div></div></section>
  </div>
 </main>;
}
