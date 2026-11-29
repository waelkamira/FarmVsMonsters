"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import EffectPicker from "./EffectPicker.jsx";


function AnimatedCharacter({ asset, playing, attacking, label, anchor, onAnchorChange }) {
  const canvasRef = useRef(null);
  const stateClip = !attacking && playing ? asset.stateAnimations?.[asset.effects?.[0] || "stun-stars"] : null;
  const baseClip = attacking && playing ? (asset.animationProfile?.attack || asset.animationProfile?.idle) : (asset.animationProfile?.idle);
  const source = stateClip || baseClip || {};
  const src = stateClip?.previewUrl || stateClip?.path || asset.previewUrl || asset.path || "";
  const rows = Math.max(1, Number(stateClip?.rows || asset.rows) || 1);
  const columns = Math.max(1, Number(stateClip?.columns || asset.columns) || 1);
  const start = stateClip ? 0 : Math.max(0, Number(source.startFrame) || 0);
  const count = Math.max(1, Number(stateClip?.frameCount) || (Number(source.endFrame) >= start ? Number(source.endFrame) - start + 1 : Number(asset.frameCount) || rows * columns));
  const fps = Math.max(1, Math.min(30, Number(stateClip?.fps || source.fps) || 8));
  const loop = stateClip?.loop !== false && source.loop !== false;
  const [frame, setFrame] = useState(0);
  useEffect(() => { if (!playing || count < 2) return; const timer=window.setInterval(()=>setFrame(value=>(value+1>=count?(loop?0:value):value+1)),1000/fps); return ()=>window.clearInterval(timer); },[playing,count,fps,src,loop]);
  useEffect(() => {
    const canvas=canvasRef.current; if(!canvas||!src)return; let active=true; const image=new Image();
    image.onload=()=>{if(!active)return;const w=Math.max(1,Math.floor(image.naturalWidth/columns));const h=Math.max(1,Math.floor(image.naturalHeight/rows));canvas.width=w;canvas.height=h;const context=canvas.getContext("2d");context?.clearRect(0,0,w,h);const absolute=start+frame;const x=(absolute%columns)*w;const y=Math.floor(absolute/columns)*h;if(y+h<=image.naturalHeight)context?.drawImage(image,x,y,w,h,0,0,w,h);};
    image.src=src;return()=>{active=false;image.onload=null;};
  },[src,rows,columns,start,frame]);
  function moveAnchor(event) { if (!onAnchorChange) return; const rect=event.currentTarget.getBoundingClientRect(); onAnchorChange({x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))}); }
  return <div className="studio-interaction-character"><div className="studio-character-canvas-wrap" onPointerDown={(event)=>{event.currentTarget.setPointerCapture?.(event.pointerId);moveAnchor(event);}} onPointerMove={(event)=>{if(event.buttons===1)moveAnchor(event);}}><canvas ref={canvasRef} role="img" aria-label={label} />{anchor && <span className="studio-hit-anchor" style={{left:(anchor.x*100)+"%",top:(anchor.y*100)+"%"}}>✦</span>}</div><b>{asset.name||asset.id}</b></div>;
}

function InteractionTargetPreview({ target, playing, onAssetUpdated }) {
  const impactEffectId = target.effects?.[0] || "stun-stars";
  const [hitAnchor, setHitAnchor] = useState(() => target.effectAnchors?.[impactEffectId] || { x: 0.5, y: 0.5 });
  const [anchorSaving, setAnchorSaving] = useState(false);
  const [anchorMessage, setAnchorMessage] = useState("");
  async function saveHitAnchor() {
    setAnchorSaving(true);
    setAnchorMessage("");
    try {
      const effectAnchors = { ...(target.effectAnchors || {}), [impactEffectId]: hitAnchor };
      const response = await fetch("/api/studio/assets", { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ id: target.id, operation: "set-effect-anchors", effectAnchors }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حفظ موضع الإصابة.");
      onAssetUpdated?.(data.asset);
      setAnchorMessage("تم حفظ نقطة الإصابة على " + (target.name || target.id));
    } catch (error) {
      setAnchorMessage(error.message || "تعذر الحفظ.");
    } finally {
      setAnchorSaving(false);
    }
  }
  return <>
    <AnimatedCharacter key={target.id + "-target-" + playing} asset={target} playing={playing} attacking={false} label={"حالة إصابة " + (target.name || target.id)} anchor={hitAnchor} onAnchorChange={setHitAnchor} />
    <div className="studio-hit-anchor-controls"><p>انقر أو اسحب علامة ✦ فوق جسم الهدف لتحديد موضع الإصابة والتأثير.</p><button type="button" disabled={anchorSaving} onClick={saveHitAnchor}>{anchorSaving ? "جارٍ الحفظ…" : "حفظ نقطة الإصابة على " + (target.name || target.id)}</button>{anchorMessage && <small role="status">{anchorMessage}</small>}</div>
  </>;
}

/** Lightweight, asset-driven interaction preview shell for Studio asset details. */
export default function InteractionWorkbench({ asset, assets, onAssetUpdated }) {
  const oppositeType = asset.type === "plant" ? "monster" : "plant";
  const candidates = useMemo(() => (assets || []).filter((item) => item.type === oppositeType && item.id !== asset.id && item.status !== "archived" && item.assetAvailability !== "awaiting-upload" && item.path), [assets, oppositeType, asset.id]);
  const [selectedId, setSelectedId] = useState(candidates[0]?.id || "");
  const [direction, setDirection] = useState(asset.type === "plant" ? "plant-attacks" : "monster-attacks");
  const [playing, setPlaying] = useState(false);
  const selected = candidates.find((item) => item.id === selectedId) || candidates[0] || null;
  const attacker = direction === "plant-attacks" ? (asset.type === "plant" ? asset : selected) : (asset.type === "monster" ? asset : selected);
  const defender = direction === "plant-attacks" ? (asset.type === "monster" ? asset : selected) : (asset.type === "plant" ? asset : selected);
  const target = defender || asset;
  const projectile = attacker?.type === "plant" ? attacker.combat?.projectile : null;
  const managedProjectile = projectile?.id ? (assets || []).find((item) => item.id === projectile.id) : null;
  const projectileSrc = managedProjectile?.previewUrl || managedProjectile?.path || projectile?.path || "";
  const showProjectile = direction === "plant-attacks" && Boolean(projectileSrc) && attacker?.combat?.mode === "projectile";
  const attackLabel = direction === "plant-attacks" ? "النبتة تضرب الوحش" : "الوحش يضرب النبتة";
  return <section className="studio-detail-panel studio-interaction-workbench" data-testid="interaction-workbench">
    <div className="studio-workbench-heading"><div><small>INTERACTION LAB</small><h2>مختبر التفاعلات المصغر</h2></div><span>معاينة أصلين من مكتبة Studio</span></div>
    <p className="studio-detail-muted">اختر الطرف المقابل ثم اعرض اتجاه التفاعل. هذه معاينة تركيبية للأصول وليست تشغيل معركة Phaser كاملًا بعد.</p>
    <label className="studio-interaction-select">الطرف المقابل
      <select value={selected?.id || ""} onChange={(event) => {setSelectedId(event.target.value);setPlaying(false);}} disabled={!candidates.length}>
        {candidates.map((item) => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}
      </select>
    </label>
    <div className="studio-opponent-library" aria-label="اختيار الطرف المقابل">
      {candidates.map((item) => <button type="button" key={item.id} className={selected?.id===item.id?"selected":""} onClick={()=>{setSelectedId(item.id);setPlaying(false);}} title={item.name||item.id}>
        <span className="studio-opponent-thumb" role="img" aria-label={item.name||item.id} style={{backgroundImage:`url("${item.previewUrl||item.path}")`,backgroundSize:`${Math.max(1,Number(item.columns)||1)*100}% ${Math.max(1,Number(item.rows)||1)*100}%`}}/><span>{item.name||item.id}</span>
      </button>)}
      {!candidates.length && <p className="studio-detail-muted">لا توجد أصول {oppositeType==="monster"?"وحوش":"نباتات"} متاحة للاختيار في المكتبة.</p>}
    </div>
    <div className="studio-interaction-controls">
      <button type="button" className={direction==="plant-attacks"?"active":""} onClick={()=>{setDirection("plant-attacks");setPlaying(false);}}>النبتة تضرب الوحش</button>
      <button type="button" className={direction==="monster-attacks"?"active":""} onClick={()=>{setDirection("monster-attacks");setPlaying(false);}}>الوحش يضرب النبتة</button>
      <button type="button" disabled={!selected} onClick={()=>setPlaying((v)=>!v)}>{playing?"إيقاف الحركة":"تشغيل حركة الاختبار"}</button>
    </div>
    <div className={"studio-interaction-stage "+(playing?"playing":"")} data-direction={direction}>
      {attacker && <AnimatedCharacter key={attacker.id + "-attacker-" + playing} asset={attacker} playing={playing} attacking label={"حركة هجوم "+(attacker.name||attacker.id)} />}
      {showProjectile && <span className={"studio-interaction-projectile " + (playing ? "moving" : "")} style={{backgroundImage:`url("${projectileSrc}")`}} aria-label="المقذوف المستخدم في هجوم النبتة" role="img" />}\n      <span className="studio-interaction-hit" aria-label="نقطة تصادم تجريبية">✦</span>
      {target && <InteractionTargetPreview key={target.id + ":" + (target.effects?.[0] || "stun-stars")} target={target} playing={playing} onAssetUpdated={onAssetUpdated} />}
    </div>
    <p className="studio-interaction-status" role="status">{selected?attackLabel:"اختر أصلًا مقابلاً لبدء المعاينة."}</p>
    {selected && <div className="studio-interaction-effects"><h3>تأثيرات الهدف ونقطة ظهورها</h3><p className="studio-detail-muted">اضبط التأثيرات ومواضع ظهورها على جسم الشخصية المستهدفة دون مغادرة المختبر.</p><EffectPicker key={"target-effects-" + target.id} asset={target} onSaved={onAssetUpdated} showAnchorEditor={false} /></div>}
  </section>;
}
