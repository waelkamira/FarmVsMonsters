"use client";

import { useEffect, useRef, useState } from "react";

const WIDTH = 560;
const HEIGHT = 300;
const TEXTURE = "fx-kit-preview-part";

export default function FxKitLivePreview({ rig, asset }) {
  const hostRef = useRef(null);
  const sceneRef = useRef(null);
  const [clipId, setClipId] = useState(rig.clips[0]?.id || "idle");
  const [playing, setPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(rig.clips[0]?.durationMs || 1);
  const [seekToken, setSeekToken] = useState(0);
  const [status, setStatus] = useState("جارٍ تجهيز المعاينة الحية…");

  useEffect(() => {
    setClipId(rig.clips[0]?.id || "idle");
    setElapsed(0);
    setPlaying(true);
    setSeekToken((value) => value + 1);
  }, [rig]);

  useEffect(() => {
    let cancelled = false;
    let game;
    (async () => {
      try {
        const [phaserModule, rigModule] = await Promise.all([
          import("phaser"),
          import("../../game/studio/phaserSkeletalRig.mjs")
        ]);
        if (cancelled || !hostRef.current) return;
        const Phaser = phaserModule.default || phaserModule;
        const source = asset.previewUrl || asset.path;
        if (!source || !source.startsWith("/")) throw new Error("الأصل لا يملك مسار صورة محلياً صالحاً.");
        class FxPreviewScene extends Phaser.Scene {
          constructor() {
            super({ key: "FxPreviewScene" });
            this.elapsed = 0;
            this.playing = true;
            this.clipId = rig.clips[0]?.id || "idle";
            this.lastPublish = 0;
          }
          preload() {
            const frameWidth = Number(rig.canvas.width);
            const frameHeight = Number(rig.canvas.height);
            if (Number(asset.frameCount || 1) > 1 || asset.spriteSheet) {
              this.load.spritesheet(TEXTURE, source, { frameWidth, frameHeight });
            } else this.load.image(TEXTURE, source);
          }
          create() {
            this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH - 12, HEIGHT - 12, 0x18251a).setStrokeStyle(1, 0x78975d, .55);
            this.add.ellipse(WIDTH / 2, HEIGHT * .82, 280, 24, 0x000000, .24);
            try {
              const partId = rig.bones.find((bone) => bone.part)?.part?.assetId || asset.id;
              this.rigView = rigModule.createPhaserSkeletalRig(this, rig, { [partId]: TEXTURE }, { x: WIDTH / 2, y: HEIGHT * .78 });
              this.rigView.setScale(Math.min(210 / rig.canvas.width, 190 / rig.canvas.height));
              this.rigView.play(this.clipId, 0);
              this.events.emit("fx-ready", rig.clips[0]?.durationMs || 1);
              setStatus("المعاينة الحية جاهزة");
            } catch (error) { setStatus(error.message || "تعذر بناء الهيكل الحي."); }
          }
          setPlayback(id, isPlaying, time) {
            if (!this.rigView) return;
            const clip = rig.clips.find((item) => item.id === id) || rig.clips[0];
            if (clip.id !== this.clipId) this.elapsed = 0;
            this.clipId = clip.id;
            this.playing = Boolean(isPlaying);
            this.elapsed = Math.max(0, Math.min(clip.durationMs, Number(time) || 0));
            this.rigView.play(this.clipId, this.elapsed);
            this.events.emit("fx-time", this.elapsed, clip.durationMs);
          }
          update(time, delta) {
            if (!this.rigView) return;
            const clip = rig.clips.find((item) => item.id === this.clipId) || rig.clips[0];
            if (this.playing) {
              this.elapsed += delta;
              if (clip.loop) this.elapsed %= clip.durationMs;
              else if (this.elapsed >= clip.durationMs) { this.elapsed = clip.durationMs; this.playing = false; this.events.emit("fx-ended"); }
              this.rigView.play(this.clipId, this.elapsed);
            }
            if (time - this.lastPublish > 100) {
              this.lastPublish = time;
              this.events.emit("fx-time", this.elapsed, clip.durationMs);
            }
          }
          shutdown() { this.rigView?.destroy(); this.rigView = null; }
        }
        game = new Phaser.Game({
          type: Phaser.AUTO, parent: hostRef.current, width: WIDTH, height: HEIGHT,
          backgroundColor: "#18251a", render: { antialias: true, pixelArt: false },
          scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
          audio: { noAudio: true }, scene: [FxPreviewScene]
        });
        game.events.once("ready", () => {
          if (cancelled || !game) return;
          const scene = game.scene.getScene("FxPreviewScene");
          sceneRef.current = scene;
          const initialClip = rig.clips.find((item) => item.id === clipId) || rig.clips[0];
          setDuration(initialClip.durationMs);
          scene.setPlayback(initialClip.id, playing, 0);
          scene.events.on("fx-time", (ms, total) => { if (!cancelled) { setElapsed(Math.round(ms)); setDuration(total); } });
          scene.events.on("fx-ended", () => { if (!cancelled) setPlaying(false); });
        });
      } catch (error) { if (!cancelled) setStatus(error.message || "تعذر تشغيل معاينة الحركة."); }
    })();
    return () => { cancelled = true; sceneRef.current = null; game?.destroy(true); };
  }, [rig, asset]);

  useEffect(() => {
    const scene = sceneRef.current;
    const clip = rig.clips.find((item) => item.id === clipId) || rig.clips[0];
    if (scene?.sys?.isActive?.()) scene.setPlayback(clipId, playing, elapsed);
    setDuration(clip.durationMs);
  }, [clipId, playing, seekToken, rig]);

  const selected = rig.clips.find((clip) => clip.id === clipId) || rig.clips[0];
  return <section className="fx-kit-live-preview" data-testid="fx-kit-live-preview">
    <div className="fx-kit-live-preview-head"><div><h3>تشغيل الحركة فعلياً</h3><p>{status}</p></div><span>{Math.round(elapsed)} / {duration} ms</span></div>
    <div ref={hostRef} className="fx-kit-live-preview-stage" aria-label="معاينة حية للهيكل والحركة" />
    <div className="fx-kit-live-preview-controls">
      <label>الحركة<select value={clipId} onChange={(event) => { setClipId(event.target.value); setElapsed(0); setPlaying(true); setSeekToken((value) => value + 1); }}>{rig.clips.map((clip) => <option key={clip.id} value={clip.id}>{clip.name || clip.id}</option>)}</select></label>
      <button type="button" onClick={() => setPlaying((value) => !value)}>{playing ? "إيقاف مؤقت" : "تشغيل"}</button>
      <button type="button" onClick={() => { setElapsed(0); setPlaying(true); setSeekToken((value) => value + 1); }}>إعادة</button>
    </div>
    <label className="fx-kit-live-preview-scrubber">تحديد إطار الحركة<input type="range" min="0" max={Math.max(1, duration)} value={Math.min(elapsed, duration)} onChange={(event) => { setElapsed(Number(event.target.value)); setPlaying(false); setSeekToken((value) => value + 1); }} /></label>
    <small>{selected?.loop ? "حركة متكررة" : "حركة لمرة واحدة"} · معاينة غير محفوظة ولا تنشر الأصل تلقائياً</small>
  </section>;
}
