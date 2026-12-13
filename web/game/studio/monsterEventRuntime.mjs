/**
 * Unified monster event runtime (pure, no Phaser, no timers).
 *
 * ONE event = ONE timeline. Each step is {atMs, kind} where kind is one of
 * motion | fx | sound | projectile. BattleScene and the Studio test arena both
 * build a player with this module and only differ in the executors they inject,
 * so preview and game cannot drift apart.
 *
 * The player is tick-driven (update(deltaMs)) instead of using setTimeout:
 * it pauses with the game, cannot leak timers, and is deterministic in tests.
 */
export const MONSTER_EVENT_IDS = Object.freeze([
  "spawn", "idle", "walk", "run", "jump", "land",
  "attack", "projectile-impact",
  "hurt", "hurt-heavy", "death", "explosion",
  "status-burn", "status-freeze", "status-poison", "status-electric-shock", "status-stun-stars"
]);

export const MONSTER_STEP_KINDS = Object.freeze(["motion", "fx", "sound", "projectile"]);
export const MONSTER_MOTION_STATES = Object.freeze(["idle", "walk", "run", "jump", "attack", "hurt", "hit", "death", "spawn", "land", "burn", "freeze", "poison", "electric-shock", "stun-stars", "explosion"]);
export const MAX_STEPS_PER_EVENT = 24;
export const MAX_EVENT_DURATION_MS = 10000;
export const MAX_SOUNDS_PER_STEP = 6;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function getFirstEnabledProjectileAttackId(attacks) {
  if (!Array.isArray(attacks)) return null;
  return attacks.find((attack) => attack?.kind === "projectile" && attack.enabled !== false && typeof attack.id === "string" && ID_PATTERN.test(attack.id))?.id || null;
}
const num = (value, min, max, fallback) => {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 1000) / 1000;
};

function normalizeSoundStep(step, errors, label, known) {
  const list = Array.isArray(step.sounds) ? step.sounds : [];
  if (!list.length) errors.push(label + ": الصوت يحتاج مصدراً واحداً على الأقل.");
  if (list.length > MAX_SOUNDS_PER_STEP) errors.push(label + ": الحد الأقصى " + MAX_SOUNDS_PER_STEP + " أصوات للحدث.");
  const sounds = [];
  for (const item of list.slice(0, MAX_SOUNDS_PER_STEP)) {
    const key = typeof item?.key === "string" ? item.key : "";
    if (!/^[a-z0-9][a-z0-9._:-]{0,63}$/.test(key)) { errors.push(label + ": مفتاح الصوت غير صالح."); continue; }
    if (known?.soundKeys && !known.soundKeys(key)) errors.push(label + ": الصوت غير موجود في المكتبة: " + key);
    const path = typeof item.path === "string" ? item.path : null;
    const safeLibraryPath = path?.startsWith("/assets/audio/") && !path.split("/").includes("..") && !path.includes("?") && !path.includes("#");
    const previewPrefix = "/api/studio/assets?preview=";
    const previewToken = path?.startsWith(previewPrefix) ? path.slice(previewPrefix.length) : "";
    let safePreviewPath = false;
    if (/^[A-Za-z0-9._%-]+$/.test(previewToken)) {
      try {
        const decoded = decodeURIComponent(previewToken);
        safePreviewPath = Boolean(decoded) && !decoded.includes("..") && !decoded.includes("/") && !decoded.includes("\\");
      } catch {}
    }
    if (path && !safeLibraryPath && !safePreviewPath) errors.push(label + ": مسار الصوت غير آمن.");
    const assetId = typeof item.assetId === "string" && ID_PATTERN.test(item.assetId) ? item.assetId : null;
    sounds.push({ key, ...(path ? { path } : {}), ...(assetId ? { assetId } : {}), weight: num(item.weight, 0.01, 100, 1), volume: num(item.volume, 0, 1, 1), rate: num(item.rate, 0.5, 2, 1), probability: num(item.probability, 0, 1, 1) });
  }
  return {
    sounds,
    loop: step.loop === true,
    cooldownMs: num(step.cooldownMs, 0, 10000, 0),
    priority: Math.round(num(step.priority, 0, 10, 5)),
    group: typeof step.group === "string" && ID_PATTERN.test(step.group) ? step.group : null,
    durationMs: step.durationMs == null ? null : num(step.durationMs, 20, MAX_EVENT_DURATION_MS, 500)
  };
}

function normalizeStep(step, index, eventId, errors, knownWithAttacks) {
  const label = eventId + " #" + (index + 1);
  const kind = step?.kind;
  if (!MONSTER_STEP_KINDS.includes(kind)) { errors.push(label + ": نوع الخطوة غير مدعوم."); return null; }
  const base = {
    id: typeof step.id === "string" && ID_PATTERN.test(step.id) ? step.id : eventId + "-" + (index + 1),
    atMs: num(step.atMs, 0, MAX_EVENT_DURATION_MS, 0),
    kind
  };
  if (Number(step.atMs) < 0 || Number(step.atMs) > MAX_EVENT_DURATION_MS) errors.push(label + ": التوقيت خارج المدى المسموح.");
  if (kind === "motion") {
    if (typeof step.state !== "string" || step.state.length > 48 || !ID_PATTERN.test(step.state)) { errors.push(label + ": حالة الحركة غير صالحة."); return null; }
    return { ...base, state: step.state, durationMs: num(step.durationMs, 80, MAX_EVENT_DURATION_MS, 900), override: step.override && typeof step.override === "object" ? { ...step.override } : null };
  }
  if (kind === "fx") {
    const hasEffect = typeof step.effectId === "string" && step.effectId;
    const hasChannel = typeof step.channel === "string" && step.channel;
    if (hasEffect === hasChannel) { errors.push(label + ": المؤثر يحتاج effectId أو channel (أحدهما فقط)."); return null; }
    if (hasEffect && knownWithAttacks?.effectIds && !knownWithAttacks.effectIds(step.effectId)) errors.push(label + ": مؤثر غير موجود في المكتبة: " + step.effectId);
    const offset = step.offset && typeof step.offset === "object" ? step.offset : {};
    return {
      ...base,
      ...(hasEffect ? { effectId: step.effectId } : { channel: step.channel }),
      offset: { x: num(offset.x, -500, 500, 0), y: num(offset.y, -500, 500, 0) },
      scale: num(step.scale, 0.05, 6, 1), alpha: num(step.alpha, 0, 1, 1),
      rotation: num(step.rotation, -360, 360, 0), intensity: num(step.intensity, 0, 3, 1),
      speed: num(step.speed, 0.1, 5, 1), durationMs: step.durationMs == null ? null : num(step.durationMs, 20, 10000, 500)
    };
  }
  if (kind === "projectile") {
    if (typeof step.attackId !== "string" || !ID_PATTERN.test(step.attackId)) { errors.push(label + ": معرّف الهجوم غير صالح."); return null; }
    if (knownWithAttacks?.attackIds && !knownWithAttacks.attackIds(step.attackId)) errors.push(label + ": هجوم غير معرّف: " + step.attackId);
    if (knownWithAttacks?.projectileAttackIds && !knownWithAttacks.projectileAttackIds.has(step.attackId)) errors.push(label + ": خطوة القذيفة يجب أن تشير إلى هجوم مقذوف مفعّل: " + step.attackId);
    return { ...base, attackId: step.attackId };
  }
  return { ...base, ...normalizeSoundStep(step, errors, label, knownWithAttacks) };
}

/**
 * Validate and normalize a behavior document.
 * known: optional { effectIds(id)=>bool, soundKeys(key)=>bool, attackIds(id)=>bool }.
 * Returns { valid, errors, behavior }. The behavior is always safe to use.
 */
export function normalizeMonsterBehavior(input, known = null) {
  const errors = [];
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const rawAttacks = Array.isArray(source.attacks) ? source.attacks : [{ id: "primary", label: "الهجوم الأساسي", kind: "melee", enabled: true, cooldownMs: 1800 }];
  if (rawAttacks.length > 8) errors.push("الحد الأقصى 8 هجمات لكل وحش.");
  const attackIds = new Set();
  const attacks = rawAttacks.slice(0, 8).map((attack, index) => {
    const id = typeof attack?.id === "string" && ID_PATTERN.test(attack.id) ? attack.id : "attack-" + (index + 1);
    if (attackIds.has(id)) errors.push("معرّف هجوم مكرر: " + id);
    attackIds.add(id);
    const kind = attack?.kind === "projectile" ? "projectile" : "melee";
    const projectile = attack?.projectile && typeof attack.projectile === "object" ? attack.projectile : {};
    return Object.freeze({
      id, label: typeof attack?.label === "string" ? attack.label.slice(0, 48) : id,
      kind, enabled: attack?.enabled !== false,
      cooldownMs: num(attack?.cooldownMs, 250, 30000, 1800),
      damageMultiplier: num(attack?.damageMultiplier, 0, 5, 1),
      projectile: kind === "projectile" ? (() => {
        const assetId = typeof projectile.assetId === "string" && ID_PATTERN.test(projectile.assetId) ? projectile.assetId : null;
        const path = typeof projectile.path === "string" ? projectile.path : null;
        const key = typeof projectile.key === "string" && projectile.key.startsWith("studio-monster-projectile-") ? projectile.key : null;
        if (assetId && (!path || !["/assets/projectiles/monsters/", "/assets/projectiles/plants/", "/assets/projectiles/shared/"].some((prefix) => path.startsWith(prefix)) || path.split("/").includes("..") || key !== "studio-monster-projectile-" + assetId)) errors.push("مسار أو مفتاح قذيفة الهجوم غير صالح: " + id);
        if (!assetId && (path || key)) errors.push("قذيفة الهجوم يجب أن تشير إلى أصل محفوظ في المكتبة: " + id);
        const numericSettings = {
          speed: [60, 1200, 460], range: [24, 1200, 500], sizePercent: [25, 200, 100],
          collisionRadius: [4, 100, 22], curveX: [-300, 300, 0], curveY: [-300, 300, 110],
          launchOffsetX: [-300, 300, 0], launchOffsetY: [-300, 300, 0],
          targetOffsetX: [-100, 100, 0], targetOffsetY: [-100, 100, 0]
        };
        const settings = {};
        for (const [field, [min, max, fallback]] of Object.entries(numericSettings)) {
          if (Object.prototype.hasOwnProperty.call(projectile, field)) settings[field] = num(projectile[field], min, max, fallback);
        }
        if (Object.prototype.hasOwnProperty.call(projectile, "trajectoryType")) {
          settings.trajectoryType = ["straight", "arc", "sine", "bezier"].includes(projectile.trajectoryType) ? projectile.trajectoryType : "straight";
        }
        return Object.freeze({
          ...(assetId ? { assetId } : {}), ...(path ? { path } : {}), ...(key ? { key } : {}),
          speed: num(projectile.speed, 60, 1200, 460),
          range: num(projectile.range, 24, 1200, 500),
          sizePercent: num(projectile.sizePercent, 25, 200, 100),
          collisionRadius: num(projectile.collisionRadius, 4, 100, 22),
          trajectoryType: ["straight", "arc", "sine", "bezier"].includes(projectile.trajectoryType) ? projectile.trajectoryType : "straight",
          curveX: num(projectile.curveX, -300, 300, 0), curveY: num(projectile.curveY, -300, 300, 110),
          launchOffsetX: num(projectile.launchOffsetX, -300, 300, 0), launchOffsetY: num(projectile.launchOffsetY, -300, 300, 0),
          targetOffsetX: num(projectile.targetOffsetX, -100, 100, 0), targetOffsetY: num(projectile.targetOffsetY, -100, 100, 0),
          settings: Object.freeze(settings)
        });
      })() : null
    });
  });
  const projectileAttackIds = new Set(attacks.filter((attack) => attack.kind === "projectile" && attack.enabled).map((attack) => attack.id));
  const knownWithAttacks = known ? { ...known, attackIds: (id) => attackIds.has(id) || Boolean(known.attackIds?.(id)), projectileAttackIds } : { attackIds: (id) => attackIds.has(id), projectileAttackIds };
  const rawEvents = source.events && typeof source.events === "object" && !Array.isArray(source.events) ? source.events : {};
  const events = {};
  for (const [eventId, entry] of Object.entries(rawEvents)) {
    if (!MONSTER_EVENT_IDS.includes(eventId)) { errors.push("حدث غير معروف: " + eventId.slice(0, 40)); continue; }
    const rawSteps = Array.isArray(entry?.steps) ? entry.steps : [];
    if (rawSteps.length > MAX_STEPS_PER_EVENT) errors.push(eventId + ": الحد الأقصى " + MAX_STEPS_PER_EVENT + " خطوة.");
    const steps = rawSteps.slice(0, MAX_STEPS_PER_EVENT)
      .map((step, index) => normalizeStep(step, index, eventId, errors, knownWithAttacks))
      .filter(Boolean)
      .map((step, order) => ({ ...step, order }))
      .sort((a, b) => a.atMs - b.atMs || a.order - b.order)
      .map(({ order, ...step }) => Object.freeze(step));
    const ids = new Set();
    for (const step of steps) {
      if (ids.has(step.id)) errors.push(eventId + ": معرّف الخطوة مكرر: " + step.id);
      ids.add(step.id);
    }
    events[eventId] = Object.freeze({ enabled: entry?.enabled !== false, steps: Object.freeze(steps) });
  }
  return { valid: errors.length === 0, errors, behavior: Object.freeze({ version: 2, attacks: Object.freeze(attacks), events: Object.freeze(events) }) };
}

/** Mulberry32: deterministic RNG so tests and the arena can replay a scenario. */
export function createSeededRandom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickSound(step, random) {
  const candidates = step.sounds.filter((sound) => random() < sound.probability);
  if (!candidates.length) return null;
  const total = candidates.reduce((sum, sound) => sum + sound.weight, 0);
  let roll = random() * total;
  for (const sound of candidates) {
    roll -= sound.weight;
    if (roll <= 0) return sound;
  }
  return candidates[candidates.length - 1];
}

/** Resolve one event into an ordered list of concrete actions (sound choice already made). */
export function planMonsterEvent(behavior, eventId, { random = Math.random } = {}) {
  const entry = behavior?.events?.[eventId];
  if (!entry || entry.enabled === false) return Object.freeze([]);
  const actions = [];
  for (const step of entry.steps) {
    if (step.kind === "sound") {
      const chosen = pickSound(step, random);
      if (!chosen) continue;
      actions.push(Object.freeze({ ...step, sounds: undefined, chosen, eventId }));
    } else {
      actions.push(Object.freeze({ ...step, eventId }));
    }
  }
  return Object.freeze(actions);
}

/**
 * Sound gate: per-key and per-group cooldowns plus priority-aware concurrency, so
 * simultaneous events never stack into noise and the gate never grows unbounded.
 */
export function createSoundGate({ maxConcurrent = 6, defaultDurationMs = 800 } = {}) {
  const lastByKey = new Map();
  const lastByGroup = new Map();
  let active = [];
  const prune = (now) => { active = active.filter((entry) => entry.until > now); };
  return Object.freeze({
    /** Returns { play:boolean, reason } and records the sound when allowed. */
    request({ key, group = null, priority = 5, cooldownMs = 0, durationMs = null, now }) {
      prune(now);
      if (cooldownMs > 0 && now - (lastByKey.get(key) ?? -Infinity) < cooldownMs) return { play: false, reason: "cooldown" };
      if (group && cooldownMs > 0 && now - (lastByGroup.get(group) ?? -Infinity) < cooldownMs) return { play: false, reason: "group-cooldown" };
      let interruptedKey = null;
      if (active.length >= maxConcurrent) {
        const weakest = active.reduce((low, entry) => (entry.priority < low.priority ? entry : low), active[0]);
        if (weakest.priority >= priority) return { play: false, reason: "busy" };
        interruptedKey = weakest.key;
        active = active.filter((entry) => entry !== weakest);
      }
      lastByKey.set(key, now);
      if (group) lastByGroup.set(group, now);
      active.push({ key, priority, until: now + (durationMs ?? defaultDurationMs) });
      return { play: true, reason: null, interruptedKey };
    },
    get activeCount() { return active.length; },
    reset() { lastByKey.clear(); lastByGroup.clear(); active = []; }
  });
}

/**
 * Player. executors: { motion(action,ctx), fx(action,ctx), sound(action,ctx), projectile(action,ctx) }.
 * Each executor is optional; a missing executor makes that action kind a reported no-op.
 */
export function createMonsterEventPlayer({ behavior, executors = {}, random = Math.random, soundGate = createSoundGate(), maxPending = 128, onError = null, nowProvider = null } = {}) {
  let clock = 0;
  let pending = [];
  let disposed = false;
  const log = [];
  const LOG_LIMIT = 200;
  const record = (entry) => { log.push(entry); if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT); };
  const run = (action, ctx) => {
    const executor = executors[action.kind];
    if (typeof executor !== "function") return false;
    try {
      if (action.kind === "sound") {
        const verdict = soundGate.request({
          key: action.chosen.key, group: action.group, priority: action.priority,
          cooldownMs: action.cooldownMs, durationMs: action.durationMs, now: typeof nowProvider === "function" ? nowProvider() : clock
        });
        if (!verdict.play) return false;
        if (verdict.interruptedKey && typeof executors.stopSound === "function") {
          executors.stopSound(verdict.interruptedKey, { by: action.chosen.key, priority: action.priority });
        }
      }
      return executor(action, ctx) !== false;
    } catch (error) {
      if (typeof onError === "function") onError(error, action);
      return false;
    }
  };
  return {
    /** Start an event. Actions at atMs<=0 fire immediately. Returns the number of scheduled actions. */
    trigger(eventId, ctx = {}, { onlyKind = null } = {}) {
      if (disposed) return 0;
      // An attack timeline must finish before another attack instance starts;
      // otherwise a short attack cooldown could continually cancel its delayed
      // projectile step before it ever fires.
      if (eventId === "attack" && pending.some((entry) => entry.action.eventId === eventId)) return 0;
      // For other retriggered events, the newest state supersedes stale delayed
      // actions from the previous instance without cancelling other event types.
      pending = pending.filter((entry) => entry.action.eventId !== eventId);
      const plannedActions = planMonsterEvent(behavior, eventId, { random });
      const actions = onlyKind ? plannedActions.filter((action) => action.kind === onlyKind) : plannedActions;
      let scheduled = 0;
      for (const action of actions) {
        if (action.atMs <= 0) { record({ at: clock, id: action.id, kind: action.kind, fired: run(action, ctx) }); continue; }
        if (pending.length >= maxPending) break;
        pending.push({ due: clock + action.atMs, action, ctx });
        scheduled += 1;
      }
      return scheduled;
    },
    /** Advance time. Fires due actions in (due, insertion) order. */
    update(deltaMs) {
      if (disposed) return 0;
      clock += Math.max(0, Math.min(1000, Number(deltaMs) || 0));
      if (!pending.length) return 0;
      const due = pending.filter((entry) => entry.due <= clock).sort((a, b) => a.due - b.due);
      if (!due.length) return 0;
      pending = pending.filter((entry) => entry.due > clock);
      for (const entry of due) record({ at: entry.due, id: entry.action.id, kind: entry.action.kind, fired: run(entry.action, entry.ctx) });
      return due.length;
    },
    cancelAll() { pending = []; },
    dispose() { disposed = true; pending = []; },
    get pendingCount() { return pending.length; },
    get now() { return clock; },
    get log() { return log; },
    get disposed() { return disposed; }
  };
}
