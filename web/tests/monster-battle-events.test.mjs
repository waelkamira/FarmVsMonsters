import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMonsterBehavior, createSoundGate } from "../game/studio/monsterEventRuntime.mjs";
import { createMonsterBattleEvents } from "../game/studio/monsterBattleEvents.mjs";

const behavior = normalizeMonsterBehavior({ events: {
  hurt: { steps: [
    { kind: "sound", atMs: 0, sounds: [{ key: "sfx-monster-hit", volume: 0.5 }], cooldownMs: 70 },
    { kind: "fx", atMs: 0, channel: "hit" }
  ] },
  death: { steps: [
    { kind: "sound", atMs: 120, sounds: [{ key: "sfx-monster-defeat" }] },
    { kind: "fx", atMs: 200, effectId: "poof-vanish" }
  ] },
  attack: { steps: [
    { kind: "motion", atMs: 0, state: "attack" },
    { kind: "projectile", atMs: 300, attackId: "main-shot" }
  ] },
  spawn: { steps: [{ kind: "fx", atMs: 0, channel: "dust" }] }
} }).behavior;

function makeHost() {
  const log = [];
  return {
    log,
    host: {
      playSound: (key, o) => { log.push(["sound", key, o.volume]); return true; },
      playEffect: (a) => { log.push(["fx", a.effectId || a.channel]); return true; },
      setMotion: (m, a) => { log.push(["motion", a.state]); return true; },
      spawnProjectile: (m, a) => { log.push(["projectile", a.attackId]); return true; }
    }
  };
}

test("nothing plays until a real event is emitted (no sound just from loading a monster)", () => {
  const { host, log } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const monster = { alive: true };
  assert.equal(events.attach(monster, behavior), true);
  events.update(5000);
  assert.deepEqual(log, []);
});

test("real hurt event plays authored sound and effect with its volume", () => {
  const { host, log } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const monster = { alive: true };
  events.attach(monster, behavior);
  const result = events.emit(monster, "hurt");
  assert.deepEqual(result, { handled: true, hasSound: true, hasProjectile: false });
  assert.deepEqual(log, [["sound", "sfx-monster-hit", 0.5], ["fx", "hit"]]);
});

test("events without a sound step report hasSound=false so legacy audio can stay", () => {
  const { host } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const monster = { alive: true };
  events.attach(monster, behavior);
  assert.deepEqual(events.emit(monster, "spawn"), { handled: true, hasSound: false, hasProjectile: false });
  assert.deepEqual(events.emit(monster, "walk"), { handled: false, hasSound: false, hasProjectile: false });
});

test("unattached monsters and empty behaviors are not handled", () => {
  const { host } = makeHost();
  const events = createMonsterBattleEvents({ host });
  assert.deepEqual(events.emit({}, "hurt"), { handled: false, hasSound: false, hasProjectile: false });
  assert.equal(events.attach({}, { events: {} }), false);
  assert.equal(events.attach({}, null), false);
});

test("attack timeline fires motion now and projectile at its authored time", () => {
  const { host, log } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const monster = { alive: true };
  events.attach(monster, behavior);
  events.emit(monster, "attack");
  assert.deepEqual(log, [["motion", "attack"]]);
  events.update(299);
  assert.equal(log.length, 1);
  events.update(1);
  assert.deepEqual(log.at(-1), ["projectile", "main-shot"]);
});

test("a dead monster still plays its delayed death steps, then is pruned", () => {
  const { host, log } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const monster = { alive: true };
  events.attach(monster, behavior);
  events.emit(monster, "death");
  monster.alive = false;
  events.update(100);
  assert.equal(events.activeCount, 1);
  events.update(30);
  events.update(100);
  assert.deepEqual(log.map((entry) => entry[0]), ["sound", "fx"]);
  assert.equal(events.activeCount, 0);
});

test("death cancels delayed actions from previous events but keeps its own timeline", () => {
  const { host, log } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const monster = { alive: true };
  events.attach(monster, behavior);
  events.emit(monster, "attack");
  assert.equal(events.cancelPending(monster), true);
  events.emit(monster, "death");
  monster.alive = false;
  events.update(120);
  events.update(80);
  assert.deepEqual(log.map((entry) => entry[0]), ["motion", "sound", "fx"]);
  assert.equal(log.some((entry) => entry[0] === "projectile"), false);
  events.update(1);
  assert.equal(events.activeCount, 0);
});

test("cancelPending returns false for unknown monsters and disposed adapters", () => {
  const events = createMonsterBattleEvents();
  assert.equal(events.cancelPending({}), false);
  events.dispose();
  assert.equal(events.cancelPending({}), false);
});

test("release, re-attach and dispose leave no active players or pending work", () => {
  const { host, log } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const a = { alive: true }, b = { alive: true };
  events.attach(a, behavior);
  events.attach(b, behavior);
  events.attach(a, behavior);
  assert.equal(events.activeCount, 2);
  events.emit(a, "attack");
  assert.equal(events.release(a), true);
  events.update(1000);
  assert.equal(log.filter((entry) => entry[0] === "projectile").length, 0);
  events.dispose();
  assert.equal(events.activeCount, 0);
  assert.deepEqual(events.emit(b, "hurt"), { handled: false, hasSound: false, hasProjectile: false });
  assert.equal(events.attach({}, behavior), false);
});

test("many monsters hurting at once are limited by the shared sound gate", () => {
  const { host, log } = makeHost();
  const events = createMonsterBattleEvents({ host });
  const crowd = Array.from({ length: 40 }, () => ({ alive: true }));
  for (const monster of crowd) { events.attach(monster, behavior); events.emit(monster, "hurt"); }
  const sounds = log.filter((entry) => entry[0] === "sound").length;
  assert.ok(sounds >= 1 && sounds < 40, "sounds=" + sounds);
});


test("shared battle adapter forwards priority interruptions to the live audio host", () => {
  const log = [];
  const behavior = normalizeMonsterBehavior({ events: {
    idle: { steps: [{ kind: "sound", atMs: 0, priority: 1, sounds: [{ key: "ambient-loop" }] }] },
    hurt: { steps: [{ kind: "sound", atMs: 0, priority: 10, sounds: [{ key: "boss-hit" }] }] }
  } }).behavior;
  const events = createMonsterBattleEvents({
    soundGate: createSoundGate({ maxConcurrent: 1 }),
    host: {
      playSound: key => { log.push(["play", key]); return true; },
      stopSound: key => { log.push(["stop", key]); return true; }
    }
  });
  const monster = { alive: true };
  events.attach(monster, behavior);
  events.emit(monster, "idle");
  events.emit(monster, "hurt");
  assert.deepEqual(log, [["play", "ambient-loop"], ["stop", "ambient-loop"], ["play", "boss-hit"]]);
  events.dispose();
});


test("walking loop sound starts once and is stopped on the next movement state", () => {
  const log = [];
  const loopingBehavior = normalizeMonsterBehavior({ events: {
    walk: { steps: [{ id: "walk-loop", kind: "sound", loop: true, sounds: [{ key: "studio-monster-sound-walk" }] }] },
    attack: { steps: [{ id: "attack-sound", kind: "sound", sounds: [{ key: "studio-monster-sound-attack" }] }] }
  }}).behavior;
  const events = createMonsterBattleEvents({ host: {
    playSound: (key, options) => { log.push(["play", key, options.loop, options.monster]); return true; },
    stopSound: (key, options) => { log.push(["stop", key, options.monster]); return true; }
  }});
  const monster = { alive: true };
  events.attach(monster, loopingBehavior);
  events.emit(monster, "walk");
  events.emit(monster, "walk");
  assert.equal(log.filter((entry) => entry[0] === "play").length, 1);
  events.emit(monster, "attack");
  assert.deepEqual(log.map((entry) => entry[0]), ["play", "stop", "play"]);
  assert.equal(log[1][1], "studio-monster-sound-walk");
  assert.equal(log[1][2], monster);
  events.release(monster);
});

test("releasing a monster stops its active movement loop", () => {
  const stopped = [];
  const loopingBehavior = normalizeMonsterBehavior({ events: {
    walk: { steps: [{ kind: "sound", loop: true, sounds: [{ key: "walk-loop" }] }] }
  }}).behavior;
  const events = createMonsterBattleEvents({ host: {
    playSound: () => true,
    stopSound: (key, options) => { stopped.push([key, options.monster]); return true; }
  }});
  const monster = { alive: true };
  events.attach(monster, loopingBehavior);
  events.emit(monster, "walk");
  assert.equal(events.release(monster), true);
  assert.deepEqual(stopped, [["walk-loop", monster]]);
});
