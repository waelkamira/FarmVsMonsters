import { STUDIO_MAX_UPLOAD_BYTES } from "./assetTypes.mjs";
import { MONSTER_EVENT_IDS, MAX_SOUNDS_PER_STEP } from "./monsterEventRuntime.mjs";

export const PLANT_ATLAS_AUDIO_STATES = Object.freeze(["walk", "attack", "hurt", "death"]);
export const MAX_ATLAS_AUDIO_FILES = 16;

export function getAtlasAudioStates(type = "plant") {
  return type === "monster" ? MONSTER_EVENT_IDS : PLANT_ATLAS_AUDIO_STATES;
}

export function getAtlasAnimationFrameStartMs(animation, frameIndex, fallbackFps = 10) {
  const frames = Array.isArray(animation?.frames) ? animation.frames : [];
  const target = Math.max(0, Math.min(frames.length, Math.trunc(Number(frameIndex) || 0)));
  const fps = Number(animation?.fps ?? fallbackFps) || 10;
  let elapsed = 0;
  for (let index = 0; index < target; index += 1) {
    const reference = frames[index];
    const duration = Number(reference?.durationMs ?? animation?.frameDurationsMs?.[index] ??
      reference?.duration ?? animation?.frameDurationMs);
    elapsed += Number.isFinite(duration) && duration > 0 ? duration : 1000 / fps;
  }
  return Math.round(elapsed * 1000) / 1000;
}

export function getAtlasAnimationFrameIndexAtMs(animation, atMs, fallbackFps = 10) {
  const frames = Array.isArray(animation?.frames) ? animation.frames : [];
  if (!frames.length) return 0;
  const target = Math.max(0, Number(atMs) || 0);
  let selected = 0;
  for (let index = 1; index < frames.length; index += 1) {
    if (getAtlasAnimationFrameStartMs(animation, index, fallbackFps) > target) break;
    selected = index;
  }
  return selected;
}

export function getAtlasAudioCueAtMs(entry, animations, type = "plant", fallbackFps = 10) {
  if (type === "plant") return 0;
  const clip = animations?.[entry?.state];
  if (Number.isInteger(Number(entry?.frameIndex)) && clip?.frames?.length) {
    return getAtlasAnimationFrameStartMs(clip, Number(entry.frameIndex), fallbackFps);
  }
  return Math.max(0, Math.min(10000, Number(entry?.atMs) || 0));
}

export function buildAtlasAudioCueMetadata(audioFiles, type = "plant", animations = {}, fallbackFps = 10) {
  return (Array.isArray(audioFiles) ? audioFiles : []).map((entry) => {
    const state = String(entry?.state || "").trim().toLowerCase();
    const atMs = getAtlasAudioCueAtMs(entry, animations, type, fallbackFps);
    return {
      state,
      frameIndex: Number.isInteger(Number(entry?.frameIndex)) ? Math.max(0, Number(entry.frameIndex)) : null,
      atMs,
      loop: entry?.loop === true || (entry?.loop == null && state === "walk"),
      volume: Number.isFinite(Number(entry?.volume)) ? Math.max(0, Math.min(1, Number(entry.volume))) : 1,
      rate: Number.isFinite(Number(entry?.rate)) ? Math.max(0.5, Math.min(2, Number(entry.rate))) : 1,
      weight: Number.isFinite(Number(entry?.weight)) ? Math.max(0.01, Math.min(100, Number(entry.weight))) : 1,
      probability: Number.isFinite(Number(entry?.probability)) ? Math.max(0, Math.min(1, Number(entry.probability))) : 1,
      priority: Number.isFinite(Number(entry?.priority)) ? Math.max(0, Math.min(10, Math.round(Number(entry.priority)))) : (state === "death" ? 9 : 5),
      cooldownMs: Number.isFinite(Number(entry?.cooldownMs)) ? Math.max(0, Math.min(10000, Math.round(Number(entry.cooldownMs)))) : (state === "walk" ? 0 : 250),
      durationMs: entry?.durationMs == null ? null : Math.max(20, Math.min(10000, Number(entry.durationMs) || 500)),
      group: typeof entry?.group === "string" && /^[a-z0-9][a-z0-9._:-]{0,63}$/.test(entry.group)
        ? entry.group : "atlas-" + state + "-" + Math.round(atMs)
    };
  });
}

export function getAtlasAudioValidationErrors(type, audioFiles, animations = {}) {
  const files = Array.isArray(audioFiles) ? audioFiles : [];
  if (files.length > MAX_ATLAS_AUDIO_FILES) return ["الحد الأقصى 16 ملف صوتي لكل شخصية."];
  const allowed = new Set(getAtlasAudioStates(type));
  const errors = [];
  const cueCounts = new Map();
  for (const [index, entry] of files.entries()) {
    const state = String(entry?.state || "").trim().toLowerCase();
    const file = entry?.file;
    if (file) {
      const extension = String(file.name || "").split(".").pop().toLowerCase();
      const mimeByExtension = { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4" };
      const mimeAliases = { "audio/x-wav": "audio/wav", "audio/mp3": "audio/mpeg", "audio/x-m4a": "audio/mp4" };
      const expectedMime = mimeByExtension[extension];
      const actualMime = mimeAliases[file.type] || file.type;
      if (!expectedMime || (actualMime && actualMime !== "application/octet-stream" && actualMime !== expectedMime)) {
        errors.push(file.name + ": صيغة ملف الصوت غير مدعومة أو لا تطابق امتداده.");
      }
      if (!Number(file.size) || Number(file.size) > STUDIO_MAX_UPLOAD_BYTES) {
        errors.push(file.name + ": يجب أن يكون حجم الصوت بين 1 بايت و8 MB.");
      }
    }
    if (!allowed.has(state)) errors.push((file?.name || "الصوت " + (index + 1)) + ": الحدث غير مدعوم لهذا النوع من الشخصية: " + (state || "غير محدد"));
    const atMs = getAtlasAudioCueAtMs(entry, animations, type);
    if (!Number.isFinite(atMs) || atMs < 0 || atMs > 10000) errors.push((entry?.file?.name || "الصوت " + (index + 1)) + ": توقيت الصوت يجب أن يكون بين 0 و10000 ms.");
    if (entry?.durationMs != null && (!Number.isFinite(Number(entry.durationMs)) || Number(entry.durationMs) < 20 || Number(entry.durationMs) > 10000)) {
      errors.push((entry?.file?.name || "الصوت " + (index + 1)) + ": مدة تشغيل الصوت يجب أن تكون بين 20 و10000 ms، أو اتركها فارغة لتشغيل الملف كاملاً.");
    }
    if (type !== "monster" && (atMs !== 0 || Number(entry?.frameIndex) > 0)) {
      errors.push((entry?.file?.name || "الصوت " + (index + 1)) + ": توقيت أصوات النباتات مدعوم عند بداية الحركة فقط.");
    }
    const clip = animations?.[state];
    if (Number.isInteger(Number(entry?.frameIndex)) && Number(entry.frameIndex) > 0 &&
        (!clip?.frames?.length || Number(entry.frameIndex) >= clip.frames.length)) {
      errors.push((entry?.file?.name || "الصوت " + (index + 1)) + ": إطار توقيت الصوت خارج الحركة المحددة.");
    }
    const cueKey = state + ":" + atMs;
    const loop = entry?.loop == null ? state === "walk" : entry.loop === true;
    const prior = cueCounts.get(cueKey) || { count: 0, loop };
    prior.count += 1;
    if (prior.count > 1 && prior.loop !== loop) {
      errors.push(cueKey + ": يجب أن تتفق بدائل الصوت في خيار التكرار.");
    }
    cueCounts.set(cueKey, prior);
  }
  for (const [cueKey, value] of cueCounts) {
    if (value.count > MAX_SOUNDS_PER_STEP) errors.push(cueKey + ": الحد الأقصى " + MAX_SOUNDS_PER_STEP + " ملفات صوتية كبدائل لنفس التوقيت.");
  }
  return [...new Set(errors)];
}

function chooseWeightedCue(cues, random) {
  const eligible = cues.filter((cue) => random() < Math.max(0, Math.min(1, Number(cue.probability ?? 1))));
  if (!eligible.length) return null;
  const total = eligible.reduce((sum, cue) => sum + Math.max(0.01, Number(cue.weight) || 1), 0);
  let roll = random() * total;
  for (const cue of eligible) {
    roll -= Math.max(0.01, Number(cue.weight) || 1);
    if (roll <= 0) return cue;
  }
  return eligible[eligible.length - 1];
}

export function createAtlasAudioCuePlayer({ getAudioElement, onError = null, random = Math.random } = {}) {
  let animationName = "";
  let playing = false;
  let lastFrameIndex = -1;
  let cycle = 0;
  let played = new Set();
  const active = new Map();

  const report = (error, cue) => {
    if (typeof onError === "function") onError(error, cue);
  };

  function triggerFrame(name, frameIndex, cues, speed) {
    if (!playing || name !== animationName) return;
    if (frameIndex < lastFrameIndex) {
      cycle += 1;
      played = new Set();
    }
    lastFrameIndex = frameIndex;
    const alternatives = (Array.isArray(cues) ? cues : []).filter((cue) => Number(cue.frameIndex) === frameIndex);
    if (!alternatives.length) return;
    const groupKey = cycle + ":" + frameIndex;
    if (played.has(groupKey)) return;
    played.add(groupKey);
    const chosen = chooseWeightedCue(alternatives, random);
    if (!chosen) return;
    const audio = typeof getAudioElement === "function" ? getAudioElement(chosen.id) : null;
    if (!audio) {
      report(new Error("Audio preview element is missing for " + chosen.id), chosen);
      return;
    }
    if (chosen.loop === true && !audio.paused && !audio.ended) {
      active.set(chosen.id, { cue: chosen, audio });
      return;
    }
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.loop = chosen.loop === true;
      audio.volume = Math.max(0, Math.min(1, Number(chosen.volume ?? 1)));
      audio.playbackRate = Math.max(0.1, Math.min(4, (Number(speed) || 1) * (Number(chosen.rate) || 1)));
      const result = audio.play();
      if (result && typeof result.catch === "function") result.catch((error) => report(error, chosen));
      active.set(chosen.id, { cue: chosen, audio });
    } catch (error) {
      report(error, chosen);
    }
  }

  return Object.freeze({
    start(name, frameIndex, cues, speed = 1) {
      if (animationName !== name) {
        this.pause({ reset: true });
        animationName = name;
        lastFrameIndex = -1;
        cycle = 0;
        played = new Set();
      }
      const wasPlaying = playing;
      playing = true;
      for (const { audio, cue } of active.values()) {
        if (audio.paused && !audio.ended && audio.currentTime > 0) {
          audio.playbackRate = Math.max(0.1, Math.min(4, (Number(speed) || 1) * (Number(cue.rate) || 1)));
          const result = audio.play();
          if (result && typeof result.catch === "function") result.catch((error) => report(error, cue));
        } else if (!wasPlaying && audio.ended) {
          played.delete(cycle + ":" + frameIndex);
        }
      }
      triggerFrame(name, frameIndex, cues, speed);
    },
    onFrame(name, frameIndex, cues, speed = 1) {
      triggerFrame(name, frameIndex, cues, speed);
    },
    setSpeed(speed) {
      for (const { audio, cue } of active.values()) {
        if (!audio.paused) audio.playbackRate = Math.max(0.1, Math.min(4, (Number(speed) || 1) * (Number(cue.rate) || 1)));
      }
    },
    pause({ reset = false } = {}) {
      playing = false;
      for (const { audio } of active.values()) {
        try {
          audio.pause();
          if (reset) audio.currentTime = 0;
        } catch (error) {
          report(error, null);
        }
      }
      if (reset) {
        active.clear();
        animationName = "";
        lastFrameIndex = -1;
        cycle = 0;
        played = new Set();
      }
    },
    get state() {
      return Object.freeze({ animationName, playing, lastFrameIndex, cycle, playedCount: played.size, activeCount: active.size });
    }
  });
}

export function resolveAtlasAudioPreviewCues({ asset = {}, animationName, audioFiles = [], animations = {} } = {}) {
  const clip = animations?.[animationName];
  const makeCue = (entry, index, atMs = entry?.atMs ?? 0, loop = entry?.loop) => {
    const frameIndex = Number.isInteger(Number(entry?.frameIndex)) && clip?.frames?.length
      ? Math.max(0, Math.min(clip.frames.length - 1, Number(entry.frameIndex)))
      : getAtlasAnimationFrameIndexAtMs(clip, atMs, asset?.atlasFrameConfig?.fps || 10);
    const source = entry?.previewUrl || entry?.path || entry?.url || "";
    const id = String(entry?.id || entry?.assetId || entry?.key || entry?.file?.name || (animationName + "-" + atMs + "-" + index));
    return {
      ...entry,
      sourceIndex: index,
      id: id + ":" + atMs + ":" + index,
      previewUrl: source,
      frameIndex,
      atMs: Math.max(0, Number(atMs) || 0),
      loop: loop ?? entry?.loop ?? (animationName === "walk"),
      volume: entry?.volume ?? 1,
      rate: entry?.rate ?? 1,
      weight: entry?.weight ?? 1,
      probability: entry?.probability ?? 1
    };
  };

  if (Array.isArray(audioFiles) && audioFiles.length) {
    return audioFiles.map((entry, sourceIndex) => ({ entry, sourceIndex }))
      .filter(({ entry }) => String(entry.state || "").toLowerCase() === String(animationName || "").toLowerCase())
      .map(({ entry, sourceIndex }) => makeCue(entry, sourceIndex, entry.atMs ?? 0, entry.loop));
  }

  const catalogAudio = Array.isArray(asset?.atlasAudio) ? asset.atlasAudio : [];
  const behavior = asset?.monsterProductionProfile?.behavior || asset?.monsterBehavior || asset?.behavior;
  const event = behavior?.events?.[animationName];
  if (event?.steps?.length) {
    const cues = [];
    for (const [stepIndex, step] of event.steps.entries()) {
      if (step.kind !== "sound") continue;
      for (const [soundIndex, sound] of (step.sounds || []).entries()) {
        const record = catalogAudio.find((entry) => entry.assetId === sound.assetId || entry.key === sound.key);
        cues.push(makeCue({
          ...record,
          ...sound,
          path: sound.path || record?.path,
          assetId: sound.assetId || record?.assetId,
          loop: step.loop
        }, stepIndex * 100 + soundIndex, step.atMs, step.loop));
      }
    }
    if (cues.length) return cues;
  }

  return catalogAudio.filter((entry) => String(entry.state || "").toLowerCase() === String(animationName || "").toLowerCase())
    .map((entry, index) => makeCue(entry, index, entry.atMs ?? 0, entry.loop ?? (animationName === "walk")));
}
