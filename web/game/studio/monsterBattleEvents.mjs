/**
 * Battle/arena adapter for the unified monster event runtime.
 *
 * BattleScene and the Studio test arena BOTH create one of these and only supply a
 * different `host`. Everything else (timing, sound selection, cooldowns, priority,
 * pruning) is shared code, so what the arena shows is what the game does.
 *
 * host (all optional; a missing capability makes that action report "not fired"):
 *   playSound(key, { volume, rate, loop, monster }) => boolean
 *   playEffect(action, { monster }) => boolean         // action.effectId | action.channel
 *   setMotion(monster, action) => boolean
 *   spawnProjectile(monster, action) => boolean
 */
import { createMonsterEventPlayer, createSoundGate, createSeededRandom } from "./monsterEventRuntime.mjs";

export function createMonsterBattleEvents({ host = {}, random = Math.random, soundGate = createSoundGate(), onError = null } = {}) {
  const entries = new Map();
  let disposed = false;

  const executorsFor = () => ({
    motion: (action, ctx) => (typeof host.setMotion === "function" ? host.setMotion(ctx.monster, action) : false),
    fx: (action, ctx) => (typeof host.playEffect === "function" ? host.playEffect(action, ctx) : false),
    sound: (action, ctx) => (typeof host.playSound === "function"
      ? host.playSound(action.chosen.key, { volume: action.chosen.volume, rate: action.chosen.rate, loop: action.loop, monster: ctx.monster })
      : false),
    projectile: (action, ctx) => (typeof host.spawnProjectile === "function" ? host.spawnProjectile(ctx.monster, action) : false)
  });

  return {
    /** Bind a monster to its behavior. Returns false when there is nothing to run. */
    attach(monster, behavior) {
      if (disposed || !monster || !behavior?.events || !Object.keys(behavior.events).length) return false;
      const previous = entries.get(monster);
      previous?.player.dispose();
      entries.set(monster, {
        behavior,
        player: createMonsterEventPlayer({ behavior, executors: executorsFor(), random, soundGate, onError })
      });
      return true;
    },
    /**
     * Fire an event for a monster. `handled` = the monster's behavior defines this event;
     * `hasSound` lets the caller skip its legacy hard-coded sound only when the authored
     * event really carries a sound (so authored FX-only events keep the default audio).
     */
    emit(monster, eventId, extra = {}) {
      const entry = entries.get(monster);
      const event = entry?.behavior.events[eventId];
      if (disposed || !entry || !event || event.enabled === false || !event.steps.length) return { handled: false, hasSound: false };
      entry.player.trigger(eventId, { monster, ...extra });
      return { handled: true, hasSound: event.steps.some((step) => step.kind === "sound") };
    },
    update(deltaMs) {
      if (disposed) return;
      for (const [monster, entry] of entries) {
        entry.player.update(deltaMs);
        if (monster.__eventsReleased === true || (monster.alive === false && entry.player.pendingCount === 0)) {
          entry.player.dispose();
          entries.delete(monster);
        }
      }
    },
    release(monster) {
      const entry = entries.get(monster);
      if (!entry) return false;
      entry.player.dispose();
      entries.delete(monster);
      return true;
    },
    dispose() {
      disposed = true;
      for (const entry of entries.values()) entry.player.dispose();
      entries.clear();
      soundGate.reset();
    },
    get activeCount() { return entries.size; },
    get disposed() { return disposed; }
  };
}

export { createSeededRandom };
