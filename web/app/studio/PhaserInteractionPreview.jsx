"use client";
import { useEffect, useRef } from "react";

const WIDTH = 760;
const HEIGHT = 300;
const TARGET = { plantAttacks: { x: 512, y: 160, width: 116, height: 116 }, monsterAttacks: { x: 132, y: 160, width: 116, height: 116 } };

export default function PhaserInteractionPreview({ attacker, defender, projectile, direction, playing, resetToken, projectileImpactAnchor, onProjectileImpactAnchorChange, showImpactAnchor = false }) {
  const hostRef = useRef(null);
  const gameRef = useRef(null);
  const latestRef = useRef(null);
  latestRef.current = { attacker, defender, projectile, direction, playing, projectileImpactAnchor };

  useEffect(() => {
    let cancelled = false;
    let game = null;
    Promise.all([import("phaser"), import("../../game/studio/StudioInteractionScene.js")]).then(([phaserModule, sceneModule]) => {
      if (cancelled || !hostRef.current) return;
      const Phaser = phaserModule.default || phaserModule;
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: hostRef.current,
        width: WIDTH,
        height: HEIGHT,
        transparent: false,
        backgroundColor: "#17251a",
        render: { antialias: true, pixelArt: false, roundPixels: false },
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        audio: { noAudio: true },
        scene: []
      });
      gameRef.current = game;
      game.events.once("ready", () => {
        if (cancelled || !game) return;
        game.scene.add("StudioInteractionScene", sceneModule.default, true);
        const scene = game.scene.getScene("StudioInteractionScene");
        scene.events.once("preview-ready", () => scene.setPreviewData(latestRef.current));
      });
    }).catch((error) => {
      if (!cancelled && hostRef.current) {
        const message = document.createElement("p");
        message.className = "studio-phaser-preview-error";
        message.textContent = "تعذّر تشغيل معاينة Phaser: " + (error?.message || "خطأ غير معروف");
        hostRef.current.replaceChildren(message);
      }
    });
    return () => {
      cancelled = true;
      if (game) game.destroy(true);
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const game = gameRef.current;
    if (!game) return;
    const scene = game.scene.getScene("StudioInteractionScene");
    if (scene?.sys?.isActive?.()) scene.setPreviewData(latestRef.current);
  }, [attacker, defender, projectile, direction, playing, resetToken]);

  useEffect(() => {
    const game = gameRef.current;
    if (!game) return;
    const scene = game.scene.getScene("StudioInteractionScene");
    if (scene?.sys?.isActive?.()) scene.setProjectileImpactAnchor(projectileImpactAnchor);
  }, [projectileImpactAnchor]);

  const targetBounds = direction === "monster-attacks" ? TARGET.monsterAttacks : TARGET.plantAttacks;

  function updateAnchor(event) {
    if (!onProjectileImpactAnchorChange) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    onProjectileImpactAnchorChange({
      x: Math.max(0, Math.min(1, (x - targetBounds.x) / targetBounds.width)),
      y: Math.max(0, Math.min(1, (y - targetBounds.y) / targetBounds.height))
    });
  }

  const marker = {
    left: (((targetBounds.x + targetBounds.width * (projectileImpactAnchor?.x ?? 0.5)) / WIDTH) * 100) + "%",
    top: (((targetBounds.y + targetBounds.height * (projectileImpactAnchor?.y ?? 0.16)) / HEIGHT) * 100) + "%"
  };

  return <div className="studio-phaser-preview-shell">
    <div ref={hostRef} className="studio-phaser-preview" aria-label="معاينة تفاعل Phaser" />
    {defender && showImpactAnchor && <div className="studio-phaser-anchor-overlay" onPointerDown={(event) => { event.currentTarget.setPointerCapture?.(event.pointerId); updateAnchor(event); }} onPointerMove={(event) => { if (event.buttons === 1) updateAnchor(event); }} role="presentation">
      <span className="studio-phaser-impact-marker" style={marker}>◉</span>
    </div>}
  </div>;
}
