"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "../app/LocaleProvider";
import { detectBrowserVFXQuality, getGameRenderResolution } from "./vfx/core/VFXConfig.mjs";
import { BATTLE_RETRY_EVENT } from "./battleRetry.mjs";

export default function PhaserGame({ studioHudEditorPreview = false } = {}) {
  const { t, locale } = useLocale();
  const hostRef = useRef(null);
  const mountRef = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [isPortraitPhone, setIsPortraitPhone] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);

  useEffect(() => {
    const updateFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  useEffect(() => {
    const updateOrientation = () => {
      setIsPortraitPhone(
        window.matchMedia("(max-width: 700px) and (orientation: portrait)").matches
      );
    };
    updateOrientation();
    setFullscreenAvailable(typeof hostRef.current?.requestFullscreen === "function");
    window.addEventListener("resize", updateOrientation);
    window.addEventListener("orientationchange", updateOrientation);
    return () => {
      window.removeEventListener("resize", updateOrientation);
      window.removeEventListener("orientationchange", updateOrientation);
    };
  }, []);

  useEffect(() => {
    let game = null;
    let cancelled = false;
    let sceneStartupTimer = null;
    let loaderProgress = null;
    const failedAssets = [];
    // Keep Phaser inside a dedicated React-owned mount point. Clear that point
    // before every attempt so a stale host can never sit beside the new canvas.
    const mount = mountRef.current;
    if (!mount) return undefined;
    mount.replaceChildren();
    const instanceHost = document.createElement("div");
    instanceHost.className = "phaser-instance";
    instanceHost.dataset.attempt = String(attempt);
    mount.appendChild(instanceHost);

    const destroyInstance = () => {
      if (game) {
        game.destroy(true);
        game = null;
      }
      instanceHost.remove();
    };

    const showError = (error) => {
      if (cancelled) return;
      const message = error instanceof Error ? error.message : String(error || "Unknown startup error");
      setErrorMessage(message.slice(0, 240));
      setStatus("error");
      const studioPreview = new URLSearchParams(window.location.search).get("studioHudPreview") === "1";
      if (studioPreview && window.parent !== window) {
        window.parent.postMessage({ type: "farm-studio-battle-scene-error", stage: Number(new URLSearchParams(window.location.search).get("stage")) || 1, phase: "startup", message: message.slice(0, 240) }, window.location.origin);
      }
      destroyInstance();
    };

    const handleBattleSceneError = (event) => {
      if (cancelled) return;
      if (sceneStartupTimer) window.clearTimeout(sceneStartupTimer);
      const phase = event.detail?.phase || "runtime";
      const message = event.detail?.message || "Unknown Phaser scene error";
      setErrorMessage("BattleScene " + phase + ": " + message);
      setStatus("error");
      if (new URLSearchParams(window.location.search).get("studioHudPreview") === "1" && window.parent !== window) {
        window.parent.postMessage({ type: "farm-studio-battle-scene-error", stage: Number(new URLSearchParams(window.location.search).get("stage")) || 1, phase, message: String(message).slice(0, 240) }, window.location.origin);
      }
    };
    const handleBattleSceneLoadProgress = (event) => { loaderProgress = Number(event.detail?.progress); };
    const handleBattleSceneLoadError = (event) => {
      const asset = event.detail || {};
      failedAssets.push(String(asset.key || "unknown") + (asset.src ? " (" + asset.src + ")" : ""));
      console.error("[FarmVsMonsters] Phaser asset failed to load", asset);
    };
    const handleBattleSceneStart = (event) => {
      if (cancelled) return;
      if (sceneStartupTimer) window.clearTimeout(sceneStartupTimer);
      sceneStartupTimer = window.setTimeout(() => {
        if (cancelled) return;
        const detail = window.__farmBattleSceneCreatePhase || event.detail?.phase || "create entered";
        const message = "BattleScene.create() is taking longer than 20 seconds; last checkpoint: " + detail;
        setErrorMessage(message);
        setStatus("error");
        if (new URLSearchParams(window.location.search).get("studioHudPreview") === "1" && window.parent !== window) {
          window.parent.postMessage({ type: "farm-studio-battle-scene-error", stage: Number(new URLSearchParams(window.location.search).get("stage")) || 1, phase: "create-timeout", message }, window.location.origin);
        }
      }, 20000);
    };
    const handleBattleRetry = (event) => {
      if (cancelled) return;
      event.preventDefault();
      if (sceneStartupTimer) {
        window.clearTimeout(sceneStartupTimer);
        sceneStartupTimer = null;
      }
      setErrorMessage("");
      setStatus("loading");
      setAttempt((value) => value + 1);
    };
    const handleBattleSceneReady = (event) => {
      if (cancelled) return;
      if (sceneStartupTimer) window.clearTimeout(sceneStartupTimer);
      console.info("[FarmVsMonsters] Battle scene ready", event.detail || {});
      setErrorMessage("");
      setStatus("ready");
    };
    const forwardRuntimeError = (phase, message) => {
      if (new URLSearchParams(window.location.search).get("studioHudPreview") !== "1" || window.parent === window) return;
      window.parent.postMessage({
        type: "farm-studio-battle-scene-error",
        stage: Number(new URLSearchParams(window.location.search).get("stage")) || 1,
        phase,
        message: String(message || "Unknown browser runtime error").slice(0, 240)
      }, window.location.origin);
    };
    const handleWindowError = (event) => {
      forwardRuntimeError("window-error", event.message || event.error?.message || "Uncaught browser error");
    };
    const handleUnhandledRejection = (event) => {
      forwardRuntimeError("unhandled-rejection", event.reason?.message || event.reason || "Unhandled promise rejection");
    };
    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    window.addEventListener("farm-battle-scene-error", handleBattleSceneError);
    window.addEventListener("farm-battle-scene-start", handleBattleSceneStart);
    window.addEventListener("farm-battle-scene-load-progress", handleBattleSceneLoadProgress);
    window.addEventListener("farm-battle-scene-load-error", handleBattleSceneLoadError);
    window.addEventListener("farm-battle-scene-ready", handleBattleSceneReady);
    window.addEventListener(BATTLE_RETRY_EVENT, handleBattleRetry);

    Promise.all([
      import("phaser"),
      import("./scenes/BattleScene"),
      import("./scenes/PauseScene")
    ]).then(([phaserModule, sceneModule, pauseModule]) => {
      if (cancelled || !mountRef.current?.isConnected || !instanceHost.isConnected ||
          instanceHost.parentElement !== mountRef.current) return;

      try {
        const { Game, AUTO, Scale } = phaserModule;
        game = new Game({
          type: AUTO,
          parent: instanceHost,
          width: 1120,
          height: 680,
          resolution: getGameRenderResolution(
            window.devicePixelRatio || 1,
            detectBrowserVFXQuality()
          ),
          backgroundColor: "#a8c978",
          scale: {
            mode: Scale.FIT,
            autoCenter: Scale.CENTER_BOTH
          },
          render: {
            antialias: true,
            pixelArt: false
          },
          scene: [sceneModule.default, pauseModule.default]
        });

        sceneStartupTimer = window.setTimeout(() => {
          if (cancelled) return;
          const progress = Number.isFinite(loaderProgress) ? " (asset loader " + Math.round(loaderProgress * 100) + "%)" : "";
          const failures = failedAssets.length ? "; failed assets: " + failedAssets.slice(0, 5).join(", ") : "";
          const message = "BattleScene did not begin create(); startup is still in preload or asset loading" + progress + failures + ".";
          setErrorMessage(message);
          setStatus("error");
          if (new URLSearchParams(window.location.search).get("studioHudPreview") === "1" && window.parent !== window) {
            window.parent.postMessage({ type: "farm-studio-battle-scene-error", stage: Number(new URLSearchParams(window.location.search).get("stage")) || 1, phase: "preload-timeout", message }, window.location.origin);
          }
        }, 30000);
      } catch (error) {
        showError(error);
      }
    }).catch(showError);

    return () => {
      cancelled = true;
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
      window.removeEventListener("farm-battle-scene-error", handleBattleSceneError);
      window.removeEventListener("farm-battle-scene-start", handleBattleSceneStart);
      window.removeEventListener("farm-battle-scene-load-progress", handleBattleSceneLoadProgress);
      window.removeEventListener("farm-battle-scene-load-error", handleBattleSceneLoadError);
      window.removeEventListener("farm-battle-scene-ready", handleBattleSceneReady);
      window.removeEventListener(BATTLE_RETRY_EVENT, handleBattleRetry);
      if (sceneStartupTimer) window.clearTimeout(sceneStartupTimer);
      destroyInstance();
    };
  }, [attempt]);

  return (
    <div className="phaser-host" ref={hostRef} aria-label={t("Farm Vs Monsters playable battle")}>
      <div className="phaser-mount" ref={mountRef} aria-hidden="true" />
      {isPortraitPhone && (
        <div className="game-orientation-prompt" role="status" aria-live="polite">
          <span className="game-orientation-icon" aria-hidden="true">↻</span>
          <strong>{locale === "ar" ? "أدر جهازك إلى الوضع الأفقي" : "Rotate your device to landscape"}</strong>
          <span>{locale === "ar" ? "اللعبة مصممة للعب الأفقي حتى تبقى ساحة المعركة والأزرار واضحة." : "The battlefield is designed for landscape play so the arena and controls remain clear."}</span>
        </div>
      )}
      {fullscreenAvailable && !studioHudEditorPreview && (
        <button
          type="button"
          className="game-fullscreen-button"
          onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen();
              else await hostRef.current?.requestFullscreen?.();
            } catch {
              // Fullscreen is optional; the responsive game remains playable without it.
            }
          }}
        >
          {locale === "ar" ? (isFullscreen ? "إنهاء ملء الشاشة" : "ملء الشاشة") : (isFullscreen ? "Exit full screen" : "Full screen")}
        </button>
      )}
      {status === "loading" && (
        <div className="game-status" role="status" aria-live="polite">
          <span className="game-status-mark" aria-hidden="true">✦</span>
          <strong>{t("Preparing the farm...")}</strong>
          <span>{t("Loading the battlefield and getting the tribe ready.")}</span>
        </div>
      )}
      {status === "error" && (
        <div className="game-status game-status-error" role="alert">
          <strong>{t("The battle could not be started")}</strong>
          <span>{errorMessage || t("The game engine failed to initialize.")}</span>
          <button type="button" className="game-retry-button" onClick={() => {
            setErrorMessage("");
            setStatus("loading");
            setAttempt((value) => value + 1);
          }}>
            {t("Try Again")}
          </button>
          <Link href="/" className="game-back-link">{t("Return to Main Menu")}</Link>
        </div>
      )}
    </div>
  );
}
