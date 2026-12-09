"use client";

import { useEffect, useRef, useState } from "react";
import { createSaveQueue, createSerialExecutor } from "./saveQueue.mjs";

async function patchAsset(body, options = {}) {
  const response = await fetch("/api/studio/assets", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    keepalive: Boolean(options.keepalive),
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "تعذر الحفظ.");
    error.status = response.status;
    throw error;
  }
  return result;
}

export default function FxStudioFrame({ assetId = "" }) {
  const frameRef = useRef(null);
  const loadAssetRef = useRef(null);
  const [message, setMessage] = useState("جارٍ تجهيز محرر FX Studio…");
  const [saveState, setSaveState] = useState("idle");
  const [revisionConflict, setRevisionConflict] = useState(false);
  const flushSaveRef = useRef(null);

  useEffect(() => {
    let active = true;
    let assetLoadStarted = false;
    const frame = frameRef.current;
    let currentRevision = 0;
    // Every registry write (profile autosave AND facing direction) goes through ONE serial executor, so two
    // quick edits can never overlap and trigger a 409 from the commit-based storage.
    const enqueue = createSerialExecutor();
    const queue = createSaveQueue({
      delayMs: 700,
      send: (profile, options) => enqueue(async () => {
        const result = await patchAsset({ id: assetId, operation: "set-fx-profile", profile, expectedRevision: currentRevision }, options);
        currentRevision = result.asset?.revision || currentRevision;
        return result;
      }),
      onStatus: (status, error) => {
        if (!active) return;
        if (status === "pending" || status === "saving") setSaveState("pending");
        else if (status === "saved") { setSaveState("saved"); setRevisionConflict(false); }
        else if (status === "error") { setSaveState("error"); setRevisionConflict(error?.status === 409); setMessage((error && error.message) || "تعذر حفظ إعدادات FX."); }
      }
    });
    flushSaveRef.current = async () => { if (!queue.hasUnsaved) { setSaveState("saved"); return; } await queue.flush(); };
    const onPageHide = () => queue.flushKeepalive();
    window.addEventListener("pagehide", onPageHide);

    const onMessage = async (event) => {
      if (event.origin !== window.location.origin || event.source !== frame?.contentWindow) return;
      const data = event.data || {};
      if (data.type === "FVM_FX_STUDIO_READY") {
        if (assetId) loadAssetRef.current?.();
        else setMessage("وضع العرض التجريبي: اختر أصلاً من مكتبة Studio لربط المحرر به وحفظ إعداداته.");
        return;
      }
      if (data.type === "FVM_FX_FACING_CHANGE" && assetId && data.id === assetId && typeof data.flipX === "boolean") {
        try {
          const result = await enqueue(() => patchAsset({ id: assetId, operation: "set-facing-direction", flipX: data.flipX, expectedRevision: currentRevision }));
          currentRevision = result.asset?.revision || currentRevision;
          if (active) { setSaveState("saved"); setRevisionConflict(false); setMessage(data.flipX ? "تم حفظ اتجاه الشخصية نحو اليسار." : "تم حفظ اتجاه الشخصية نحو اليمين."); }
        } catch (error) {
          if (active) { setSaveState("error"); setRevisionConflict(error.status === 409); setMessage(error.message || "تعذر حفظ اتجاه الشخصية."); }
        }
        return;
      }
      if (data.type === "FVM_FX_PROFILE_ERROR") {
        setMessage(data.message || "تعذر تحميل الأصل.");
        return;
      }
      if (data.type !== "FVM_FX_PROFILE_CHANGE" || !assetId || data.id !== assetId || !data.profile) return;
      queue.schedule(data.profile);
    };
    window.addEventListener("message", onMessage);

    async function loadAsset() {
      if (assetLoadStarted) return;
      assetLoadStarted = true;
      if (!assetId) {
        setMessage("وضع العرض التجريبي: اختر أصلاً من مكتبة Studio لربط المحرر به وحفظ إعداداته.");
        return;
      }
      try {
        const response = await fetch("/api/studio/assets", { cache: "no-store", credentials: "same-origin" });
        const registry = await response.json();
        if (!response.ok) throw new Error(registry.error || "تعذر قراءة مكتبة Studio.");
        const asset = (registry.assets || []).find((item) => item.id === assetId);
        if (!asset) throw new Error("الأصل المحدد غير موجود في مكتبة Studio.");
        currentRevision = asset.revision || 1;
        if (!asset.path || !["plant", "monster"].includes(asset.type)) throw new Error("اختر أصلاً مصوراً من نوع نبات أو وحش.");
        const imageResponse = await fetch(asset.previewUrl || asset.path, { credentials: "same-origin" });
        if (!imageResponse.ok) throw new Error("تعذر تحميل صورة الأصل.");
        const blob = await imageResponse.blob();
        const bitmap = await createImageBitmap(blob);
        const atlasFrames = Array.isArray(asset.atlasFrames) && asset.atlasFrames.length ? asset.atlasFrames : null;
        const columns = asset.spriteSheet ? Math.max(1, Number(asset.columns) || 1) : 1;
        const rows = asset.spriteSheet ? Math.max(1, Number(asset.rows) || 1) : 1;
        const width = atlasFrames
          ? Number(atlasFrames[0].logicalWidth || atlasFrames[0].sourceSize?.w) || atlasFrames[0].width
          : Math.floor(bitmap.width / columns);
        const height = atlasFrames
          ? Number(atlasFrames[0].logicalHeight || atlasFrames[0].sourceSize?.h) || atlasFrames[0].height
          : Math.floor(bitmap.height / rows);
        if (!width || !height) throw new Error("أبعاد شبكة الإطارات غير صالحة.");
        const totalFrames = atlasFrames ? atlasFrames.length : asset.spriteSheet
          ? Math.min(columns * rows, Math.max(1, Number(asset.frameCount) || columns * rows))
          : 1;
        const frames = {};
        const frameOptions = [];
        for (let index = 0; index < totalFrames; index += 1) {
          const atlasFrame = atlasFrames?.[index];
          const frameId = atlasFrame ? atlasFrame.name : asset.id + "__frame_" + index;
          const frameWidth = atlasFrame ? atlasFrame.width : width;
          const frameHeight = atlasFrame ? atlasFrame.height : height;
          const x = atlasFrame ? atlasFrame.x : (index % columns) * width;
          const y = atlasFrame ? atlasFrame.y : Math.floor(index / columns) * height;
          frames[frameId] = {
            frame: { x, y, w: frameWidth, h: frameHeight },
            rotated: atlasFrame?.rotated === true, trimmed: atlasFrame?.trimmed === true,
            ...(atlasFrame?.spriteSourceSize ? { spriteSourceSize: atlasFrame.spriteSourceSize } : { spriteSourceSize: { x: 0, y: 0, w: frameWidth, h: frameHeight } }),
            ...(atlasFrame?.sourceSize ? { sourceSize: atlasFrame.sourceSize } : { sourceSize: { w: frameWidth, h: frameHeight } }),
            ...(atlasFrame?.pivot ? { pivot: atlasFrame.pivot } : {})
          };
          frameOptions.push({ id: frameId, index, label: atlasFrame ? atlasFrame.name + " · " + (index + 1) : "الإطار " + (index + 1) + " / " + totalFrames });
        }
        const attachment = asset.fxProfile?.profile?.projectileAttachment || null;
        let projectileBitmap = null;
        let projectileAsset = null;
        let projectileWidth = 0;
        let projectileHeight = 0;
        if (attachment?.assetId) {
          projectileAsset = (registry.assets || []).find((item) => item.id === attachment.assetId &&
            item.type === (asset.type === "monster" ? "monsterProjectile" : "plantProjectile") && item.status !== "archived");
          if (projectileAsset?.path) {
            const projectileResponse = await fetch(projectileAsset.previewUrl || projectileAsset.path, { credentials: "same-origin" });
            if (projectileResponse.ok) {
              projectileBitmap = await createImageBitmap(await projectileResponse.blob());
              projectileWidth = projectileBitmap.width;
              projectileHeight = projectileBitmap.height;
            }
          }
        }
        const atlasCanvas = document.createElement("canvas");
        atlasCanvas.width = bitmap.width + (projectileBitmap?.width || 0);
        atlasCanvas.height = Math.max(bitmap.height, projectileBitmap?.height || 0);
        const atlasContext = atlasCanvas.getContext("2d");
        atlasContext.drawImage(bitmap, 0, 0);
        bitmap.close?.();
        let projectileFrame = null;
        if (projectileBitmap) {
          projectileFrame = asset.id + "__projectile";
          const px = atlasCanvas.width - projectileBitmap.width;
          atlasContext.drawImage(projectileBitmap, px, 0);
          frames[projectileFrame] = {
            frame: { x: px, y: 0, w: projectileBitmap.width, h: projectileBitmap.height },
            rotated: false, trimmed: false,
            spriteSourceSize: { x: 0, y: 0, w: projectileBitmap.width, h: projectileBitmap.height },
            sourceSize: { w: projectileBitmap.width, h: projectileBitmap.height }
          };
          projectileBitmap.close?.();
        }
        const atlasDataUrl = atlasCanvas.toDataURL("image/png");
        const firstFrame = frameOptions[0].id;
        const anchor = attachment?.anchor || { x: 0.75, y: 0.4 };
        const units = {
          [asset.id]: {
            id: asset.id, name: asset.name || asset.id, frame: firstFrame, facing: asset.flipX ? "left" : "right",
            size: "Medium", role: asset.combat?.mode === "projectile" ? "ranged" : "melee",
            move: "foot", attack: "shoot", flags: [],
            width, height, pivot: { x: 0.5, y: 1 },
            muzzle: { x: Math.round(width * anchor.x), y: Math.round(height * anchor.y) },
            projectile: projectileFrame ? { frame: projectileFrame, w: projectileWidth, h: projectileHeight, cx: width + projectileWidth / 2, cy: projectileHeight / 2, scale: attachment?.scale || 1 } : null,
            fx: []
          }
        };
        const profile = asset.fxProfile?.profile ? structuredClone(asset.fxProfile.profile) : null;
        if (profile && projectileFrame) {
          profile.projectile = { ...(profile.projectile || {}), source: "sheet", frame: projectileFrame };
          profile.muzzle = { x: Math.round(width * anchor.x), y: Math.round(height * anchor.y) };
        }
        frameRef.current?.contentWindow?.postMessage({
          type: "FVM_FX_STUDIO_LOAD", assetId: asset.id,
          atlasDataUrl, atlasJson: { frames, meta: { image: "asset.png", size: { w: atlasCanvas.width, h: atlasCanvas.height }, scale: "1" } },
          frameOptions, units, profile, flipX: Boolean(asset.flipX)
        }, window.location.origin);
        if (active) setMessage("تم ربط " + (asset.name || asset.id) + " بالمحرر. تُحفظ التعديلات تلقائياً في مسودة الأصل.");
      } catch (error) {
        if (active) setMessage(error.message || "تعذر تجهيز الأصل داخل المحرر.");
      }
    }
    loadAssetRef.current = loadAsset;
    frame?.contentWindow?.postMessage({ type: "FVM_FX_STUDIO_PING" }, window.location.origin);

    return () => {
      loadAssetRef.current = null;
      flushSaveRef.current = null;
      active = false;
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", onPageHide);
      // Do NOT drop the pending edit: send it now. The queue keeps running (and retrying) after unmount.
      queue.flush();
    };
  }, [assetId]);

  return <section className="fx-studio-frame-shell" dir="rtl">
    <div className="fx-studio-frame-status">
      <p>{message}</p>
      {revisionConflict && <button type="button" onClick={() => { if (window.confirm("إعادة تحميل الأصل من المكتبة؟ ستُفقد التعديلات المحلية غير المحفوظة.")) window.location.reload(); }}>إعادة تحميل أحدث إصدار</button>}
      {assetId && <div className="fx-frame-save-controls"><span data-state={saveState}>{saveState === "saved" ? "✓ تم الحفظ في المسودة" : saveState === "pending" ? "جارٍ حفظ التعديلات…" : saveState === "error" ? "تعذر الحفظ — راجع الرسالة" : "الحفظ التلقائي مفعّل"}</span><button type="button" className="fx-frame-save-button" onClick={async () => { const flush = flushSaveRef.current; if (!flush) return; await flush(); }}>حفظ الآن</button></div>}
    </div>
    <iframe ref={frameRef} className="fx-studio-workspace-frame" src="/fx-kit/fx_studio.html" title="FX Studio الأصلي لتحرير الحركة والمؤثرات" loading="eager" onLoad={() => frameRef.current?.contentWindow?.postMessage({ type: "FVM_FX_STUDIO_PING" }, window.location.origin)} allow="clipboard-read; clipboard-write" />
  </section>;
}
