"use client";

import { useEffect, useRef, useState } from "react";
import { createStudioAtlasPreviewScene } from "../../game/studio/atlasPreviewScene.mjs";

const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;

export default function AtlasPreviewStage({
  asset, image, frames, animations, animationName, playing, repeat, speed = 1,
  frameIndex = 0, seekToken = 0, flipX = false, zoom = 1,
  onFrame, onComplete, onError
}) {
  const hostRef = useRef(null);
  const sceneRef = useRef(null);
  const gameRef = useRef(null);
  const latestRef = useRef(null);
  const [ready, setReady] = useState(false);

  latestRef.current = {
    asset, image, frames, animations, animationName, playing, repeat, speed,
    frameIndex, seekToken, flipX, zoom, onFrame, onComplete, onError
  };

  useEffect(() => {
    if (!image || !Array.isArray(frames) || frames.length === 0 || !hostRef.current) return undefined;
    let disposed = false;
    let game = null;

    const reportError = (error) => {
      if (disposed) return;
      latestRef.current?.onError?.(error instanceof Error ? error : new Error(String(error)));
    };

    const applyPreview = () => {
      const scene = sceneRef.current;
      const current = latestRef.current;
      if (!scene || !current) return;
      try {
        scene.setPreview({
          animationName: current.animationName,
          playing: current.playing,
          repeat: current.repeat,
          speed: current.speed,
          frameIndex: current.frameIndex,
          seekToken: current.seekToken,
          flipX: current.flipX,
          zoom: current.zoom,
          animations: current.animations
        });
      } catch (error) {
        reportError(error);
      }
    };

    const start = async () => {
      try {
        const module = await import("phaser");
        if (disposed) return;
        const Phaser = module.default || module;
        const PreviewScene = createStudioAtlasPreviewScene(Phaser, {
          asset,
          image,
          atlasFrames: frames,
          initialAnimations: animations,
          onReady: (scene) => {
            if (disposed) return;
            sceneRef.current = scene;
            setReady(true);
            applyPreview();
          },
          onFrame: (name, index) => {
            if (!disposed) latestRef.current?.onFrame?.(name, index);
          },
          onComplete: (name) => {
            if (!disposed) latestRef.current?.onComplete?.(name);
          },
          onError: reportError
        });

        game = new Phaser.Game({
          type: Phaser.AUTO,
          parent: hostRef.current,
          width: GAME_WIDTH,
          height: GAME_HEIGHT,
          backgroundColor: "#263b2b",
          transparent: false,
          audio: { noAudio: true },
          render: { antialias: true, pixelArt: false, roundPixels: false },
          scale: {
            mode: Phaser.Scale.FIT,
            autoCenter: Phaser.Scale.CENTER_BOTH,
            width: GAME_WIDTH,
            height: GAME_HEIGHT
          },
          scene: [PreviewScene]
        });
        gameRef.current = game;
      } catch (error) {
        reportError(error);
      }
    };

    setReady(false);
    sceneRef.current = null;
    start();

    return () => {
      disposed = true;
      sceneRef.current = null;
      gameRef.current = null;
      setReady(false);
      if (game && typeof game.destroy === "function") game.destroy(true);
    };
  }, [asset?.id, asset?.atlasFormat, image, frames]);

  useEffect(() => {
    if (ready) {
      const current = latestRef.current;
      const scene = sceneRef.current;
      if (!scene || !current) return;
      try {
        scene.setPreview({
          animationName: current.animationName,
          playing: current.playing,
          repeat: current.repeat,
          speed: current.speed,
          frameIndex: current.frameIndex,
          seekToken: current.seekToken,
          flipX: current.flipX,
          zoom: current.zoom,
          animations: current.animations
        });
      } catch (error) {
        current.onError?.(error);
      }
    }
  }, [ready, animations, animationName, playing, repeat, speed, frameIndex, seekToken, flipX, zoom]);

  return <div ref={hostRef} className="fx-atlas-phaser-host"
    role="img" aria-label={"معاينة Phaser للحركة " + (animationName || "المحددة")}>
    {!ready && <span className="fx-atlas-phaser-loading">جارٍ تجهيز معاينة Phaser…</span>}
  </div>;
}
