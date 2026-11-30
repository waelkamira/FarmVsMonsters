"use client";

import { useEffect, useRef, useState } from "react";

export default function FxStudioFrame({ assetId = "" }) {
  const frameRef = useRef(null);
  const loadAssetRef = useRef(null);
  const [message, setMessage] = useState("جارٍ تجهيز محرر FX Studio…");
  const [saveState, setSaveState] = useState("idle");

  useEffect(() => {
    let active = true;
    let saveTimer = null;
    let latest = null;
    let assetLoadStarted = false;
    const frame = frameRef.current;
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
          const response = await fetch("/api/studio/assets", {
            method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
            body: JSON.stringify({ id: assetId, operation: "set-facing-direction", flipX: data.flipX })
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || "تعذر حفظ اتجاه الشخصية.");
          if (active) { setSaveState("saved"); setMessage(data.flipX ? "تم حفظ اتجاه الشخصية نحو اليسار." : "تم حفظ اتجاه الشخصية نحو اليمين."); }
        } catch (error) {
          if (active) { setSaveState("error"); setMessage(error.message || "تعذر حفظ اتجاه الشخصية."); }
        }
        return;
      }
      if (data.type === "FVM_FX_PROFILE_ERROR") {
        setMessage(data.message || "تعذر تحميل الأصل.");
        return;
      }
      if (data.type !== "FVM_FX_PROFILE_CHANGE" || !assetId || data.id !== assetId || !data.profile) return;
      latest = data.profile;
      setSaveState("pending");
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        try {
          const response = await fetch("/api/studio/assets", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ id: assetId, operation: "set-fx-profile", profile: latest })
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || "تعذر حفظ إعدادات FX.");
          if (active) setSaveState("saved");
        } catch (error) {
          if (active) {
            setSaveState("error");
            setMessage(error.message || "تعذر حفظ إعدادات FX.");
          }
        }
      }, 700);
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
        if (!asset.path || !["plant", "monster"].includes(asset.type)) throw new Error("اختر أصلاً مصوراً من نوع نبات أو وحش.");
        const imageResponse = await fetch(asset.previewUrl || asset.path, { credentials: "same-origin" });
        if (!imageResponse.ok) throw new Error("تعذر تحميل صورة الأصل.");
        const blob = await imageResponse.blob();
        const bitmap = await createImageBitmap(blob);
        const columns = asset.spriteSheet ? Math.max(1, Number(asset.columns) || 1) : 1;
        const rows = asset.spriteSheet ? Math.max(1, Number(asset.rows) || 1) : 1;
        const width = Math.floor(bitmap.width / columns);
        const height = Math.floor(bitmap.height / rows);
        if (!width || !height) throw new Error("أبعاد شبكة الإطارات غير صالحة.");
        const totalFrames = asset.spriteSheet
          ? Math.min(columns * rows, Math.max(1, Number(asset.frameCount) || columns * rows))
          : 1;
        const frames = {};
        const frameOptions = [];
        for (let index = 0; index < totalFrames; index += 1) {
          const frameId = asset.id + "__frame_" + index;
          const x = (index % columns) * width;
          const y = Math.floor(index / columns) * height;
          frames[frameId] = {
            frame: { x, y, w: width, h: height },
            rotated: false, trimmed: false,
            spriteSourceSize: { x: 0, y: 0, w: width, h: height },
            sourceSize: { w: width, h: height }
          };
          frameOptions.push({ id: frameId, index, label: "الإطار " + (index + 1) + " / " + totalFrames });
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
            move: "foot", attack: "shoot", flags: [], facing: "right",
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
      active = false;
      clearTimeout(saveTimer);
      window.removeEventListener("message", onMessage);
    };
  }, [assetId]);

  return <section className="fx-studio-frame-shell" dir="rtl">
    <div className="fx-studio-frame-status">
      <p>{message}</p>
      {assetId && <span data-state={saveState}>{saveState === "saved" ? "تم الحفظ في المسودة" : saveState === "pending" ? "جارٍ الحفظ…" : saveState === "error" ? "تعذر الحفظ" : "مزامنة تلقائية"}</span>}
    </div>
    <iframe ref={frameRef} className="fx-studio-workspace-frame" src="/fx-kit/fx_studio.html" title="FX Studio الأصلي لتحرير الحركة والمؤثرات" loading="eager" onLoad={() => frameRef.current?.contentWindow?.postMessage({ type: "FVM_FX_STUDIO_PING" }, window.location.origin)} allow="clipboard-read; clipboard-write" />
  </section>;
}
