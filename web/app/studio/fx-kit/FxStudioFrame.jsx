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
        const atlasCanvas = document.createElement("canvas");
        atlasCanvas.width = bitmap.width;
        atlasCanvas.height = bitmap.height;
        atlasCanvas.getContext("2d").drawImage(bitmap, 0, 0);
        bitmap.close?.();
        const atlasDataUrl = atlasCanvas.toDataURL("image/png");
        const firstFrame = frameOptions[0].id;
        const units = {
          [asset.id]: {
            id: asset.id, name: asset.name || asset.id, frame: firstFrame,
            size: "Medium", role: asset.combat?.mode === "projectile" ? "ranged" : "melee",
            move: "foot", attack: "shoot", flags: [], facing: "right",
            width, height, pivot: { x: 0.5, y: 1 },
            muzzle: { x: Math.round(width * 0.75), y: Math.round(height * 0.4) },
            projectile: null, fx: []
          }
        };
        frameRef.current?.contentWindow?.postMessage({
          type: "FVM_FX_STUDIO_LOAD", assetId: asset.id,
          atlasDataUrl, atlasJson: { frames, meta: { image: "asset.png", size: { w: atlasCanvas.width, h: atlasCanvas.height }, scale: "1" } },
          frameOptions, units, profile: asset.fxProfile?.profile || null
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
