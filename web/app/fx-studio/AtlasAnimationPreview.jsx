"use client";

import NextImage from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

function drawAtlasFrame(context, image, frame, canvasWidth, canvasHeight) {
  const logicalWidth = Number(frame.logicalWidth) || frame.width;
  const logicalHeight = Number(frame.logicalHeight) || frame.height;
  const scale = Math.min(canvasWidth / logicalWidth, canvasHeight / logicalHeight);
  const width = logicalWidth * scale;
  const height = logicalHeight * scale;
  const offsetX = Number(frame.offsetX) || 0;
  const offsetY = Number(frame.offsetY) || 0;
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  context.drawImage(
    image,
    frame.x, frame.y, frame.width, frame.height,
    (canvasWidth - width) / 2 + offsetX * scale,
    (canvasHeight - height) / 2 + offsetY * scale,
    frame.width * scale,
    frame.height * scale
  );
}

function FrameCanvas({ image, frame, selected, onSelect }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !frame) return;
    const logicalWidth = Number(frame.logicalWidth) || frame.width;
    const logicalHeight = Number(frame.logicalHeight) || frame.height;
    const scale = Math.min(110 / logicalWidth, 92 / logicalHeight, 1);
    canvas.width = Math.max(1, Math.round(logicalWidth * scale));
    canvas.height = Math.max(1, Math.round(logicalHeight * scale));
    const context = canvas.getContext("2d");
    drawAtlasFrame(context, image, frame, canvas.width, canvas.height);
  }, [image, frame]);
  return <button type="button" className={"fx-atlas-frame" + (selected ? " is-active" : "")} onClick={onSelect} title={frame.name}>
    <canvas ref={canvasRef} aria-hidden="true" />
    <span>{frame.index + 1}. {frame.name}</span>
    <small>{frame.width}×{frame.height}{frame.trimmed ? " · إزاحة " + frame.offsetX + "," + frame.offsetY : ""}</small>
  </button>;
}

export default function AtlasAnimationPreview({ asset }) {
  const source = asset.previewUrl || asset.path;
  const frames = useMemo(() => Array.isArray(asset.atlasFrames) ? asset.atlasFrames : [], [asset.atlasFrames]);
  const animations = asset.atlasAnimations && typeof asset.atlasAnimations === "object" ? asset.atlasAnimations : {};
  const names = Object.keys(animations);
  const [image, setImage] = useState(null);
  const [animationName, setAnimationName] = useState(names[0] || "");
  const [framePosition, setFramePosition] = useState(0);
  const [manualFrameName, setManualFrameName] = useState("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [previewLoop, setPreviewLoop] = useState(false);
  const [imageError, setImageError] = useState("");
  const canvasRef = useRef(null);
  const clip = animations[animationName];
  const sequence = useMemo(() => Array.isArray(clip?.frames) ? clip.frames : [], [clip]);
  const byName = useMemo(() => new Map(frames.map((frame) => [frame.name, frame])), [frames]);
  const activeReference = sequence[framePosition];
  const currentFrame = manualFrameName ? byName.get(manualFrameName) || null
    : activeReference ? byName.get(activeReference.frame) || null : frames[0] || null;
  const missingFrames = sequence.filter((reference) => !byName.has(reference?.frame));
  const outOfBoundsFrames = image ? frames.filter((frame) =>
    frame.x < 0 || frame.y < 0 || frame.width < 1 || frame.height < 1 ||
    frame.x + frame.width > image.width || frame.y + frame.height > image.height
  ) : [];

  useEffect(() => {
    let active = true;
    const atlasImage = new Image();
    atlasImage.onload = () => { if (active) { setImage(atlasImage); setImageError(""); } };
    atlasImage.onerror = () => { if (active) { setImage(null); setImageError("تعذر تحميل صورة Atlas الأصلية."); } };
    atlasImage.src = source;
    return () => { active = false; atlasImage.onload = null; atlasImage.onerror = null; };
  }, [source, asset.atlasFormat]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !currentFrame) return;
    canvas.width = 420;
    canvas.height = 300;
    const context = canvas.getContext("2d");
    drawAtlasFrame(context, image, currentFrame, canvas.width, canvas.height);
  }, [image, currentFrame]);

  useEffect(() => {
    if (!playing || sequence.length < 1) return undefined;
    let request = 0;
    let previous = performance.now();
    let elapsed = 0;
    let index = framePosition;
    const advance = (now) => {
      elapsed += now - previous;
      previous = now;
      let guard = 0;
      while (guard++ < sequence.length + 1) {
        const reference = sequence[index];
        const baseDuration = Number(reference?.durationMs) ||
          Number(clip?.frameDurationsMs?.[index]) || 1000 / (Number(clip?.fps ?? asset.atlasFrameConfig?.fps) || 10);
        if (elapsed < baseDuration / speed) break;
        elapsed -= baseDuration / speed;
        if (index < sequence.length - 1) index += 1;
        else if (typeof clip?.loop === "boolean" ? clip.loop : previewLoop) index = 0;
        else {
          setFramePosition(sequence.length - 1);
          setPlaying(false);
          return;
        }
      }
      setFramePosition(index);
      request = requestAnimationFrame(advance);
    };
    request = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(request);
  }, [playing, sequence, clip, speed, framePosition, asset.atlasFrameConfig?.fps, asset.atlasFormat, previewLoop]);

  if (!frames.length) return null;
  return <section className="fx-atlas-preview" aria-label="معاينة أنيميشن Atlas">
    <div className="fx-atlas-preview-heading"><div><small>إطارات المصدر الفعلية</small><h3>معاينة حركات Atlas</h3></div><span>{frames.length} إطاراً · {asset.atlasFrameConfig?.frameWidth || "—"}×{asset.atlasFrameConfig?.frameHeight || "—"} إطار منطقي</span></div>
    <div className="fx-atlas-source">
      <div className="fx-atlas-source-image-wrap"><b>صورة Atlas الأصلية</b><NextImage className="fx-atlas-source-image" src={source} alt={"Atlas الأصلي لـ " + (asset.name || asset.id)} width={500} height={300} unoptimized /></div>
      <div className="fx-atlas-player">
        <b>معاينة الشخصية</b>
        <div className="fx-atlas-stage">
          {imageError ? <p role="alert">{imageError}</p> : currentFrame ? <canvas ref={canvasRef} aria-label={"الإطار " + currentFrame.name} /> : <p role="alert">الإطار المشار إليه غير موجود في بيانات Atlas.</p>}
        </div>
        {missingFrames.length > 0 && <p className="fx-help fx-warning" role="alert">إطارات مفقودة في الحركة: {[...new Set(missingFrames.map((reference) => reference?.frame))].join("، ")}</p>}
        {outOfBoundsFrames.length > 0 && <p className="fx-help fx-warning" role="alert">إطارات خارج حدود الصورة الأصلية: {outOfBoundsFrames.map((frame) => frame.name).join("، ")}</p>}
        {names.length ? <>
          <p>صيغة: {asset.atlasFormat} · {asset.atlasFrameConfig?.fps || clip?.fps || "—"} FPS · {image ? image.width + "×" + image.height : "أبعاد الصورة قيد التحميل"}</p>
          <label>الحركة<select value={animationName} onChange={(event) => { setAnimationName(event.target.value); setFramePosition(0); setManualFrameName(""); setPlaying(false); setPreviewLoop(false); }}>{names.map((animation) => <option key={animation} value={animation}>{animation}</option>)}</select></label>
          <div className="fx-atlas-player-controls">
            <button type="button" onClick={() => { setManualFrameName(""); setPlaying((value) => !value); }} disabled={!sequence.length}>{playing ? "إيقاف مؤقت" : "تشغيل"}</button>
            <button type="button" onClick={() => { setManualFrameName(""); setFramePosition(0); setPlaying(true); }} disabled={!sequence.length}>إعادة التشغيل</button>
            <button type="button" onClick={() => { setPlaying(false); setManualFrameName(""); }}>إيقاف</button>
            {typeof clip?.loop !== "boolean" && <label><input type="checkbox" checked={previewLoop} onChange={(event) => setPreviewLoop(event.target.checked)} />تكرار المعاينة (ليس في المصدر)</label>}
            <label>السرعة<select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
          </div>
          <p aria-live="polite">الإطار {currentFrame?.index + 1 || 0} من {frames.length} · موضع الحركة {sequence.length ? framePosition + 1 : 0} من {sequence.length}{currentFrame ? " · " + currentFrame.name : ""}</p>
        </> : <p>لم يتضمن JSON تعريفات حركات مسماة. الإطارات الأصلية متاحة بالأسفل.</p>}
      </div>
    </div>
    <div className="fx-atlas-frame-list" aria-label="إطارات Atlas المستخرجة">
      {frames.map((frame) => <FrameCanvas key={frame.name} image={image} frame={frame} selected={currentFrame?.name === frame.name} onSelect={() => { setPlaying(false); setManualFrameName(frame.name); }} />)}
    </div>
    {names.length > 0 && <p className="fx-help">تتابع الإطارات يحتفظ بالترتيب الأصلي والتكرارات والمدد المستقلة؛ الإحداثيات مأخوذة مباشرة من بيانات Atlas.</p>}
  </section>;
}
