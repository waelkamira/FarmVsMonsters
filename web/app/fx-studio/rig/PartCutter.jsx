"use client";

import { useEffect, useRef, useState } from "react";

const MAX_W = 560;
const MAX_H = 400;

function trimTransparent(canvas) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const data = context.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const out = document.createElement("canvas");
  out.width = maxX - minX + 1; out.height = maxY - minY + 1;
  out.getContext("2d").drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return { canvas: out, x: minX, y: minY };
}

/**
 * Cuts one body part out of the character's first frame:
 *  1) drag a rectangle around the part, 2) optionally erase neighbouring pixels with the brush,
 *  3) the empty border is trimmed automatically and the result is returned as a PNG.
 */
export default function PartCutter({ image, frameWidth, frameHeight, defaultName = "", onCancel, onDone }) {
  const canvasRef = useRef(null);
  const workRef = useRef(null);
  const undoRef = useRef([]);
  const dragRef = useRef(null);
  const [phase, setPhase] = useState("select");
  const [work, setWork] = useState(null);
  const [rect, setRect] = useState(null);
  const [name, setName] = useState(defaultName);
  const [brush, setBrush] = useState(14);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState("");

  const selectScale = Math.min(MAX_W / frameWidth, MAX_H / frameHeight);
  const eraseScale = work ? Math.min(MAX_W / work.width, MAX_H / work.height, 6) : 1;
  const scale = phase === "select" ? selectScale : eraseScale;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (phase === "select") {
      canvas.width = Math.round(frameWidth * selectScale); canvas.height = Math.round(frameHeight * selectScale);
      context.fillStyle = "#2a2f2a"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, frameWidth, frameHeight, 0, 0, canvas.width, canvas.height);
      if (rect) {
        context.fillStyle = "rgba(0,0,0,.45)";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, rect.x, rect.y, rect.width, rect.height, rect.x * selectScale, rect.y * selectScale, rect.width * selectScale, rect.height * selectScale);
        context.strokeStyle = "#ffd24a"; context.lineWidth = 2; context.setLineDash([6, 4]);
        context.strokeRect(rect.x * selectScale, rect.y * selectScale, rect.width * selectScale, rect.height * selectScale);
      }
    } else if (work) {
      canvas.width = Math.round(work.width * eraseScale); canvas.height = Math.round(work.height * eraseScale);
      context.fillStyle = "#3b403b"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#4a504a";
      for (let y = 0; y < canvas.height; y += 16) for (let x = (y / 16) % 2 ? 0 : 16; x < canvas.width; x += 32) context.fillRect(x, y, 16, 16);
      context.imageSmoothingEnabled = eraseScale < 1;
      context.drawImage(work, 0, 0, canvas.width, canvas.height);
    }
  }, [phase, rect, tick, image, frameWidth, frameHeight, selectScale, eraseScale, work]);

  function point(event, canvas) {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) * (canvas.width / box.width) / scale, y: (event.clientY - box.top) * (canvas.height / box.height) / scale };
  }
  function eraseAt(p) {
    const context = workRef.current.getContext("2d");
    context.save(); context.globalCompositeOperation = "destination-out";
    context.beginPath(); context.arc(p.x, p.y, brush / 2, 0, Math.PI * 2); context.fill(); context.restore();
    setTick((value) => value + 1);
  }
  function down(event) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const p = point(event, event.currentTarget);
    if (phase === "select") { dragRef.current = p; setRect({ x: Math.round(p.x), y: Math.round(p.y), width: 0, height: 0 }); return; }
    const context = workRef.current.getContext("2d");
    undoRef.current.push(context.getImageData(0, 0, workRef.current.width, workRef.current.height));
    if (undoRef.current.length > 15) undoRef.current.shift();
    dragRef.current = p; eraseAt(p);
  }
  function move(event) {
    if (!dragRef.current || event.buttons !== 1) return;
    const p = point(event, event.currentTarget);
    if (phase === "select") {
      const start = dragRef.current;
      const x = Math.max(0, Math.min(start.x, p.x)), y = Math.max(0, Math.min(start.y, p.y));
      const right = Math.min(frameWidth, Math.max(start.x, p.x)), bottom = Math.min(frameHeight, Math.max(start.y, p.y));
      setRect({ x: Math.round(x), y: Math.round(y), width: Math.round(right - x), height: Math.round(bottom - y) });
    } else eraseAt(p);
  }
  function up() { dragRef.current = null; }
  function crop() {
    if (!rect || rect.width < 3 || rect.height < 3) { setError("اسحب مستطيلاً حول الجزء أولاً."); return; }
    setError("");
    const canvas = document.createElement("canvas");
    canvas.width = rect.width; canvas.height = rect.height;
    canvas.getContext("2d").drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    workRef.current = canvas; setWork(canvas); undoRef.current = [];
    setPhase("erase");
  }
  function undo() {
    const snapshot = undoRef.current.pop();
    if (snapshot) { workRef.current.getContext("2d").putImageData(snapshot, 0, 0); setTick((value) => value + 1); }
  }
  function finish() {
    const trimmed = trimTransparent(workRef.current);
    if (!trimmed) { setError("الجزء فارغ تماماً بعد المسح."); return; }
    trimmed.canvas.toBlob((blob) => {
      if (!blob) { setError("تعذر إنشاء صورة الجزء."); return; }
      onDone({ blob, name: name.trim() || "part", rect: { x: rect.x + trimmed.x, y: rect.y + trimmed.y, width: trimmed.canvas.width, height: trimmed.canvas.height }, source: { width: frameWidth, height: frameHeight } });
    }, "image/png");
  }

  return <div className="rig-modal" role="dialog" aria-modal="true" aria-label="اقتطاع جزء من الشخصية">
    <div className="rig-modal-card">
      <h3>{phase === "select" ? "1 · حدّد الجزء" : "2 · امسح ما لا يخص الجزء (اختياري)"}</h3>
      <p className="rig-hint">{phase === "select" ? "اسحب مستطيلاً حول الجزء (رأس، ذراع، ورقة…). تُقصّ الحواف الفارغة تلقائياً." : "استخدم الممحاة لإزالة بقايا الأجزاء المجاورة. الحواف الشفافة تُقصّ عند الحفظ."}</p>
      <canvas ref={canvasRef} className="rig-cut-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className="rig-row">
        <label>اسم الجزء<input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="مثال: الرأس" /></label>
        {phase === "erase" && <label>حجم الممحاة {brush}px<input type="range" min="2" max="60" value={brush} onChange={(event) => setBrush(Number(event.target.value))} /></label>}
      </div>
      {error && <p className="rig-error" role="alert">{error}</p>}
      <div className="rig-row">
        {phase === "select" && <button type="button" onClick={crop}>اقتطاع</button>}
        {phase === "erase" && <><button type="button" onClick={undo}>تراجع عن المسح</button><button type="button" onClick={() => setPhase("select")}>رجوع للتحديد</button><button type="button" className="rig-primary" onClick={finish}>حفظ الجزء وإضافته</button></>}
        <button type="button" onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  </div>;
}
