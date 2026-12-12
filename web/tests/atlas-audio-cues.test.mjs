import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_ATLAS_AUDIO_FILES,
  buildAtlasAudioCueMetadata,
  createAtlasAudioCuePlayer,
  getAtlasAnimationFrameIndexAtMs,
  getAtlasAnimationFrameStartMs,
  getAtlasAudioStates,
  getAtlasAudioValidationErrors,
  resolveAtlasAudioPreviewCues
} from "../game/studio/atlasAudioCues.mjs";
import { createStudioCatalogRecord } from "../game/studio/catalogRecords.mjs";

const clip = {
  fps: 10,
  frames: [
    { frame: "a", durationMs: 100 },
    { frame: "b", durationMs: 150 },
    { frame: "c", durationMs: 250 }
  ]
};

test("monster audio event list comes from the shared event runtime while plants retain supported movement states", () => {
  assert.deepEqual(getAtlasAudioStates("plant"), ["walk", "attack", "hurt", "death"]);
  assert.ok(getAtlasAudioStates("monster").includes("projectile-impact"));
  assert.ok(getAtlasAudioStates("monster").includes("status-electric-shock"));
});

test("animation cue time follows per-frame durations rather than a fixed FPS approximation", () => {
  assert.equal(getAtlasAnimationFrameStartMs(clip, 0), 0);
  assert.equal(getAtlasAnimationFrameStartMs(clip, 1), 100);
  assert.equal(getAtlasAnimationFrameStartMs(clip, 2), 250);
  assert.equal(getAtlasAnimationFrameStartMs(clip, 3), 500);
  assert.equal(getAtlasAnimationFrameIndexAtMs(clip, 249), 1);
  assert.equal(getAtlasAnimationFrameIndexAtMs(clip, 250), 2);
});

test("cue metadata preserves selected frame, loop, volume, playback rate, and variation weights", () => {
  const entries = [{
    state: "attack", frameIndex: 2, file: { name: "impact.ogg" },
    loop: false, volume: 0.6, rate: 1.2, weight: 3, probability: 0.8,
    priority: 8, cooldownMs: 120, durationMs: 700
  }];
  const metadata = buildAtlasAudioCueMetadata(entries, "monster", { attack: clip });
  assert.deepEqual(metadata, [{
    state: "attack", frameIndex: 2, atMs: 250, loop: false,
    volume: 0.6, rate: 1.2, weight: 3, probability: 0.8,
    priority: 8, cooldownMs: 120, durationMs: 700, group: "atlas-attack-250"
  }]);
});

test("plant audio cues preserve the exact authored frame and allow frame-based timing", () => {
  const cue = { state: "attack", frameIndex: 2, atMs: 250, loop: true, file: { name: "plant-attack.ogg", type: "audio/ogg", size: 12 } };
  assert.equal(getAtlasAnimationFrameStartMs(clip, cue.frameIndex), 250);
  assert.equal(buildAtlasAudioCueMetadata([cue], "plant", { attack: clip })[0].atMs, 250);
  assert.deepEqual(getAtlasAudioValidationErrors("plant", [cue], { attack: clip }), []);
  const resolved = resolveAtlasAudioPreviewCues({
    asset: { type: "plant", atlasFrameConfig: { fps: 10 } },
    animationName: "attack",
    audioFiles: [{ ...cue, previewUrl: "/audio/plant-attack.ogg" }],
    animations: { attack: clip }
  });
  assert.equal(resolved[0].frameIndex, 2);
  assert.equal(resolved[0].loop, true);
});

test("audio validation rejects unsupported states, invalid files, and too many alternatives at one cue", () => {
  const entries = Array.from({ length: 7 }, (_, index) => ({
    state: "attack", frameIndex: 1, atMs: 100,
    file: { name: "hit-" + index + ".ogg", type: "audio/ogg", size: 12 }
  }));
  assert.ok(getAtlasAudioValidationErrors("monster", entries, { attack: clip }).some((error) => error.includes("6")));
  assert.ok(getAtlasAudioValidationErrors("plant", [{
    state: "projectile-impact", file: { name: "impact.ogg", type: "audio/ogg", size: 12 }
  }]).some((error) => error.includes("غير مدعوم")));
  assert.ok(getAtlasAudioValidationErrors("plant", [{
    state: "attack", file: { name: "bad.flac", type: "audio/flac", size: 12 }
  }]).some((error) => error.includes("صيغة")));
  assert.ok(getAtlasAudioValidationErrors("monster", [{
    state: "attack", frameIndex: 1, durationMs: 19,
    file: { name: "too-short.ogg", type: "audio/ogg", size: 12 }
  }], { attack: clip }).some((error) => error.includes("مدة تشغيل الصوت")));
  assert.ok(getAtlasAudioValidationErrors("monster", [{
    state: "attack", frameIndex: 1, durationMs: 10001,
    file: { name: "too-long.ogg", type: "audio/ogg", size: 12 }
  }], { attack: clip }).some((error) => error.includes("مدة تشغيل الصوت")));
  assert.equal(MAX_ATLAS_AUDIO_FILES, 16);
});

test("preview cue resolution maps catalog event timing back to the exact animation frame", () => {
  const cues = resolveAtlasAudioPreviewCues({
    asset: {
      type: "monster",
      atlasFrameConfig: { fps: 10 },
      atlasAudio: [{ state: "attack", assetId: "hit", key: "sound-hit", path: "/assets/audio/hit.ogg", frameIndex: 2, atMs: 250 }]
    },
    animationName: "attack",
    animations: { attack: clip }
  });
  assert.equal(cues.length, 1);
  assert.equal(cues[0].frameIndex, 2);
  assert.equal(cues[0].atMs, 250);
  assert.equal(cues[0].previewUrl, "/assets/audio/hit.ogg");
});

test("catalog records retain imported audio cue metadata for later preview and runtime adaptation", () => {
  const plant = {
    id: "cue-plant", type: "plant", name: "Cue Plant", path: "/assets/plants/cue-plant.webp",
    atlasAudioAssets: { attack: ["cue-audio-1"] },
    atlasAudioCues: [{ assetId: "cue-audio-1", state: "attack", frameIndex: 0, atMs: 0, loop: false, volume: 0.7 }]
  };
  const audio = {
    id: "cue-audio-1", type: "audio", ownerAssetId: "cue-plant", ownerAudioState: "attack",
    path: "/assets/audio/cue-plant.ogg", status: "draft"
  };
  const catalog = createStudioCatalogRecord(plant, [plant, audio]);
  assert.equal(catalog.atlasAudio[0].assetId, "cue-audio-1");
  assert.equal(catalog.atlasAudio[0].volume, 0.7);
  assert.equal(catalog.atlasAudio[0].state, "attack");
});

test("audio cue player fires once at its configured animation frame and resets after a loop", () => {
  const calls = [];
  const audio = {
    paused: true, ended: false, currentTime: 0, loop: false,
    volume: 1, playbackRate: 1,
    pause() { this.paused = true; },
    play() { this.paused = false; this.ended = false; calls.push("play"); return Promise.resolve(); }
  };
  const cue = { id: "attack-impact", frameIndex: 1, atMs: 100, loop: false, volume: 0.5, rate: 1, weight: 1, probability: 1 };
  const player = createAtlasAudioCuePlayer({ getAudioElement: () => audio, random: () => 0.1 });
  player.start("attack", 0, [cue], 1);
  player.onFrame("attack", 1, [cue], 1);
  player.onFrame("attack", 1, [cue], 1);
  assert.deepEqual(calls, ["play"]);
  assert.equal(audio.volume, 0.5);
  player.onFrame("attack", 0, [cue], 1);
  player.onFrame("attack", 1, [cue], 1);
  assert.deepEqual(calls, ["play", "play"]);
  player.pause({ reset: true });
  assert.equal(player.state.playing, false);
  assert.equal(player.state.activeCount, 0);
});
