"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SKELETAL_EASES, SKELETAL_EVENT_TYPES, collectSkeletalClipEvents, createSkeletalRigProfile, evaluateSkeletalClip, snapSkeletalKeyframeTime } from "../../../game/studio/skeletalAnimation.mjs";
import * as Rig from "../../../game/studio/rigEditorModel.mjs";
import { createStandardRigProfile, listStandardRigTemplates } from "../../../game/studio/standardRigTemplates.mjs";
import PartCutter from "./PartCutter.jsx";
import "./rig-editor.css";

const EASE_LABELS = { linear: "خطي", in: "بطيء ثم سريع", out: "سريع ثم بطيء", inout: "ناعم", stepped: "قفزة" };
const EVENT_LABELS = { fire: "إطلاق (fire)", hit: "ضربة (hit)", footstep: "خطوة", sound: "صوت", spawn: "ظهور", death: "موت" };
const TOOLS = [["move", "تحريك"], ["rotate", "تدوير"], ["scale", "تحجيم"], ["pivot", "المحور"], ["muzzle", "نقطة الإطلاق"]];
const CANVAS_W = 760;
const CANVAS_H = 520;

const deg = (radians) => radians * 180 / Math.PI;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

async function readJson(response) { return response.json().catch(() => ({})); }

export default function SkeletalRigStudio({ initialAssetId = "" }) {
  const [auth, setAuth] = useState("checking");
  const [registry, setRegistry] = useState([]);
  const [assetId, setAssetId] = useState(initialAssetId);
  const [history, setHistory] = useState({ past: [], present: null, future: [] });
  const [savedJson, setSavedJson] = useState("");
  const [clipId, setClipId] = useState("idle");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState("animate");
  const [tool, setTool] = useState("move");
  const [selectedBone, setSelectedBone] = useState("root");
  const [selectedKey, setSelectedKey] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [showHitboxes, setShowHitboxes] = useState(true);
  const [ownerInfo, setOwnerInfo] = useState(null);
  const [partSizes, setPartSizes] = useState({});
  const [imageVersion, setImageVersion] = useState(0);
  const [cutting, setCutting] = useState(false);
  const [presetId, setPresetId] = useState(Rig.RIG_PRESETS[0].id);
  const [rigTemplateSelection, setRigTemplateSelection] = useState({});
  const [amplitude, setAmplitude] = useState(1);
  const [eventType, setEventType] = useState("fire");
  const [lastEvent, setLastEvent] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const canvasRef = useRef(null);
  const imagesRef = useRef(new Map());
  const dragRef = useRef(null);
  const playRef = useRef({ last: 0, handle: 0 });
  const draft = history.present;

  const owner = useMemo(() => registry.find((asset) => asset.id === assetId && ["plant", "monster"].includes(asset.type)) || null, [registry, assetId]);
  const rigTemplateId = rigTemplateSelection[assetId] || (owner?.type === "plant" ? "plant_stem" : "humanoid");
  const characters = useMemo(() => registry.filter((asset) => ["plant", "monster"].includes(asset.type)), [registry]);
  const activeOwnerInfo = ownerInfo?.ownerId === owner?.id ? ownerInfo : null;
  const partAssets = useMemo(() => registry.filter((asset) => ["item", "plant", "monster", "effect"].includes(asset.type) && asset.path && asset.status !== "archived" && asset.id !== assetId), [registry, assetId]);
  const dirty = Boolean(draft) && JSON.stringify(draft) !== savedJson;
  const rootId = draft?.bones?.find((bone) => bone.parentId === null)?.id || "root";

  // ---------- history ----------
  const commit = useCallback((next) => setHistory((current) => current.present === next ? current : { past: [...current.past.slice(-79), current.present], present: next, future: [] }), []);
  const transient = useCallback((next) => setHistory((current) => ({ ...current, present: next })), []);
  const snapshot = useCallback(() => setHistory((current) => ({ ...current, past: [...current.past.slice(-79), current.present], future: [] })), []);
  const undo = useCallback(() => setHistory((current) => current.past.length ? { past: current.past.slice(0, -1), present: current.past.at(-1), future: [current.present, ...current.future] } : current), []);
  const redo = useCallback(() => setHistory((current) => current.future.length ? { past: [...current.past, current.present], present: current.future[0], future: current.future.slice(1) } : current), []);

  // ---------- session + registry ----------
  const loadRegistry = useCallback(async () => {
    const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
    const data = await readJson(response);
    if (!response.ok) throw new Error(data.error || "تعذر قراءة مكتبة Studio.");
    setRegistry(data.assets || []);
    return data.assets || [];
  }, []);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await fetch("/api/studio/session", { cache: "no-store", credentials: "same-origin" });
        if (!session.ok) throw new Error("no-session");
        const assets = await loadRegistry();
        if (!active) return;
        setAuth("ok");
        setAssetId((current) => assets.some((asset) => asset.id === current && ["plant", "monster"].includes(asset.type)) ? current : (assets.find((asset) => ["plant", "monster"].includes(asset.type))?.id || ""));
      } catch { if (active) setAuth("none"); }
    })();
    return () => { active = false; };
  }, [loadRegistry]);

  // ---------- load character (image + existing rig) ----------
  useEffect(() => {
    if (!owner) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      const columns = owner.spriteSheet ? Math.max(1, Number(owner.columns) || 1) : 1;
      const rows = owner.spriteSheet ? Math.max(1, Number(owner.rows) || 1) : 1;
      setOwnerInfo({ ownerId: owner.id, image, frameWidth: Math.floor(image.naturalWidth / columns), frameHeight: Math.floor(image.naturalHeight / rows) });
      const existing = owner.rigProfile ? Rig.cloneDraft(owner.rigProfile) : null;
      setHistory({ past: [], present: existing, future: [] });
      setSavedJson(existing ? JSON.stringify(existing) : "");
      setClipId(existing?.clips?.[0]?.id || "idle");
      setSelectedBone(existing?.bones?.find((bone) => bone.parentId === null)?.id || "root");
      setTime(0); setPlaying(false); setSelectedKey(null);
    };
    image.onerror = () => { if (active) setMessage("تعذر تحميل صورة الشخصية."); };
    image.src = owner.previewUrl || owner.path;
    return () => { active = false; image.onload = null; image.onerror = null; };
    // Reload only when switching character, not when the registry refreshes after a save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, owner?.id]);

  // ---------- part images ----------
  useEffect(() => {
    if (!draft) return;
    draft.bones.forEach((bone) => {
      const partId = bone.part?.assetId;
      if (!partId || imagesRef.current.has(partId)) return;
      const asset = registry.find((item) => item.id === partId);
      if (!asset?.path) return;
      const entry = { loading: true };
      imagesRef.current.set(partId, entry);
      const image = new Image();
      image.onload = () => {
        const columns = asset.spriteSheet ? Math.max(1, Number(asset.columns) || 1) : 1;
        const rows = asset.spriteSheet ? Math.max(1, Number(asset.rows) || 1) : 1;
        const frameWidth = Math.floor(image.naturalWidth / columns);
        const frameHeight = Math.floor(image.naturalHeight / rows);
        imagesRef.current.set(partId, { image, columns, rows, frameWidth, frameHeight });
        setPartSizes((current) => ({ ...current, [partId]: { width: frameWidth, height: frameHeight } }));
        setImageVersion((value) => value + 1);
      };
      image.onerror = () => imagesRef.current.delete(partId);
      image.src = asset.previewUrl || asset.path;
    });
  }, [draft, registry]);

  const bonePartSizes = useMemo(() => {
    const sizes = {};
    (draft?.bones || []).forEach((bone) => {
      const size = bone.part && partSizes[bone.part.assetId];
      if (size) sizes[bone.id] = size;
    });
    return sizes;
  }, [draft, partSizes]);

  // ---------- profile + pose ----------
  const validation = useMemo(() => {
    if (!draft) return { profile: null, error: "" };
    try { return { profile: createSkeletalRigProfile(draft), error: "" }; } catch (error) { return { profile: null, error: error.message }; }
  }, [draft]);
  const clip = draft ? Rig.getClip(draft, clipId) || draft.clips[0] : null;
  const pose = useMemo(() => {
    if (!draft || !validation.profile) return null;
    if (mode === "setup") {
      const world = Rig.getSetupWorld(draft);
      const bones = Object.fromEntries(world);
      return { bones, localBones: Object.fromEntries(draft.bones.map((bone) => [bone.id, { x: bone.x, y: bone.y, rotation: bone.rotation, scaleX: bone.scaleX, scaleY: bone.scaleY }])) };
    }
    return evaluateSkeletalClip(validation.profile, clip.id, time);
  }, [draft, validation, mode, clip, time]);

  // ---------- playback ----------
  useEffect(() => {
    if (!playing || !clip || mode === "setup") return;
    playRef.current.last = performance.now();
    let previous = time;
    const tick = (now) => {
      const delta = Math.min(100, now - playRef.current.last);
      playRef.current.last = now;
      let next = previous + delta;
      const fired = collectSkeletalClipEvents(clip, previous, next);
      if (fired.length) setLastEvent(fired.map((event) => EVENT_LABELS[event.type] || event.type).join(" + "));
      if (next >= clip.durationMs) {
        if (clip.loop) next %= clip.durationMs; else { setTime(clip.durationMs); setPlaying(false); return; }
      }
      previous = next; setTime(next);
      playRef.current.handle = requestAnimationFrame(tick);
    };
    playRef.current.handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(playRef.current.handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, clip?.id, clip?.durationMs, clip?.loop, mode]);
  useEffect(() => { if (!lastEvent) return; const timer = setTimeout(() => setLastEvent(""), 700); return () => clearTimeout(timer); }, [lastEvent]);

  // ---------- drawing ----------
  const origin = useMemo(() => ({ x: CANVAS_W / 2, y: CANVAS_H * 0.78 }), []);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, CANVAS_W, CANVAS_H);
    context.fillStyle = "#26301f"; context.fillRect(0, 0, CANVAS_W, CANVAS_H);
    context.strokeStyle = "rgba(255,255,255,.12)"; context.lineWidth = 1;
    for (let x = origin.x % (50 * zoom); x < CANVAS_W; x += 50 * zoom) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, CANVAS_H); context.stroke(); }
    context.strokeStyle = "rgba(255,220,120,.55)"; context.beginPath(); context.moveTo(0, origin.y); context.lineTo(CANVAS_W, origin.y); context.stroke();
    if (!draft || !pose) return;
    for (const boneId of Rig.getDrawOrder(draft)) {
      const bone = Rig.getBone(draft, boneId); const info = bone.part && imagesRef.current.get(bone.part.assetId); const t = pose.bones[boneId];
      if (!info?.image || !t) continue;
      const frame = Math.min(bone.part.frame, info.columns * info.rows - 1);
      context.save();
      context.translate(origin.x + t.x * zoom, origin.y + t.y * zoom); context.rotate(t.rotation * Math.PI / 180); context.scale(t.scaleX * zoom, t.scaleY * zoom);
      context.drawImage(info.image, (frame % info.columns) * info.frameWidth, Math.floor(frame / info.columns) * info.frameHeight, info.frameWidth, info.frameHeight, -bone.pivot.x, -bone.pivot.y, info.frameWidth, info.frameHeight);
      context.restore();
    }
    // joints
    for (const bone of draft.bones) {
      const t = pose.bones[bone.id]; if (!t) continue;
      const parent = bone.parentId ? pose.bones[bone.parentId] : null;
      if (parent) { context.strokeStyle = "rgba(120,200,255,.5)"; context.beginPath(); context.moveTo(origin.x + parent.x * zoom, origin.y + parent.y * zoom); context.lineTo(origin.x + t.x * zoom, origin.y + t.y * zoom); context.stroke(); }
      context.fillStyle = bone.id === selectedBone ? "#ffd24a" : "rgba(120,200,255,.9)";
      context.beginPath(); context.arc(origin.x + t.x * zoom, origin.y + t.y * zoom, bone.id === selectedBone ? 5 : 3, 0, Math.PI * 2); context.fill();    }
    // selected part outline
    const selected = Rig.getBone(draft, selectedBone);
    const size = bonePartSizes[selectedBone];
    const st = pose.bones[selectedBone];
    if (selected?.part && size && st) {
      context.save();
      context.translate(origin.x + st.x * zoom, origin.y + st.y * zoom); context.rotate(st.rotation * Math.PI / 180); context.scale(st.scaleX * zoom, st.scaleY * zoom);
      context.strokeStyle = "#ffd24a"; context.setLineDash([5, 4]); context.lineWidth = 1.5 / Math.max(.2, Math.abs(st.scaleX * zoom));
      context.strokeRect(-selected.pivot.x, -selected.pivot.y, size.width, size.height); context.restore();
    }
    // attachments + hitboxes
    for (const attachment of draft.attachments) {
      const t = pose.bones[attachment.boneId]; if (!t) continue;
      const r = t.rotation * Math.PI / 180;
      const x = t.x + attachment.x * t.scaleX * Math.cos(r) - attachment.y * t.scaleY * Math.sin(r);
      const y = t.y + attachment.x * t.scaleX * Math.sin(r) + attachment.y * t.scaleY * Math.cos(r);
      context.strokeStyle = "#ff6b6b"; context.lineWidth = 2; context.beginPath();
      context.moveTo(origin.x + x * zoom - 8, origin.y + y * zoom); context.lineTo(origin.x + x * zoom + 8, origin.y + y * zoom);
      context.moveTo(origin.x + x * zoom, origin.y + y * zoom - 8); context.lineTo(origin.x + x * zoom, origin.y + y * zoom + 8); context.stroke();
    }
    if (showHitboxes) for (const hitbox of draft.hitboxes) {
      const t = pose.bones[hitbox.boneId]; if (!t) continue;
      context.save();
      context.translate(origin.x + t.x * zoom, origin.y + t.y * zoom); context.rotate(t.rotation * Math.PI / 180); context.scale(t.scaleX * zoom, t.scaleY * zoom);
      context.strokeStyle = hitbox.kind === "attack" ? "#ff7a45" : "#6bff9a"; context.lineWidth = 1.5; context.setLineDash([]);
      context.strokeRect(hitbox.x - hitbox.width / 2, hitbox.y - hitbox.height / 2, hitbox.width, hitbox.height); context.restore();
    }
  }, [draft, pose, zoom, selectedBone, bonePartSizes, showHitboxes, origin, imageVersion]);

  // ---------- editing helpers ----------
  const animating = mode === "animate";
  function localOf(boneId) { return pose?.localBones?.[boneId] || Rig.getBone(draft, boneId); }
  function applyPatch(boneId, patch, { live = false } = {}) {
    if (!draft) return;
    const setter = live ? transient : commit;
    try {
      if (animating && clip) {
        const snapped = snapSkeletalKeyframeTime(clip, time);
        setTime(snapped); setSelectedKey(snapped);
        setter(Rig.upsertKeyframe(draft, clip.id, boneId, snapped, patch));
      } else setter(Rig.updateBone(draft, boneId, patch));
    } catch (error) { setMessage(error.message); }
  }
  const toWorld = (event) => {
    const box = canvasRef.current.getBoundingClientRect();
    const px = (event.clientX - box.left) * (CANVAS_W / box.width), py = (event.clientY - box.top) * (CANVAS_H / box.height);
    return { x: (px - origin.x) / zoom, y: (py - origin.y) / zoom };
  };

  function onPointerDown(event) {
    if (!draft || !pose) return;
    const p = toWorld(event);
    setPlaying(false);
    if (tool === "muzzle") {
      const t = pose.bones[selectedBone]; if (!t) return;
      const local = Rig.worldToBoneLocal(t, p);
      commit(Rig.setAttachment(draft, { id: "muzzle", boneId: selectedBone, x: local.x, y: local.y }));
      return;
    }
    let boneId = selectedBone;
    if (tool !== "pivot") {
      const hit = Rig.pickBoneAt(draft, pose.bones, bonePartSizes, p.x, p.y);
      if (hit) { boneId = hit; setSelectedBone(hit); }
    }
    const bone = Rig.getBone(draft, boneId); const world = pose.bones[boneId]; if (!bone || !world) return;
    if (tool === "pivot" && animating) { setMessage("غيّر المحور من وضع «الهيكل» (Setup) قبل التحريك."); return; }
    canvasRef.current.setPointerCapture?.(event.pointerId);
    snapshot();
    dragRef.current = { boneId, tool, start: p, local: { ...localOf(boneId) }, world: { ...world }, parent: bone.parentId ? { ...pose.bones[bone.parentId] } : { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, pivot: { ...bone.pivot }, startDraft: draft, a0: Math.atan2(p.y - world.y, p.x - world.x), d0: Math.max(1, dist(p, world)) };
  }
  function onPointerMove(event) {
    const drag = dragRef.current; if (!drag || event.buttons !== 1) return;
    const p = toWorld(event);
    if (drag.tool === "move") {
      const delta = Rig.worldToBoneLocal({ x: 0, y: 0, rotation: drag.parent.rotation, scaleX: drag.parent.scaleX, scaleY: drag.parent.scaleY }, { x: p.x - drag.start.x, y: p.y - drag.start.y });
      applyPatch(drag.boneId, { x: drag.local.x + delta.x, y: drag.local.y + delta.y }, { live: true });
    } else if (drag.tool === "rotate") {
      applyPatch(drag.boneId, { rotation: drag.local.rotation + deg(Math.atan2(p.y - drag.world.y, p.x - drag.world.x) - drag.a0) }, { live: true });
    } else if (drag.tool === "scale") {
      const k = dist(p, drag.world) / drag.d0;
      applyPatch(drag.boneId, { scaleX: drag.local.scaleX * k, scaleY: drag.local.scaleY * k }, { live: true });
    } else if (drag.tool === "pivot") {
      const local = Rig.worldToBoneLocal(drag.world, p);
      try { transient(Rig.setPivotKeepImage(drag.startDraft, drag.boneId, { x: drag.pivot.x + local.x, y: drag.pivot.y + local.y })); } catch (error) { setMessage(error.message); }
    }
  }
  function onPointerUp() { dragRef.current = null; }

  useEffect(() => {
    const onKey = (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") { event.preventDefault(); redo(); }
      if (event.key === " ") { event.preventDefault(); setPlaying((value) => !value); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ---------- parts ----------
  async function uploadPartAsset(displayName, blob) {
    const base = String(displayName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || "part";
    const prefix = owner.id.slice(0, 28);
    const taken = new Set(registry.map((asset) => asset.id));
    let id = prefix + "-p-" + base, counter = 2;
    while (taken.has(id) && counter < 200) { id = prefix + "-p-" + base + "-" + counter; counter += 1; }
    const form = new FormData();
    form.set("id", id); form.set("type", "item"); form.set("name", displayName);
    form.set("file", blob, "part.png");
    const response = await fetch("/api/studio/assets", { method: "POST", credentials: "same-origin", body: form });
    const data = await readJson(response);
    if (!response.ok) throw new Error(data.error || "فشل رفع الجزء.");
    const image = new Image();
    const url = URL.createObjectURL(blob);
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    imagesRef.current.set(data.asset?.id || id, { image, columns: 1, rows: 1, frameWidth: image.naturalWidth, frameHeight: image.naturalHeight });
    setPartSizes((current) => ({ ...current, [data.asset?.id || id]: { width: image.naturalWidth, height: image.naturalHeight } }));
    setImageVersion((value) => value + 1);
    loadRegistry().catch(() => {});
    return data.asset?.id || id;
  }
  async function addCutPart({ blob, name, rect, source }) {
    setCutting(false); setBusy(true); setMessage("جارٍ رفع الجزء…");
    try {
      const assetPartId = await uploadPartAsset(name, blob);
      const base = draft || Rig.createEmptyDraft({ width: source.width, height: source.height });
      const baseRoot = base.bones.find((bone) => bone.parentId === null)?.id || "root";
      const { draft: next, boneId } = Rig.addCutPart(base, { assetId: assetPartId, name, rect, source, parentId: baseRoot });
      commit(next); setSelectedBone(boneId); setMessage("تمت إضافة الجزء «" + name + "». اسحبه أو اضبط محوره من وضع الهيكل.");
    } catch (error) { setMessage(error.message || "تعذر إضافة الجزء."); } finally { setBusy(false); }
  }
  async function addUploadedPart(file) {
    if (!file) return;
    setBusy(true); setMessage("جارٍ رفع الجزء…");
    try {
      const name = file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "part";
      const assetPartId = await uploadPartAsset(name, file);
      const info = imagesRef.current.get(assetPartId);
      const base = draft || Rig.createEmptyDraft({ width: activeOwnerInfo?.frameWidth || 256, height: activeOwnerInfo?.frameHeight || 256 });
      const { draft: next, boneId } = Rig.addBone(base, { name, id: name, parentId: base.bones.find((bone) => bone.parentId === null)?.id || "root", part: { assetId: assetPartId, frame: 0 }, pivot: { x: info.frameWidth / 2, y: info.frameHeight / 2 }, x: 0, y: -info.frameHeight / 2 });
      commit(next); setSelectedBone(boneId); setMessage("تمت إضافة الجزء. حرّكه إلى مكانه بأداة التحريك.");
    } catch (error) { setMessage(error.message || "تعذر رفع الجزء."); } finally { setBusy(false); }
  }
  function startFromStandardTemplate() {
    if (!owner) return;
    try {
      const profile=createStandardRigProfile({
        rigId:rigTemplateId,
        canvas:{width:activeOwnerInfo?.frameWidth||256,height:activeOwnerInfo?.frameHeight||256}
      });
      const next=Rig.cloneDraft(profile);
      setHistory({past:[],present:next,future:[]});
      setSavedJson("");
      setClipId("idle");setSelectedBone("root");setTime(0);setPlaying(false);setSelectedKey(null);setMode("setup");
      setMessage("تم إنشاء هيكل "+rigTemplateId+" القياسي. اختر العظام واربط بها الأجزاء المقصوصة من مكتبة الشخصية.");
    } catch(error) { setMessage(error.message||"تعذر إنشاء الهيكل القياسي."); }
  }

  async function startFromWholeImage() {
    if (!activeOwnerInfo) return;
    setBusy(true); setMessage("جارٍ تجهيز الهيكل من الصورة كاملة…");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = activeOwnerInfo.frameWidth; canvas.height = activeOwnerInfo.frameHeight;
      canvas.getContext("2d").drawImage(activeOwnerInfo.image, 0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const assetPartId = await uploadPartAsset("body", blob);
      const { draft: next, boneId } = Rig.addCutPart(Rig.createEmptyDraft({ width: canvas.width, height: canvas.height }), { assetId: assetPartId, name: "body", rect: { x: 0, y: 0, width: canvas.width, height: canvas.height }, source: { width: canvas.width, height: canvas.height }, pivot: { x: canvas.width / 2, y: canvas.height } });
      commit(next); setSelectedBone(boneId); setMessage("تم. الآن اقتطع أجزاء إضافية (رأس، ورقة…) أو طبّق حركة جاهزة.");
    } catch (error) { setMessage(error.message || "تعذر إنشاء الهيكل."); } finally { setBusy(false); }
  }
  async function handleUseExistingPart(assetPartId) {
    if (!assetPartId) return;
    const asset = registry.find((item) => item.id === assetPartId);
    if (!asset) return;
    setBusy(true);
    try {
      let info = imagesRef.current.get(assetPartId);
      if (!info?.image) {
        const image = new Image();
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = asset.previewUrl || asset.path; });
        const columns = asset.spriteSheet ? Math.max(1, Number(asset.columns) || 1) : 1;
        const rows = asset.spriteSheet ? Math.max(1, Number(asset.rows) || 1) : 1;
        info = { image, columns, rows, frameWidth: Math.floor(image.naturalWidth / columns), frameHeight: Math.floor(image.naturalHeight / rows) };
        imagesRef.current.set(assetPartId, info);
        setPartSizes((current) => ({ ...current, [assetPartId]: { width: info.frameWidth, height: info.frameHeight } }));
        setImageVersion((value) => value + 1);
      }
      const base = draft || Rig.createEmptyDraft({ width: activeOwnerInfo?.frameWidth || 256, height: activeOwnerInfo?.frameHeight || 256 });
      const { draft: next, boneId } = Rig.addBone(base, { name: asset.name || asset.id, id: asset.id, parentId: base.bones.find((bone) => bone.parentId === null)?.id || "root", part: { assetId: assetPartId, frame: 0 }, pivot: { x: info.frameWidth / 2, y: info.frameHeight / 2 }, x: 0, y: -info.frameHeight / 2 });
      commit(next); setSelectedBone(boneId);
    } catch (error) { setMessage(error.message || "تعذر تحميل الجزء."); } finally { setBusy(false); }
  }

  // ---------- timeline actions ----------
  function mutate(fn) { try { const next = fn(draft); if (next && next !== draft) commit(next); } catch (error) { setMessage(error.message); } }
  const track = draft && clip ? Rig.getTrack(draft, clip.id, selectedBone) : null;
  const selectedKeyData = track?.keyframes.find((key) => key.timeMs === selectedKey) || null;
  const frameMs = clip ? Math.round(1000 / clip.fps) : 42;

  function addKeyHere() {
    if (!clip) return;
    const snapped = snapSkeletalKeyframeTime(clip, time);
    mutate((current) => Rig.upsertKeyframe(current, clip.id, selectedBone, snapped, {}));
    setTime(snapped); setSelectedKey(snapped);
  }
  function addStarterClips() {
    mutate((current) => {
      let next = current;
      const currentRoot = next.bones.find((bone) => bone.parentId === null)?.id;
      const tops = next.bones.filter((bone) => bone.parentId === currentRoot).map((bone) => bone.id);
      const plan = [["idle", "breathe"], ["move", "bob"], ["attack", "strike"], ["hit", "flinch"], ["death", "fall"]];
      for (const [id, preset] of plan) {
        if (!Rig.getClip(next, id)) next = Rig.addClip(next, { id, name: id }).draft;
        const target = Rig.getClip(next, id);
        if (target.tracks.length === 0) next = Rig.applyPreset(next, id, preset, tops, { amplitude: 1 });      }      return next;
    });
    setMessage("تمت إضافة الحركات القياسية idle / move / attack / hit / death (يستخدمها المحرك بهذه الأسماء). عدّلها كما تشاء.");
  }

  // ---------- save ----------
  function exportRigJson() {
    if(!draft) return;
    try {
      const profile=createSkeletalRigProfile(draft);
      const blob=new Blob([JSON.stringify(profile,null,2)],{type:"application/json"});
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");
      link.href=url;link.download=(owner?.id||"character")+".rig.json";
      document.body.appendChild(link);link.click();link.remove();
      URL.revokeObjectURL(url);
      setMessage("تم تصدير ملف JSON للهيكل.");
    } catch(error) { setMessage("تعذر تصدير JSON: "+error.message); }
  }

  async function save() {
    if (!owner || !draft) return;
    let profile;
    try { profile = createSkeletalRigProfile(draft); } catch (error) { setMessage("لا يمكن الحفظ: " + error.message); return; }
    setBusy(true); setMessage("جارٍ حفظ الهيكل…");
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: owner.id, operation: "set-authoring-profile", profileType: "skeletalRig", profile, expectedRevision: owner.revision || 1 })
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "تعذر حفظ الهيكل.");
      setSavedJson(JSON.stringify(draft));
      await loadRegistry();
      setMessage("تم حفظ الهيكل كإصدار جديد من الشخصية (مسودة).");
    } catch (error) { setMessage(error.message || "تعذر حفظ الهيكل."); } finally { setBusy(false); }
  }
  async function removeRigFromAsset() {
    if (!owner || !window.confirm("حذف الهيكل (Rig) من هذه الشخصية والعودة إلى الـSprite Sheet؟")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/studio/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: owner.id, operation: "set-authoring-profile", profileType: "skeletalRig", profile: null, expectedRevision: owner.revision || 1 })
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "تعذر حذف الهيكل.");
      setHistory({ past: [], present: null, future: [] }); setSavedJson("");
      await loadRegistry(); setMessage("تم حذف الهيكل من الشخصية.");
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }

  // ---------- render ----------
  if (auth === "checking") return <main className="rig-page" dir="rtl"><p>جارٍ التحقق من الجلسة…</p></main>;
  if (auth === "none") return <main className="rig-page" dir="rtl"><h1>محرر العظام</h1><p>سجّل الدخول أولاً من <Link href="/fx-studio">FX Studio</Link> ثم ارجع إلى هذه الصفحة.</p></main>;

  const selectedBoneData = draft ? Rig.getBone(draft, selectedBone) : null;
  const local = selectedBoneData && pose ? localOf(selectedBone) : null;
  const depthOf = (bone) => { let d = 0, cur = bone; while (cur?.parentId) { d += 1; cur = Rig.getBone(draft, cur.parentId); } return d; };
  const descendants = (id) => { const out = new Set(); const walk = (x) => Rig.getChildren(draft, x).forEach((c) => { out.add(c.id); walk(c.id); }); walk(id); return out; };
  const numberField = (label, field, step = 1) => <label>{label}<input type="number" step={step} value={Number((local?.[field] ?? 0).toFixed(3))} disabled={!selectedBoneData} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value)) applyPatch(selectedBone, { [field]: value }); }} /></label>;

  return <main className="rig-page" dir="rtl">
    <header className="rig-head">
      <div><small>FARM VS MONSTERS · SKELETAL ANIMATION</small><h1>محرر العظام والحركة</h1><p>قصّ الشخصية إلى أجزاء، اربطها بعظام، ثم حرّكها بمفاتيح وإيزينغ وأحداث (إطلاق/إصابة) — بأسلوب PvZ.</p></div>
      <nav><Link href={"/fx-studio" + (assetId ? "?asset=" + encodeURIComponent(assetId) : "")}>العودة إلى FX Studio ↗</Link></nav>
    </header>

    <section className="rig-toolbar">
      <label>الشخصية<select value={assetId} onChange={(event) => { if (!dirty || window.confirm("توجد تعديلات غير محفوظة. المتابعة وفقدانها؟")) setAssetId(event.target.value); }}>{characters.map((asset) => <option key={asset.id} value={asset.id}>{asset.name || asset.id}</option>)}</select></label>
      <button type="button" onClick={undo} disabled={!history.past.length}>تراجع</button>
      <button type="button" onClick={redo} disabled={!history.future.length}>إعادة</button>
      <div className="rig-seg" role="group" aria-label="الوضع">
        <button type="button" className={mode === "animate" ? "on" : ""} onClick={() => setMode("animate")}>تحريك (Animate)</button>
        <button type="button" className={mode === "setup" ? "on" : ""} onClick={() => { setMode("setup"); setPlaying(false); }}>الهيكل (Setup)</button>
      </div>
      <button type="button" className="rig-primary" disabled={busy || !draft || Boolean(validation.error) || !dirty} onClick={save}>{busy ? "…" : "حفظ في الشخصية"}</button>
      <button type="button" disabled={!draft || Boolean(validation.error)} onClick={exportRigJson}>تصدير JSON</button>
      {owner?.rigProfile && <button type="button" disabled={busy} onClick={removeRigFromAsset}>حذف الـRig</button>}
      {dirty && <span className="rig-dirty">● تعديلات غير محفوظة</span>}
    </section>
    {validation.error && <p className="rig-error" role="alert">الهيكل غير صالح للحفظ: {validation.error}</p>}
    {message && <p className="rig-message" role="status">{message}</p>}

    {!draft ? <section className="rig-start">
      <h2>ابدأ الهيكل</h2>
      <p>{owner ? "«" + (owner.name || owner.id) + "» ليس له هيكل بعد." : "اختر شخصية."} أسرع طريقة: ابدأ بالصورة كاملة كجزء واحد وطبّق حركات جاهزة، ثم اقتطع أجزاء أدق لاحقاً.</p>
      <div className="rig-row">
        <label>قالب الهيكل القياسي<select value={rigTemplateId} onChange={(event)=>setRigTemplateSelection((current)=>({...current,[assetId]:event.target.value}))}>{listStandardRigTemplates().map((template)=><option key={template.id} value={template.id}>{template.id} · {template.boneCount} عظمة</option>)}</select></label>
        <button type="button" className="rig-primary" disabled={!owner || busy} onClick={startFromStandardTemplate}>إنشاء هيكل قياسي</button>
        <button type="button" disabled={!activeOwnerInfo || busy} onClick={startFromWholeImage}>ابدأ من الصورة كاملة</button>
        <button type="button" disabled={!activeOwnerInfo || busy} onClick={() => setCutting(true)}>اقتطع الجزء الأول</button>
        <label className="rig-file">رفع جزء جاهز (PNG)<input type="file" accept="image/png,image/webp" disabled={busy || !owner} onChange={(event) => { addUploadedPart(event.target.files?.[0]); event.target.value = ""; }} /></label>
      </div>
    </section> : <div className="rig-grid">
      <aside className="rig-panel">
        <h3>العظام والأجزاء</h3>
        <ul className="rig-tree">{draft.bones.map((bone) => <li key={bone.id} style={{ paddingInlineStart: depthOf(bone) * 14 }}><button type="button" className={bone.id === selectedBone ? "on" : ""} onClick={() => setSelectedBone(bone.id)}>{bone.part ? "🖼 " : "◦ "}{bone.name || bone.id}</button></li>)}</ul>
        <div className="rig-row">
          <button type="button" disabled={!activeOwnerInfo || busy} onClick={() => setCutting(true)}>＋ اقتطاع جزء</button>
          <label className="rig-file">＋ رفع جزء<input type="file" accept="image/png,image/webp" disabled={busy} onChange={(event) => { addUploadedPart(event.target.files?.[0]); event.target.value = ""; }} /></label>
        </div>
        {partAssets.length > 0 && <label>استخدام جزء موجود<select value="" onChange={(event) => handleUseExistingPart(event.target.value)}><option value="">اختر…</option>{partAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name || asset.id}</option>)}</select></label>}
        {selectedBoneData && <div className="rig-box">
          <h4>{selectedBoneData.name || selectedBoneData.id}</h4>
          <label>الاسم<input value={selectedBoneData.name || ""} onChange={(event) => commit(Rig.updateBone(draft, selectedBone, { name: event.target.value }))} /></label>
          {selectedBoneData.parentId !== null && <label>الأب<select value={selectedBoneData.parentId} onChange={(event) => { if (!Rig.getBone(draft, selectedBone) || window.confirm("تغيير الأب يمسح مفاتيح هذه العظمة. المتابعة؟")) mutate((current) => Rig.setBoneParent(current, selectedBone, event.target.value)); }}>{draft.bones.filter((bone) => bone.id !== selectedBone && !descendants(selectedBone).has(bone.id)).map((bone) => <option key={bone.id} value={bone.id}>{bone.name || bone.id}</option>)}</select></label>}
          {selectedBoneData.parentId !== null && <div className="rig-row"><button type="button" onClick={() => mutate((current) => Rig.moveBoneOrder(current, selectedBone, -1))}>▲ خلف</button><button type="button" onClick={() => mutate((current) => Rig.moveBoneOrder(current, selectedBone, 1))}>▼ أمام</button><button type="button" onClick={() => { if (window.confirm("حذف العظمة؟ يُنقل أبناؤها إلى أبيها.")) { mutate((current) => Rig.removeBone(current, selectedBone)); setSelectedBone(rootId); } }}>حذف</button></div>}
          <div className="rig-nums">{numberField("X", "x")}{numberField("Y", "y")}{numberField("دوران°", "rotation", 1)}{numberField("حجم X", "scaleX", .05)}{numberField("حجم Y", "scaleY", .05)}</div>
          <label>صورة هذا الجزء<select value={selectedBoneData.part?.assetId||""} onChange={(event)=>{
            const assetId=event.target.value;
            const size=partSizes[assetId];
            mutate((current)=>Rig.updateBone(current,selectedBone,{part:assetId?{assetId,frame:0}:null,pivot:size?{x:size.width/2,y:size.height/2}:{x:0,y:0}}));
          }}><option value="">بدون صورة</option>{partAssets.map((asset)=><option key={asset.id} value={asset.id}>{asset.name||asset.id}</option>)}</select></label>
          {selectedBoneData.part && <div className="rig-row"><button type="button" onClick={() => { const size = bonePartSizes[selectedBone]; if (size) mutate((current) => Rig.setPivotKeepImage(current, selectedBone, { x: size.width / 2, y: size.height / 2 })); }}>المحور: المركز</button><button type="button" onClick={() => { const size = bonePartSizes[selectedBone]; if (size) mutate((current) => Rig.setPivotKeepImage(current, selectedBone, { x: size.width / 2, y: size.height })); }}>المحور: القاعدة</button><button type="button" onClick={() => { const size = bonePartSizes[selectedBone]; if (size) mutate((current) => Rig.setPivotKeepImage(current, selectedBone, { x: size.width / 2, y: 0 })); }}>المحور: الأعلى</button></div>}
          <div className="rig-row"><button type="button" disabled={!bonePartSizes[selectedBone]} onClick={() => { const size = bonePartSizes[selectedBone]; mutate((current) => Rig.setHitbox(current, { id: selectedBone, boneId: selectedBone, x: size.width / 2 - selectedBoneData.pivot.x, y: size.height / 2 - selectedBoneData.pivot.y, width: size.width, height: size.height, kind: "hurt" })); }}>إنشاء Hitbox للجزء</button><label className="rig-check"><input type="checkbox" checked={showHitboxes} onChange={(event) => setShowHitboxes(event.target.checked)} /> إظهار</label></div>
        </div>}
        {draft.attachments.length > 0 && <div className="rig-box"><h4>نقاط الربط</h4>{draft.attachments.map((item) => <div key={item.id} className="rig-row"><span>{item.id} ← {item.boneId}</span><button type="button" onClick={() => commit(Rig.removeAttachment(draft, item.id))}>حذف</button></div>)}</div>}
      </aside>

      <section className="rig-stage">
        <div className="rig-tools" role="group" aria-label="الأدوات">{TOOLS.map(([id, label]) => <button type="button" key={id} className={tool === id ? "on" : ""} onClick={() => setTool(id)}>{label}</button>)}<label className="rig-zoom">تكبير<input type="range" min=".3" max="3" step=".1" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label></div>
        <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="rig-canvas" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} aria-label="لوحة تحريك الشخصية" />
        {lastEvent && <div className="rig-event-flash" aria-live="polite">⚡ {lastEvent}</div>}
        <p className="rig-hint">{mode === "setup" ? "وضع الهيكل: تعدّل الوضعية الأساسية والمحور." : "وضع التحريك: أي تعديل يضيف مفتاحاً عند الوقت الحالي تلقائياً."} · مسافة = تشغيل/إيقاف · Ctrl+Z تراجع.</p>

        <div className="rig-timeline">
          <div className="rig-row rig-clips">{draft.clips.map((item) => <button type="button" key={item.id} className={item.id === clip?.id ? "on" : ""} onClick={() => { setClipId(item.id); setTime(0); setSelectedKey(null); setPlaying(false); }}>{item.name || item.id}</button>)}
            <button type="button" onClick={() => mutate((current) => { const r = Rig.addClip(current, { name: "clip" }); setClipId(r.clipId); return r.draft; })}>＋ حركة</button>
            <button type="button" onClick={() => mutate((current) => { const r = Rig.duplicateClip(current, clip.id); setClipId(r.clipId); return r.draft; })}>نسخ</button>
            <button type="button" disabled={draft.clips.length < 2} onClick={() => { if (window.confirm("حذف هذه الحركة؟")) { const rest = draft.clips.find((item) => item.id !== clip.id); mutate((current) => Rig.removeClip(current, clip.id)); setClipId(rest.id); setTime(0); } }}>حذف</button>
            <button type="button" onClick={addStarterClips}>إضافة الحركات القياسية</button></div>
          {clip && <div className="rig-row">
            <label>الاسم/المعرّف<input value={clip.name || ""} onChange={(event) => mutate((current) => Rig.updateClip(current, clip.id, { name: event.target.value }))} /></label>
            <label>المدة (ms)<input type="number" min="100" max="60000" step="50" value={clip.durationMs} onChange={(event) => mutate((current) => Rig.updateClip(current, clip.id, { durationMs: Number(event.target.value) }))} /></label>
            <label>FPS<input type="number" min="1" max="60" value={clip.fps} onChange={(event) => mutate((current) => Rig.updateClip(current, clip.id, { fps: Number(event.target.value) }))} /></label>
            <label className="rig-check"><input type="checkbox" checked={clip.loop} onChange={(event) => mutate((current) => Rig.updateClip(current, clip.id, { loop: event.target.checked }))} /> تكرار</label>
          </div>}
          {clip && <div className="rig-row rig-transport">
            <button type="button" onClick={() => setPlaying((value) => !value)} disabled={mode === "setup"}>{playing ? "⏸ إيقاف" : "▶ تشغيل"}</button>
            <button type="button" onClick={() => { setPlaying(false); setTime((value) => Math.max(0, snapSkeletalKeyframeTime(clip, value - frameMs))); }}>◀</button>
            <button type="button" onClick={() => { setPlaying(false); setTime((value) => Math.min(clip.durationMs, snapSkeletalKeyframeTime(clip, value + frameMs))); }}>▶</button>
            <input className="rig-scrub" type="range" min="0" max={clip.durationMs} step="1" value={Math.round(time)} onChange={(event) => { setPlaying(false); setTime(Number(event.target.value)); }} aria-label="الزمن" />
            <output>{Math.round(time)} / {clip.durationMs} ms</output>
          </div>}
          {clip && <div className="rig-lane" aria-label="مفاتيح العظمة المحددة"><span className="rig-lane-label">مفاتيح «{selectedBoneData?.name || selectedBone}»</span>
            {(track?.keyframes || []).map((key) => <button type="button" key={key.timeMs} className={"rig-key" + (key.timeMs === selectedKey ? " on" : "")} style={{ insetInlineStart: (key.timeMs / clip.durationMs * 100) + "%" }} title={key.timeMs + "ms · " + (EASE_LABELS[key.ease || "linear"])} onClick={() => { setSelectedKey(key.timeMs); setTime(key.timeMs); setPlaying(false); }}>◆</button>)}
            <i className="rig-playhead" style={{ insetInlineStart: (Math.min(1, time / clip.durationMs) * 100) + "%" }} /></div>}
          {clip && <div className="rig-lane" aria-label="الأحداث"><span className="rig-lane-label">أحداث الحركة</span>
            {(clip.events || []).map((event) => <button type="button" key={event.id} className="rig-event" style={{ insetInlineStart: (event.timeMs / clip.durationMs * 100) + "%" }} title={event.type + " @ " + event.timeMs + "ms"} onClick={() => { setTime(event.timeMs); setPlaying(false); }}>⚡{EVENT_LABELS[event.type] || event.type}</button>)}</div>}
          {clip && <div className="rig-row">
            <button type="button" disabled={!selectedBoneData} onClick={addKeyHere}>＋ مفتاح عند الوقت الحالي</button>
            <button type="button" disabled={!selectedKeyData} onClick={() => { mutate((current) => Rig.deleteKeyframe(current, clip.id, selectedBone, selectedKey)); setSelectedKey(null); }}>حذف المفتاح</button>
            <button type="button" disabled={!selectedKeyData} onClick={() => { const target = snapSkeletalKeyframeTime(clip, time); mutate((current) => Rig.moveKeyframe(current, clip.id, selectedBone, selectedKey, target)); setSelectedKey(target); }}>نقل المفتاح إلى الوقت الحالي</button>
            <label>Easing للمفتاح<select disabled={!selectedKeyData} value={selectedKeyData?.ease || "linear"} onChange={(event) => mutate((current) => Rig.setKeyframeEase(current, clip.id, selectedBone, selectedKey, event.target.value))}>{SKELETAL_EASES.map((ease) => <option key={ease} value={ease}>{EASE_LABELS[ease]}</option>)}</select></label>
          </div>}
          {clip && <div className="rig-row">
            <label>حدث<select value={eventType} onChange={(event) => setEventType(event.target.value)}>{SKELETAL_EVENT_TYPES.map((type) => <option key={type} value={type}>{EVENT_LABELS[type]}</option>)}</select></label>
            <button type="button" onClick={() => mutate((current) => Rig.addEvent(current, clip.id, { type: eventType, timeMs: time }).draft)}>＋ حدث عند الوقت الحالي</button>
            {(clip.events || []).map((event) => <span key={event.id} className="rig-chip">{EVENT_LABELS[event.type] || event.type} @{event.timeMs}<button type="button" aria-label="حذف الحدث" onClick={() => mutate((current) => Rig.removeEvent(current, clip.id, event.id))}>×</button></span>)}
          </div>}
          {clip && <div className="rig-row rig-presets">
            <label>حركة جاهزة<select value={presetId} onChange={(event) => setPresetId(event.target.value)}>{Rig.RIG_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select></label>
            <label>القوة {amplitude.toFixed(1)}<input type="range" min=".3" max="2.5" step=".1" value={amplitude} onChange={(event) => setAmplitude(Number(event.target.value))} /></label>
            <button type="button" disabled={!selectedBoneData || selectedBoneData.parentId === null} onClick={() => { mutate((current) => Rig.applyPreset(current, clip.id, presetId, [selectedBone], { amplitude })); setTime(0); setMode("animate"); }}>تطبيق على العظمة المحددة</button>
            <button type="button" onClick={() => { const ids = draft.bones.filter((bone) => bone.parentId === rootId).map((bone) => bone.id); mutate((current) => Rig.applyPreset(current, clip.id, presetId, ids, { amplitude })); setTime(0); setMode("animate"); }}>تطبيق على الأجزاء الرئيسية</button>
            <small>{Rig.RIG_PRESETS.find((preset) => preset.id === presetId)?.hint}</small>
          </div>}
        </div>
      </section>
    </div>}

    {cutting && activeOwnerInfo && <PartCutter image={activeOwnerInfo.image} frameWidth={activeOwnerInfo.frameWidth} frameHeight={activeOwnerInfo.frameHeight} defaultName="" onCancel={() => setCutting(false)} onDone={addCutPart} />}
  </main>;
}