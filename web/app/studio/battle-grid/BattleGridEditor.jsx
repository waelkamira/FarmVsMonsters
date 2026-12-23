"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import calibration from "../../../game/data/farm-grid-calibration.json";
import { BATTLE_GRID_STORAGE_PREFIX, cloneGridNodes, validateGridNodes } from "../../../game/studio/battleGridMesh.mjs";
import "./battle-grid-editor.css";

const WIDTH = calibration.gameplayCanvas.width;
const HEIGHT = calibration.gameplayCanvas.height;
const COLUMNS = calibration.grid.columns;
const ROWS = calibration.grid.rows;

export default function BattleGridEditor() {
  const [stage, setStage] = useState(1);
  const [nodes, setNodes] = useState(() => cloneGridNodes(calibration.grid.controlPoints));
  const [notice, setNotice] = useState("اسحب أي نقطة زرقاء لتعديل تقاطع منفرد، أو المقبض الأصفر لتحريك الخط كاملاً.");
  const [invalidReason, setInvalidReason] = useState("");
  const [saved, setSaved] = useState(false);
  const frameRef = useRef(null);
  const dragRef = useRef(null);
  const svgRef = useRef(null);

  const validation = useMemo(() => validateGridNodes(nodes, COLUMNS, ROWS), [nodes]);

  const publish = useCallback((nextNodes, persist = false) => {
    const message = { type: "farm-studio-battle-grid", stage, controlPoints: nextNodes, persist };
    frameRef.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [stage]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BATTLE_GRID_STORAGE_PREFIX + stage);
      const candidate = raw ? JSON.parse(raw) : calibration.grid.controlPoints;
      const next = cloneGridNodes(candidate?.controlPoints || candidate);
      if (validateGridNodes(next, COLUMNS, ROWS).valid) setNodes(next);
      else setNodes(cloneGridNodes(calibration.grid.controlPoints));
    } catch {
      setNodes(cloneGridNodes(calibration.grid.controlPoints));
    }
    setInvalidReason("");
    setSaved(false);
  }, [stage]);

  useEffect(() => {
    publish(nodes);
  }, [nodes, publish]);

  useEffect(() => {
    const handlePreviewReady = (event) => {
      if (event.source !== frameRef.current?.contentWindow ||
          event.origin !== window.location.origin ||
          event.data?.type !== "farm-studio-battle-scene-ready" ||
          Number(event.data.stage) !== stage) return;
      publish(nodes);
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
    } else if (drag.kind === "row") {
      next[drag.row] = next[drag.row].map((node) => ({ x: node.x + dx, y: node.y + dy }));
    } else {
      for (let row = 0; row <= ROWS; row += 1) {
        next[row][drag.col] = { x: drag.original[row][drag.col].x + dx, y: drag.original[row][drag.col].y + dy };
      }
    }
    const result = validateGridNodes(next, COLUMNS, ROWS);
    if (result.valid) {
      setNodes(next);
      setInvalidReason("");
    } else {
      setInvalidReason(result.reason);
    }
  };

  const stopDrag = () => { dragRef.current = null; };

  const save = () => {
    if (!validation.valid) return;
    window.localStorage.setItem(BATTLE_GRID_STORAGE_PREFIX + stage, JSON.stringify({ version: 1, stage, columns: COLUMNS, rows: ROWS, controlPoints: nodes }));
    publish(nodes, true);
    setSaved(true);
    setNotice("تم حفظ هندسة الشبكة لهذه المرحلة في هذا المتصفح، وستستخدمها ساحة المعركة عند تشغيل المرحلة.");
  };

  const reset = () => {
    const next = cloneGridNodes(calibration.grid.controlPoints);
    setNodes(next);
    window.localStorage.removeItem(BATTLE_GRID_STORAGE_PREFIX + stage);
    setSaved(false);
    setNotice("أعيدت الشبكة إلى معايرة المشروع الأصلية.");
  };

  const lines = [];
  for (let row = 0; row <= ROWS; row += 1) lines.push({ kind: "row", row, points: nodes[row] });
  for (let col = 0; col <= COLUMNS; col += 1) lines.push({ kind: "column", col, points: nodes.map((line) => line[col]) });

  return <main className="battle-grid-editor" dir="rtl">
    <header className="bge-header">
      <div><small>FARM VS MONSTERS · STUDIO</small><h1>محرر هندسة شبكة المعركة</h1><p>شبكة حرة 8 × 5 فوق خلفية المرحلة، مع تحريك التقاطعات والخطوط كاملة.</p></div>
      <div className="bge-actions"><Link href="/studio">العودة إلى Studio</Link><label>المرحلة <select value={stage} onChange={(event) => setStage(Number(event.target.value))}>{Array.from({ length: 100 }, (_, index) => <option key={index + 1} value={index + 1}>المرحلة {index + 1}</option>)}</select></label><button onClick={save} disabled={!validation.valid}>حفظ هندسة الشبكة</button><button className="secondary" onClick={reset}>استعادة المعايرة الأصلية</button></div>
    </header>
    <div className="bge-layout">
      <section className="bge-workarea">
        <div className="bge-stage-title"><strong>معاينة الخلفية والشبكة · المرحلة {stage}</strong><span>الأزرق: نقطة تقاطع · الأصفر: تحريك خط · البرتقالي: زاوية</span></div>
        <div className="bge-canvas-wrap">
          <div className="bge-canvas">
            <img className="bge-background" src="/assets/backgrounds/farm-battlefield-clean.svg" alt="خلفية ساحة المزرعة المرجعية" draggable="false" />
            <svg ref={svgRef} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
              {lines.map((line) => <polyline key={line.kind + "-" + (line.row ?? line.col)} points={line.points.map((point) => point.x + "," + point.y).join(" ")} className="bge-grid-line" />)}
              {lines.map((line) => {
                const mid = line.points[Math.floor(line.points.length / 2)];
                return <g key={"handle-" + line.kind + "-" + (line.row ?? line.col)} className="bge-line-control" onPointerDown={(event) => startDrag(event, line.kind, line.row, line.col)}>
                  <circle cx={mid.x} cy={mid.y} r="11" className="bge-line-halo" />
                  <rect x={mid.x - 4.5} y={mid.y - 15} width="9" height="30" rx="4.5" transform={line.kind === "column" ? `rotate(90 ${mid.x} ${mid.y})` : undefined} className="bge-line-handle" />
                </g>;
              })}
              {nodes.map((line, row) => line.map((point, col) => <g key={row + "-" + col} className="bge-point-control" onPointerDown={(event) => startDrag(event, "point", row, col)}>
                <circle cx={point.x} cy={point.y} r={(row === 0 || row === ROWS) && (col === 0 || col === COLUMNS) ? 13 : 7.5} className={(row === 0 || row === ROWS) && (col === 0 || col === COLUMNS) ? "bge-corner-handle" : "bge-point-handle"} />
                <circle cx={point.x} cy={point.y} r="2.2" className="bge-point-center" />
              </g>))}
            </svg>
          </div>
        </div>
        <div className="bge-status" role="status">{invalidReason || notice}</div>
        {!validation.valid && <p className="bge-error">{validation.reason}</p>}
      </section>
      <aside className="bge-preview">
        <h2>معاينة Phaser الحية</h2>
        <p>هذه المعاينة تستقبل نقاط الشبكة أثناء السحب. الحفظ يجعلها متاحة عند تشغيل المرحلة من اللعبة في هذا المتصفح.</p>
        <div className="bge-frame"><iframe ref={frameRef} src={"/game?stage=" + stage + "&studioHudPreview=1&studioHudEditor=1"} title="معاينة ساحة المعركة الحية" onLoad={() => publish(nodes)} /></div>
        <div className="bge-legend"><span><i className="blue" /> نقطة تقاطع قابلة للسحب</span><span><i className="yellow" /> تحريك خط كامل</span><span><i className="orange" /> زاوية الشبكة</span></div>
        {saved && <p className="bge-saved">تم حفظ شبكة المرحلة محلياً.</p>}
      </aside>
    </div>
  </main>;
}
