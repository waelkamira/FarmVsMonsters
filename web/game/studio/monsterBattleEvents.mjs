/** Shared event adapter for the real BattleScene and the Studio arena. */
import { createMonsterEventPlayer, createSoundGate, createSeededRandom } from "./monsterEventRuntime.mjs";

export function createMonsterBattleEvents({ host = {}, random = Math.random, soundGate = createSoundGate(), onError = null } = {}) {
  const entries = new Map();
  const loopingSounds = new Map();
  let disposed = false;
  let clock = 0;
  const stopLoopingSounds = (monster) => {
    const keys = loopingSounds.get(monster);
    if (!keys) return;
    for (const key of keys) {
      if (typeof host.stopSound === "function") host.stopSound(key, { monster, reason: "movement-state-changed" });
    }
    loopingSounds.delete(monster);
  };
  const executorsFor = () => ({
    motion: (action, ctx) => typeof host.setMotion === "function" ? host.setMotion(ctx.monster, action) : false,
    fx: (action, ctx) => typeof host.playEffect === "function" ? host.playEffect(action, ctx) : false,
    sound: (action, ctx) => {
      if (typeof host.playSound !== "function") return false;
      const activeLoopKeys = ctx.monster ? loopingSounds.get(ctx.monster) : null;
      if (action.loop && activeLoopKeys?.has(action.chosen.key)) return true;
      const played = host.playSound(action.chosen.key, {
        path: action.chosen.path, assetId: action.chosen.assetId, volume: action.chosen.volume,
        rate: action.chosen.rate, loop: action.loop, durationMs: action.durationMs,
        priority: action.priority, monster: ctx.monster
      });
      if (action.loop && played !== false && ctx.monster) {
        const keys = loopingSounds.get(ctx.monster) || new Set();
        keys.add(action.chosen.key);
        loopingSounds.set(ctx.monster, keys);
      }
      return played;
    },
    stopSound: (key, context) => typeof host.stopSound === "function" ? host.stopSound(key, context) : false,
    projectile: (action, ctx) => typeof host.spawnProjectile === "function" ? host.spawnProjectile(ctx.monster, action, ctx) : false
  });
  return {
    attach(monster, behavior) {
      if (disposed || !monster || !behavior?.events || !Object.keys(behavior.events).length) return false;
      stopLoopingSounds(monster);
      entries.get(monster)?.player.dispose();
      entries.set(monster, { behavior, player: createMonsterEventPlayer({ behavior, executors: executorsFor(), random, soundGate, onError, nowProvider: () => clock }) });
      return true;
    },
    emit(monster, eventId, extra = {}) {
      const entry = entries.get(monster);
      const event = entry?.behavior.events[eventId];
      if (disposed || !entry || !event || event.enabled === false || !event.steps.length) {
        if (eventId !== "walk") stopLoopingSounds(monster);
        return { handled: false, hasSound: false, hasProjectile: false };
      }
      if (eventId !== "walk") stopLoopingSounds(monster);
      else if (loopingSounds.has(monster)) return { handled: true, hasSound: true, hasProjectile: false, loopAlreadyActive: true };
      const { soundOnly = false, ...eventContext } = extra || {};
      entry.player.trigger(eventId, { monster, ...eventContext }, { onlyKind: soundOnly ? "sound" : null });
      return { handled: true, hasSound: event.steps.some((step) => step.kind === "sound"), hasProjectile: event.steps.some((step) => step.kind === "projectile") };
    },
    cancelPending(monster) {
      const entry = entries.get(monster);
      if (!entry || disposed) return false;
      entry.player.cancelAll();
      return true;
    },
    update(deltaMs) {
      if (disposed) return;
      clock += Math.max(0, Math.min(1000, Number(deltaMs) || 0));
      for (const [monster, entry] of entries) {
        entry.player.update(deltaMs);
        if (monster.__eventsReleased === true || (monster.alive === false && entry.player.pendingCount === 0)) {
          stopLoopingSounds(monster);
          entry.player.dispose();
          entries.delete(monster);
        }
      }
    },
    release(monster) {
      const entry = entries.get(monster);
      if (!entry) return false;
      stopLoopingSounds(monster);
      entry.player.dispose();
      entries.delete(monster);
      return true;
    },
    dispose() {
      disposed = true;
      for (const [monster, entry] of entries) { stopLoopingSounds(monster); entry.player.dispose(); }
      entries.clear();
      soundGate.reset();
    },
    get activeCount() { return entries.size; },
    get disposed() { return disposed; }
  };
}
export { createSeededRandom };
