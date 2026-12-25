"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import calibration from "../../../game/data/farm-grid-calibration.json";
import { cloneGridNodes, gridCellPolygon, validateGridNodes } from "../../../game/studio/battleGridMesh.mjs";
import "./battle-grid-editor.css";
import { loadBattleHudDraft, saveBattleHudDraft } from "../../../game/studio/battleHudDraftStore.mjs";

const WIDTH = calibration.gameplayCanvas.width;
const HEIGHT = calibration.gameplayCanvas.height;
const COLUMNS = calibration.grid.columns;
const ROWS = calibration.grid.rows;
const DEFAULT_BATTLE_BACKGROUND = "/assets/backgrounds/farm-battlefield-clean.svg";

function preloadBackgroundImage(source) {
  return new Promise((resolve) => {
    if (typeof source !== "string" || !source) { resolve(""); return; }
    const image = new Image();
    const timeout = window.setTimeout(() => resolve(""), 12000);
    const finish = (value) => { window.clearTimeout(timeout); resolve(value); };
    image.onload = () => finish(source);
    image.onerror = () => finish("");
    image.src = source;
    if (image.complete) finish(image.naturalWidth > 0 ? source : "");
  });
}

export default function BattleGridEditor() {
  const [stage, setStage] = useState(1);
  const [nodes, setNodes] = useState(() => cloneGridNodes(calibration.grid.controlPoints));
  const [notice, setNotice] = useState("حدد خطاً أو نقطة لإظهار أدوات تعديلها.");
  const [invalidReason, setInvalidReason] = useState("");
  const [saved, setSaved] = useState(false);
  const [serverSha, setServerSha] = useState(null);
  const [storage, setStorage] = useState("local");
  const [gridLoadError, setGridLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [backgroundNameState, setBackgroundNameState] = useState({ stage: 1, name: "" });
  const [backgroundDirty, setBackgroundDirty] = useState(false);
  const [backgroundState, setBackgroundState] = useState({ stage: 1, src: "" });
  const [backgroundLoading, setBackgroundLoading] = useState(true);
  const [previewState, setPreviewState] = useState({ stage: 1, ready: false, error: "" });
  const [releaseHeadSha, setReleaseHeadSha] = useState(null);
  const [selection, setSelection] = useState(null);
  const previewBackgroundFailedRef = useRef(false);
  const background = backgroundState.stage === stage ? backgroundState.src : "";
  const backgroundName = backgroundNameState.stage === stage ? backgroundNameState.name : "";
  const previewReady = previewState.stage === stage && previewState.ready;
  const previewError = previewState.stage === stage ? previewState.error : "";
  const initialNodesRef = useRef(cloneGridNodes(calibration.grid.controlPoints));
  const frameRef = useRef(null);
  const dragRef = useRef(null);
  const svgRef = useRef(null);

  const validation = useMemo(() => validateGridNodes(nodes, COLUMNS, ROWS), [nodes]);

  const publish = useCallback((nextNodes, persist = false) => {
    if (gridLoadError) return;
    const message = { type: "farm-studio-battle-grid", stage, controlPoints: nextNodes, persist };
    frameRef.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [gridLoadError, stage]);

  useEffect(() => {
    let active = true;
    setSaved(false);
    setGridLoadError("");
    setInvalidReason("");
    setBackgroundState({ stage, src: "" });
    setBackgroundLoading(true);
    setBackgroundDirty(false);
    setPreviewState({ stage, ready: false, error: "" });
    previewBackgroundFailedRef.current = false;
    setNotice("جارٍ تحميل هندسة المرحلة المحفوظة من Studio...");
    Promise.all([
      fetch("/api/studio/battle-grid?stage=" + stage, { cache: "no-store" }).then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "تعذر تحميل هندسة الشبكة.");
        return payload;
      }),
      fetch("/api/studio/stage-encounters", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null),
      fetch("/api/studio/battle-hud?stage=" + stage + "&preview=1", { cache: "no-store", credentials: "same-origin" }).then((response) => response.ok ? response.json() : null).catch(() => null),
      loadBattleHudDraft().catch(() => null)
    ]).then(async ([payload, stageConfig, hudPayload, draft]) => {
      if (!active) return;
      setServerSha(payload.sha || null);
      setStorage(payload.storage || "local");
      const hasSavedStageGrid = validateGridNodes(payload.controlPoints, COLUMNS, ROWS).valid;
      const candidate = hasSavedStageGrid ? payload.controlPoints : calibration.grid.controlPoints;
      const next = cloneGridNodes(candidate);
      const loadedNodes = validateGridNodes(next, COLUMNS, ROWS).valid ? next : cloneGridNodes(calibration.grid.controlPoints);
      initialNodesRef.current = cloneGridNodes(loadedNodes);
      setNodes(loadedNodes);
      setSelection(null);
      const stageBackground = stageConfig?.stages?.[String(stage)]?.background;
      const remoteBackground = hudPayload?.layout?.background;
      const draftLayout = draft?.layouts?.[String(stage)];
      const useDraft = (draft?.changedStages || []).map(String).includes(String(stage)) && typeof draftLayout?.background === "string" && draftLayout.background;
      const requestedBackground = useDraft
        ? draftLayout.background
        : (typeof remoteBackground === "string" && remoteBackground
          ? remoteBackground
          : (typeof stageBackground === "string" && stageBackground ? stageBackground : DEFAULT_BATTLE_BACKGROUND));
      const loadedBackground = await preloadBackgroundImage(requestedBackground);
      if (!active) return;
      setBackgroundState({ stage, src: loadedBackground });
      setBackgroundLoading(false);
      setBackgroundNameState({
        stage,
        name: useDraft ? (draftLayout.backgroundName || "خلفية محلية محفوظة") : (hudPayload?.layout?.backgroundName || "")
      });
      setBackgroundDirty(false);
      setReleaseHeadSha(hudPayload?.headSha || draft?.headSha || null);
      const stageNotice = useDraft
        ? "تم تحميل الخلفية المحلية المحفوظة للاختبار."
        : hasSavedStageGrid
          ? "تم تحميل شبكة المرحلة المحفوظة من Studio."
          : "لا توجد شبكة مخصصة محفوظة لهذه المرحلة بعد؛ المعروض هو خط الأساس الأصلي. عدّل الشبكة ثم احفظها لتصبح هي المعتمدة في اللعبة.";
      setNotice(loadedBackground ? stageNotice : "تعذر تحميل صورة الخلفية المحفوظة لهذه المرحلة. " + stageNotice);
    }).catch(async (error) => {
      if (!active) return;
      setServerSha(null);
      setGridLoadError(error.message || "تعذر تحميل هندسة المرحلة.");
      setNodes(cloneGridNodes(calibration.grid.controlPoints));
      setBackgroundNameState({ stage, name: "" });
      setBackgroundLoading(true);
      const fallbackBackground = await preloadBackgroundImage(DEFAULT_BATTLE_BACKGROUND);
      if (!active) return;
      setBackgroundState({ stage, src: fallbackBackground });
      setBackgroundLoading(false);
      setBackgroundDirty(false);
      setNotice(error.message + " عُرضت المعايرة الأصلية مؤقتاً.");
    });
    return () => { active = false; };
  }, [stage]);

  useEffect(() => {
    publish(nodes);
  }, [nodes, publish]);

  useEffect(() => {
    const handlePreviewReady = (event) => {
      if (event.source !== frameRef.current?.contentWindow ||
          event.origin !== window.location.origin ||
          Number(event.data?.stage) !== stage) return;
      if (event.data?.type === "farm-studio-battle-scene-ready") {
        publish(nodes);
        return;
      }
      if (event.data?.type === "farm-studio-battle-scene-error") {
        const phase = String(event.data.phase || "");
        if (phase.startsWith("stage-background")) {
          previewBackgroundFailedRef.current = true;
          setPreviewState({ stage, ready: false, error: event.data.message || "تعذر تحميل خلفية المعاينة." });
        }
        return;
      }
      if (event.data?.type === "farm-studio-battle-hud-bindings" && !previewBackgroundFailedRef.current) {
        setPreviewState({ stage, ready: true, error: "" });
      }
    };
    window.addEventListener("message", handlePreviewReady);
    return () => window.removeEventListener("message", handlePreviewReady);
  }, [nodes, publish, stage]);

  const toPoint = (event) => {
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * WIDTH / rect.width,
      y: (event.clientY - rect.top) * HEIGHT / rect.height
    };
  };

  const startDrag = (event, kind, row, col) => {
    event.preventDefault();
    event.stopPropagation();
    const point = toPoint(event);
    dragRef.current = { kind, row, col, start: point, original: cloneGridNodes(nodes) };
    setSelection(kind === "point" ? { type: "point", row, col } : { type: "line", kind: kind === "row" || kind === "rotate-row" ? "row" : "column", index: kind === "row" || kind === "rotate-row" ? row : col });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const moveDrag = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    const point = toPoint(event);
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    const next = cloneGridNodes(drag.original);
    if (drag.kind === "point") {
      next[drag.row][drag.col] = { x: drag.original[drag.row][drag.col].x + dx, y: drag.original[drag.row][drag.col].y + dy };
    } else if (drag.kind === "row" || drag.kind === "column") {
      const points = drag.kind === "row" ? drag.original[drag.row] : drag.original.map((line) => line[drag.col]);
      points.forEach((original, index) => {
        const moved = { x: original.x + dx, y: original.y + dy };
        if (drag.kind === "row") next[drag.row][index] = moved;
        else next[index][drag.col] = moved;
      });
    } else if (drag.kind === "rotate-row" || drag.kind === "rotate-column") {
      const points = drag.kind === "rotate-row" ? drag.original[drag.row] : drag.original.map((line) => line[drag.col]);
      const center = points.reduce((sum, item) => ({ x: sum.x + item.x / points.length, y: sum.y + item.y / points.length }), { x: 0, y: 0 });
      const startAngle = Math.atan2(drag.start.y - center.y, drag.start.x - center.x);
      const currentAngle = Math.atan2(point.y - center.y, point.x - center.x);
      const angle = currentAngle - startAngle, cos = Math.cos(angle), sin = Math.sin(angle);
      points.forEach((original, index) => {
        const x = original.x - center.x, y = original.y - center.y;
        const rotated = { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
        if (drag.kind === "rotate-row") next[drag.row][index] = rotated;
        else next[index][drag.col] = rotated;
      });
    }
    const result = validateGridNodes(next, COLUMNS, ROWS);
    if (result.valid) {
      setNodes(next);
      setSaved(false);
      setNotice("توجد تعديلات غير محفوظة على هندسة الشبكة.");
      setInvalidReason("");
    } else {
      setInvalidReason(result.reason);
    }
  };

  const stopDrag = () => { dragRef.current = null; };

  const save = async (nextNodes = nodes) => {
    if (storage !== "local") { setNotice("حفظ هندسة الشبكة متاح من مساحة Studio المحلية فقط."); return; }
    if (gridLoadError) { setNotice("تعذر الحفظ لأن هندسة المرحلة لم تُحمّل من مصدر Studio. أعد تحميل الصفحة بعد إصلاح الاتصال."); return; }
    if (!validateGridNodes(nextNodes, COLUMNS, ROWS).valid || saving) return;
    setSaving(true);
    setSaved(false);
    try {
      const response = await fetch("/api/studio/battle-grid", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, controlPoints: nextNodes, sha: serverSha })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "تعذر حفظ هندسة الشبكة.");
      setServerSha(payload.sha || null);
      publish(nextNodes, true);
      setSaved(true);
      setNotice(payload.storage === "local"
        ? "تم حفظ هندسة الشبكة محلياً فقط. ستتم مزامنة هذه المسودة عند النشر من مركز الإصدار."
        : "تم حفظ هندسة الشبكة في مساحة مسودات Studio. لم تُنشر للاعبين.");
    } catch (error) {
      setNotice(error.message || "تعذر حفظ هندسة الشبكة.");
    } finally {
      setSaving(false);
    }
  };

  const uploadBackground = (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setNotice("اختر ملف صورة صالحاً للخلفية."); return; }
    if (file.size > 8 * 1024 * 1024) { setNotice("حجم الخلفية يجب ألا يتجاوز 8 ميغابايت."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || "");
      const image = new Image();
      image.onload = () => {
        setBackgroundState({ stage, src: value });
        setBackgroundLoading(false);
        setBackgroundNameState({ stage, name: file.name });
        setBackgroundDirty(true);
        setSaved(false);
        setNotice("تم تحميل الخلفية للمعاينة فقط. احفظها محلياً ثم اختبرها في اللعبة.");
      };
      image.onerror = () => setNotice("تعذر قراءة الصورة المختارة.");
      image.src = value;
    };
    reader.readAsDataURL(file);
  };

  const saveBackgroundDraft = async () => {
    if (draftSaving) return;
    setDraftSaving(true);
    try {
      const [previous, remote] = await Promise.all([
        loadBattleHudDraft().catch(() => null),
        fetch("/api/studio/battle-hud?stage=" + stage + "&preview=1", { cache: "no-store", credentials: "same-origin" }).then(async (response) => {
          const raw = await response.text();
          let value = null; try { value = raw ? JSON.parse(raw) : null; } catch {}
          if (!response.ok) throw new Error(value?.error || "تعذر قراءة تصميم المرحلة.");
          return value;
        })
      ]);
      const key = String(stage);
      const changedStages = [...new Set([...(previous?.changedStages || []), key])];
      const layouts = { ...(remote.layouts || {}), ...(previous?.layouts || {}) };
      layouts[key] = { ...(remote.layout || {}), ...(previous?.layouts?.[key] || {}), version: 1, stage, background, backgroundName, canvas: { width: 1120, height: 680 }, elements: (previous?.layouts?.[key]?.elements || remote.layout?.elements || []) };
      await saveBattleHudDraft({ version: 1, layouts, changedStages, headSha: remote.headSha || previous?.headSha || releaseHeadSha });
      setReleaseHeadSha(remote.headSha || previous?.headSha || releaseHeadSha);
      setBackgroundDirty(false);
      setNotice("حُفظت الخلفية محلياً في هذا المتصفح فقط. لم تُرفع إلى فرع Studio أو للاعبين.");
      return true;
    } catch (error) {
      setNotice(error.message || "تعذر حفظ الخلفية محلياً.");
      return false;
    } finally { setDraftSaving(false); }
  };

  const testBackgroundInGame = async () => {
    const didSave = await saveBackgroundDraft();
    if (!didSave) return;
    const draft = await loadBattleHudDraft().catch(() => null);
    if (!(draft?.changedStages || []).map(String).includes(String(stage))) return;
    const testWindow = window.open("/game?stage=" + stage + "&studioHudPreview=1", "_blank");
    if (!testWindow) setNotice("تم حفظ الخلفية محلياً. اسمح بفتح نافذة الاختبار ثم افتح اختبار اللعبة مجدداً.");
    else setNotice("تم حفظ الخلفية محلياً وفتح اختبار اللعبة. لن تظهر للاعبين قبل مزامنتها ونشرها من مركز الإصدار.");
  };

  const reset = () => {
    const next = cloneGridNodes(initialNodesRef.current);
    setNodes(next);
    setSelection(null);
    setSaved(false);
    setInvalidReason("");
    setNotice("أُلغيت تعديلات الجلسة وعادت الشبكة إلى آخر نسخة حُمّلت من Studio.");
  };

  useEffect(() => {
    const clearSelection = (event) => { if (event.key === "Escape") setSelection(null); };
    window.addEventListener("keydown", clearSelection);
    return () => window.removeEventListener("keydown", clearSelection);
  }, []);

  const lines = [];
  for (let row = 0; row <= ROWS; row += 1) lines.push({ kind: "row", row, points: nodes[row] });
  for (let col = 0; col <= COLUMNS; col += 1) lines.push({ kind: "column", col, points: nodes.map((line) => line[col]) });

  return <main className="battle-grid-editor" dir="rtl">
    <header className="bge-header">
      <div><small>FARM VS MONSTERS · STUDIO</small><h1>محرر هندسة شبكة المعركة</h1><p>حدد العنصر الذي تريد تعديله؛ تظهر أدواته فقط لتبقى الشبكة واضحة.</p></div>
      <div className="bge-actions"><Link href="/studio">العودة إلى Studio</Link><label>المرحلة <select value={stage} onChange={(event) => setStage(Number(event.target.value))}>{Array.from({ length: 100 }, (_, index) => <option key={index + 1} value={index + 1}>المرحلة {index + 1}</option>)}</select></label><button onClick={() => save()} disabled={!validation.valid || saving || Boolean(gridLoadError) || storage !== "local"}>{saving ? "جارٍ الحفظ..." : "حفظ هندسة الشبكة"}</button><label className="bge-upload">تغيير خلفية الشاشة<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(event) => { uploadBackground(event.target.files?.[0]); event.target.value = ""; }} /></label><button className="secondary" onClick={saveBackgroundDraft} disabled={draftSaving || !backgroundDirty}>{draftSaving ? "جارٍ الحفظ محلياً..." : "حفظ الخلفية محلياً"}</button><button className="secondary" onClick={testBackgroundInGame} disabled={draftSaving}>اختبار الخلفية في اللعبة</button><button className="secondary" onClick={() => setSelection(null)} disabled={!selection}>إلغاء التحديد</button><button className="secondary" onClick={reset}>إلغاء تعديلات الجلسة</button></div>
    </header>
    <div className="bge-layout">
      <section className="bge-workarea">
        <div className="bge-stage-title"><strong>معاينة الخلفية والشبكة · المرحلة {stage}</strong><span>حدد نقطة أو خطاً لإظهار أدواته فقط · Esc لإلغاء التحديد</span></div>
        <div className="bge-canvas-wrap">
          <div className="bge-canvas">
            {background
              ? <img className="bge-background" src={background} alt="خلفية ساحة المعركة" draggable="false" />
              : <div className="bge-background-loading" role="status">{backgroundLoading ? "جارٍ تحميل خلفية المرحلة..." : "تعذر تحميل صورة الخلفية."}</div>}
            <svg ref={svgRef} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
              {Array.from({ length: ROWS }, (_, row) => Array.from({ length: COLUMNS }, (_, col) => {
                const polygon = gridCellPolygon(nodes, col, row);
                return <polygon key={`cell-${row}-${col}`} data-grid-cell={`${row}-${col}`} points={polygon.map((point) => point.x + "," + point.y).join(" ")} fill="rgba(31, 82, 31, 0.84)" stroke="rgba(205, 255, 104, 0.98)" strokeWidth="2.5" strokeLinejoin="round" pointerEvents="none" />;
              }))}
              {lines.map((line) => {
                const index = line.kind === "row" ? line.row : line.col;
                const active = selection?.type === "line" && selection.kind === line.kind && selection.index === index;
                const points = line.points.map((point) => point.x + "," + point.y).join(" ");
                return <g key={line.kind + "-" + index} onClick={(event) => { event.stopPropagation(); setSelection(active ? null : { type: "line", kind: line.kind, index }); }}>
                  <polyline points={points} className="bge-grid-line-hit" />
                  <polyline points={points} className={"bge-grid-line" + (active ? " is-selected" : "")} />
                </g>;
              })}
              {lines.filter((line) => selection?.type === "line" && selection.kind === line.kind && selection.index === (line.kind === "row" ? line.row : line.col)).map((line) => {
                const midIndex = Math.floor(line.points.length / 2), mid = line.points[midIndex];
                const before = line.points[Math.max(0, midIndex - 1)], after = line.points[Math.min(line.points.length - 1, midIndex + 1)];
                const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
                const nx = -(after.y - before.y) / length, ny = (after.x - before.x) / length;
                const side = line.kind === "row" ? (line.row % 2 === 0 ? -1 : 1) : (line.col % 2 === 0 ? 1 : -1);
                const moveX = mid.x + nx * side * 34, moveY = mid.y + ny * side * 34;
                const rotateX = mid.x + nx * side * 76, rotateY = mid.y + ny * side * 76;
                const rotateKind = line.kind === "row" ? "rotate-row" : "rotate-column";
                return <g key={"handle-" + line.kind + "-" + (line.row ?? line.col)}>
                  <path d={`M ${mid.x} ${mid.y} L ${moveX} ${moveY} M ${moveX} ${moveY} L ${rotateX} ${rotateY}`} className="bge-handle-connector" />
                  <g className="bge-line-control bge-translate-control" onPointerDown={(event) => startDrag(event, line.kind, line.row, line.col)}>
                    <circle cx={moveX} cy={moveY} r="17" className="bge-translate-halo" />
                    <path d={`M ${moveX - 8} ${moveY} h16 M ${moveX} ${moveY - 8} v16`} className="bge-translate-symbol" />
                  </g>
                  <g className="bge-line-control bge-rotate-control" onPointerDown={(event) => startDrag(event, rotateKind, line.row, line.col)}>
                    <circle cx={rotateX} cy={rotateY} r="18" className="bge-rotate-halo" />
                    <path d={`M ${rotateX - 8} ${rotateY + 2} a9 9 0 1 1 4 7 M ${rotateX - 8} ${rotateY + 2} l1 -7 M ${rotateX - 8} ${rotateY + 2} l7 1`} className="bge-rotate-symbol" />
                  </g>
                </g>;
              })}
              {nodes.map((line, row) => line.map((point, col) => { const active = selection?.type === "point" && selection.row === row && selection.col === col; return <g key={row + "-" + col} className={"bge-point-control" + (active ? " is-selected" : "")} onPointerDown={(event) => startDrag(event, "point", row, col)}>
                <circle cx={point.x} cy={point.y} r="16" className="bge-point-hit" />
                <circle cx={point.x} cy={point.y} r={(row === 0 || row === ROWS) && (col === 0 || col === COLUMNS) ? 13 : 7.5} className={(row === 0 || row === ROWS) && (col === 0 || col === COLUMNS) ? "bge-corner-handle" : "bge-point-handle"} />
                <circle cx={point.x} cy={point.y} r="2.2" className="bge-point-center" />
                {active && <circle cx={point.x} cy={point.y} r="17" className="bge-selected-point-ring" />}
              </g>; }))}
            </svg>
          </div>
        </div>
        <div className="bge-status" role="status">{selection?.type === "line" ? "تم تحديد " + (selection.kind === "row" ? "الصف " : "العمود ") + (selection.index + 1) + ". تظهر مقابض التحريك والتدوير لهذا الخط فقط." : selection?.type === "point" ? "تم تحديد نقطة التقاطع: صف " + (selection.row + 1) + "، عمود " + (selection.col + 1) + ". اسحبها لتعديل موضعها." : "الشبكة في وضع العرض الهادئ. حدد خطاً أو نقطة لإظهار أدوات التعديل."} {invalidReason || notice}</div>{backgroundName && <p className="bge-background-name">الخلفية الحالية: {backgroundName}{backgroundDirty ? " · تعديل غير محفوظ محلياً" : ""}</p>}
        {!validation.valid && <p className="bge-error">{validation.reason}</p>}
      </section>
      <aside className="bge-preview">
        <h2>معاينة Phaser الحية</h2>
        <p>هذه المعاينة تستقبل نقاط الشبكة أثناء السحب. الحفظ يكتب الهندسة إلى مصدر بيانات Studio للمرحلة، وتقرأها اللعبة عند تشغيلها.</p>
        <div className="bge-frame">
          {!previewReady && <div className="bge-frame-loading" role="status">{previewError || "جارٍ تطبيق خلفية المرحلة في معاينة Phaser..."}</div>}
          <iframe ref={frameRef} src={"/game?stage=" + stage + "&studioHudPreview=1&studioHudEditor=1"} title="معاينة ساحة المعركة الحية" style={{ visibility: previewReady ? "visible" : "hidden" }} onLoad={() => publish(nodes)} />
        </div>
        <div className="bge-legend"><span><i className="blue" /> حدد نقطة التقاطع لتعديلها</span><span><i className="green" /> تحريك خط كامل</span><span><i className="purple" /> تدوير الخط</span><span><i className="orange" /> زاوية الشبكة</span></div>
        {saved && <p className="bge-saved">تم حفظ شبكة المرحلة في مصدر Studio.</p>}
      </aside>
    </div>
  </main>;
}
