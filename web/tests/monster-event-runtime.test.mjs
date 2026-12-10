import test from "node:test";
import assert from "node:assert/strict";
import {
  MONSTER_EVENT_IDS, normalizeMonsterBehavior, planMonsterEvent, createMonsterEventPlayer,
  createSoundGate, createSeededRandom, MAX_STEPS_PER_EVENT, getFirstEnabledProjectileAttackId
} from "../game/studio/monsterEventRuntime.mjs";

const attackEvent = {
  enabled: true,
  steps: [
    { id: "windup-motion", atMs: 0, kind: "motion", state: "attack" },
    { id: "windup-sound", atMs: 150, kind: "sound", sounds: [{ key: "sfx-monster-bite" }], priority: 4 },
    { id: "launch-fx", atMs: 450, kind: "fx", channel: "fire", offset: { x: 30, y: -10 } },
    { id: "launch-sound", atMs: 450, kind: "sound", sounds: [{ key: "sfx-thorn-launch" }], priority: 7 },
    { id: "spawn-shot", atMs: 450, kind: "projectile", attackId: "main-shot" }
  ]
};
const behavior = () => normalizeMonsterBehavior({ attacks: [{ id: "main-shot", label: "Main Shot", kind: "projectile" }], events: { attack: attackEvent } }).behavior;

function makeHost() {
  const calls = [];
  const executors = Object.fromEntries(["motion", "fx", "sound", "projectile"].map((kind) => [kind, (action) => { calls.push([action.id, action.kind]); return true; }]));
  return { calls, executors };
}

test("validation accepts the documented attack timeline and sorts steps by time", () => {
  const shuffled = { ...attackEvent, steps: [...attackEvent.steps].reverse() };
  const { valid, errors, behavior: b } = normalizeMonsterBehavior({ attacks: [{ id: "main-shot", label: "Main Shot", kind: "projectile" }], events: { attack: shuffled } });
  assert.equal(valid, true, errors.join("|"));
  const times = b.events.attack.steps.map((step) => step.atMs);
  assert.deepEqual(times, [...times].sort((x, y) => x - y));
});

test("validation reports unknown events, bad steps and missing library references", () => {
  const known = { effectIds: (id) => id === "burn", soundKeys: (k) => k === "sfx-ok", attackIds: () => false };
  const result = normalizeMonsterBehavior({ events: {
    "no-such-event": { steps: [] },
    hurt: { steps: [
      { kind: "fx", effectId: "ghost", atMs: 0 },
      { kind: "sound", atMs: 0, sounds: [{ key: "missing" }] },
      { kind: "fx", atMs: 0 },
      { kind: "projectile", attackId: "x", atMs: 9 },
      { kind: "teleport", atMs: 0 }
    ] }
  } }, known);
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 5);
  assert.ok(result.errors.some((e) => e.includes("no-such-event")));
  assert.ok(result.errors.some((e) => e.includes("مؤثر غير موجود")));
  assert.ok(result.errors.some((e) => e.includes("هجوم غير معرّف")));
});

test("projectile steps validate against the normalized attack registry", () => {
  const valid = normalizeMonsterBehavior({
    attacks: [{ id: "spit", kind: "projectile", enabled: true }],
    events: { attack: { steps: [{ kind: "projectile", attackId: "spit", atMs: 200 }] } }
  });
  assert.equal(valid.valid, true, valid.errors.join("|"));
  const invalid = normalizeMonsterBehavior({
    attacks: [{ id: "spit", kind: "projectile", enabled: true }],
    events: { attack: { steps: [{ kind: "projectile", attackId: "missing", atMs: 200 }] } }
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((error) => error.includes("هجوم غير معرّف")));
});

test("projectile timeline steps require an enabled projectile attack", () => {
  const meleeTarget = normalizeMonsterBehavior({
    attacks: [{ id: "bite", kind: "melee", enabled: true }],
    events: { attack: { steps: [{ kind: "projectile", attackId: "bite", atMs: 0 }] } }
  });
  assert.equal(meleeTarget.valid, false);
  assert.ok(meleeTarget.errors.some((error) => error.includes("هجوم مقذوف مفعّل")));

  const disabledTarget = normalizeMonsterBehavior({
    attacks: [{ id: "spit", kind: "projectile", enabled: false }],
    events: { attack: { steps: [{ kind: "projectile", attackId: "spit", atMs: 0 }] } }
  });
  assert.equal(disabledTarget.valid, false);
  assert.ok(disabledTarget.errors.some((error) => error.includes("هجوم مقذوف مفعّل")));

  const enabledTarget = normalizeMonsterBehavior({
    attacks: [{ id: "spit", kind: "projectile", enabled: true }],
    events: { attack: { steps: [{ kind: "projectile", attackId: "spit", atMs: 0 }] } }
  });
  assert.equal(enabledTarget.valid, true, enabledTarget.errors.join("|"));
});

test("step count and time ranges are bounded", () => {
  const steps = Array.from({ length: MAX_STEPS_PER_EVENT + 5 }, (_, i) => ({ id: "s" + i, atMs: i, kind: "motion", state: "idle" }));
  const result = normalizeMonsterBehavior({ events: { idle: { steps } } });
  assert.equal(result.valid, false);
  assert.equal(result.behavior.events.idle.steps.length, MAX_STEPS_PER_EVENT);
  const late = normalizeMonsterBehavior({ events: { idle: { steps: [{ kind: "motion", state: "idle", atMs: 99999 }] } } });
  assert.equal(late.valid, false);
});

test("preview host and battle host receive identical ordered actions (single source of truth)", () => {
  const run = () => {
    const host = makeHost();
    const player = createMonsterEventPlayer({ behavior: behavior(), executors: host.executors, random: createSeededRandom(7) });
    player.trigger("attack");
    for (let i = 0; i < 50; i += 1) player.update(16.7);
    return host.calls;
  };
  const arena = run();
  const battle = run();
  assert.deepEqual(arena, battle);
  assert.deepEqual(arena.map((c) => c[0]), ["windup-motion", "windup-sound", "launch-fx", "launch-sound", "spawn-shot"]);
});

test("actions fire at their authored time and not before", () => {
  const host = makeHost();
  const player = createMonsterEventPlayer({ behavior: behavior(), executors: host.executors });
  player.trigger("attack");
  assert.deepEqual(host.calls.map((c) => c[0]), ["windup-motion"]);
  player.update(149);
  assert.equal(host.calls.length, 1);
  player.update(2);
  assert.equal(host.calls.length, 2);
  player.update(298);
  assert.equal(host.calls.length, 2);
  player.update(1);
  assert.equal(host.calls.length, 5);
  assert.equal(player.pendingCount, 0);
});

test("cancelAll and dispose drop pending work and block further actions", () => {
  const host = makeHost();
  const player = createMonsterEventPlayer({ behavior: behavior(), executors: host.executors });
  player.trigger("attack");
  player.cancelAll();
  player.update(1000);
  assert.equal(host.calls.length, 1);
  player.trigger("attack");
  player.dispose();
  assert.equal(player.pendingCount, 0);
  assert.equal(player.trigger("attack"), 0);
  assert.equal(player.update(1000), 0);
});

test("pending queue and log are bounded", () => {
  const steps = Array.from({ length: 24 }, (_, i) => ({ id: "m" + i, atMs: 100 + i, kind: "motion", state: "idle" }));
  const b = normalizeMonsterBehavior({ events: { idle: { steps } } }).behavior;
  const player = createMonsterEventPlayer({ behavior: b, executors: { motion: () => true }, maxPending: 40 });
  for (let i = 0; i < 20; i += 1) player.trigger("idle");
  assert.ok(player.pendingCount <= 40);
  for (let i = 0; i < 40; i += 1) player.update(100);
  assert.ok(player.log.length <= 200);
});

test("executor errors are contained and reported", () => {
  const errors = [];
  const player = createMonsterEventPlayer({
    behavior: behavior(), onError: (e) => errors.push(e.message),
    executors: { motion: () => { throw new Error("boom"); }, sound: () => true, fx: () => true, projectile: () => true }
  });
  assert.doesNotThrow(() => { player.trigger("attack"); player.update(1000); });
  assert.deepEqual(errors, ["boom"]);
});

test("missing executors are reported as not fired instead of silently succeeding", () => {
  const player = createMonsterEventPlayer({ behavior: behavior(), executors: {} });
  player.trigger("attack");
  player.update(1000);
  assert.ok(player.log.length > 0 && player.log.every((entry) => entry.fired === false));
});

test("weighted sound choice is deterministic for a seed and honours probability 0", () => {
  const b = normalizeMonsterBehavior({ events: { hurt: { steps: [{ kind: "sound", atMs: 0, sounds: [
    { key: "sfx-a", weight: 1 }, { key: "sfx-b", weight: 3 }, { key: "sfx-never", weight: 100, probability: 0 }
  ] }] } } }).behavior;
  const pick = (seed) => planMonsterEvent(b, "hurt", { random: createSeededRandom(seed) })[0].chosen.key;
  assert.equal(pick(5), pick(5));
  const seen = new Set(Array.from({ length: 200 }, (_, i) => pick(i + 1)));
  assert.ok(seen.has("sfx-a") && seen.has("sfx-b"));
  assert.ok(!seen.has("sfx-never"));
});

test("sound gate: cooldown, group cooldown, priority eviction and no growth", () => {
  const gate = createSoundGate({ maxConcurrent: 2 });
  assert.equal(gate.request({ key: "a", cooldownMs: 100, now: 0 }).play, true);
  assert.equal(gate.request({ key: "a", cooldownMs: 100, now: 50 }).reason, "cooldown");
  assert.equal(gate.request({ key: "a", cooldownMs: 100, now: 150 }).play, true);
  const g2 = createSoundGate({ maxConcurrent: 2 });
  assert.equal(g2.request({ key: "x", group: "voice", cooldownMs: 200, now: 0 }).play, true);
  assert.equal(g2.request({ key: "y", group: "voice", cooldownMs: 200, now: 100 }).reason, "group-cooldown");
  const g3 = createSoundGate({ maxConcurrent: 2 });
  g3.request({ key: "low1", priority: 2, now: 0 });
  g3.request({ key: "low2", priority: 3, now: 0 });
  assert.equal(g3.request({ key: "same", priority: 2, now: 1 }).reason, "busy");
  assert.equal(g3.request({ key: "boss", priority: 9, now: 1 }).play, true);
  assert.equal(g3.activeCount, 2);
  for (let t = 0; t < 10000; t += 10) g3.request({ key: "k" + t, priority: 5, now: t });
  assert.ok(g3.activeCount <= 2);
});

test("repeated identical sound is suppressed through the player's gate", () => {
  const b = normalizeMonsterBehavior({ events: { hurt: { steps: [{ kind: "sound", atMs: 0, sounds: [{ key: "sfx-monster-hit" }], cooldownMs: 70 }] } } }).behavior;
  let played = 0;
  const player = createMonsterEventPlayer({ behavior: b, executors: { sound: () => { played += 1; return true; } } });
  for (let i = 0; i < 10; i += 1) { player.trigger("hurt"); player.update(10); }
  assert.ok(played >= 1 && played < 10);
});

test("every documented event id is accepted by the schema", () => {
  const events = Object.fromEntries(MONSTER_EVENT_IDS.map((id) => [id, { steps: [{ kind: "motion", state: "idle", atMs: 0 }] }]));
  assert.equal(normalizeMonsterBehavior({ events }).valid, true);
});


test("per-attack projectile settings preserve only explicit overrides for the battle projectile config", () => {
  const result = normalizeMonsterBehavior({
    attacks: [{ id: "spit", kind: "projectile", projectile: { assetId: "spit-orb", path: "/assets/projectiles/monsters/spit-orb.png", key: "studio-monster-projectile-spit-orb", speed: 720, trajectoryType: "arc" } }]
  });
  assert.equal(result.valid, true, result.errors.join("|"));
  const projectile = result.behavior.attacks[0].projectile;
  assert.deepEqual(projectile.settings, { speed: 720, trajectoryType: "arc" });
  assert.equal(projectile.range, 500);
});


test("projectile timeline defaults only to an existing enabled projectile attack", () => {
  assert.equal(getFirstEnabledProjectileAttackId(null), null);
  assert.equal(getFirstEnabledProjectileAttackId([]), null);
  assert.equal(getFirstEnabledProjectileAttackId([
    { id: "disabled-shot", kind: "projectile", enabled: false },
    { id: "bite", kind: "melee", enabled: true },
    { id: "first-shot", kind: "projectile", enabled: true },
    { id: "second-shot", kind: "projectile", enabled: true }
  ]), "first-shot");
  assert.equal(getFirstEnabledProjectileAttackId([
    { id: "bad id", kind: "projectile", enabled: true }
  ]), null);
});


test("higher-priority authored sound interrupts the lower-priority sound executor", () => {
  const behavior = normalizeMonsterBehavior({ events: {
    idle: { steps: [{ kind: "sound", atMs: 0, priority: 1, sounds: [{ key: "monster-ambient" }] }] },
    hurt: { steps: [{ kind: "sound", atMs: 0, priority: 9, sounds: [{ key: "boss-impact" }] }] }
  } }).behavior;
  const stopped = [];
  const played = [];
  const player = createMonsterEventPlayer({
    behavior,
    soundGate: createSoundGate({ maxConcurrent: 1 }),
    executors: {
      sound: action => { played.push(action.chosen.key); return true; },
      stopSound: key => { stopped.push(key); return true; }
    }
  });
  player.trigger("idle");
  player.trigger("hurt");
  assert.deepEqual(stopped, ["monster-ambient"]);
  assert.deepEqual(played, ["monster-ambient", "boss-impact"]);
});


test("motion timeline accepts safe custom state IDs and rejects invalid identifiers",()=>{const accepted=normalizeMonsterBehavior({events:{attack:{steps:[{kind:"motion",state:"acid-burn",atMs:0}]}}});assert.equal(accepted.valid,true,accepted.errors.join("|"));assert.equal(accepted.behavior.events.attack.steps[0].state,"acid-burn");const rejected=normalizeMonsterBehavior({events:{attack:{steps:[{kind:"motion",state:"Acid Burn",atMs:0}]}}});assert.equal(rejected.valid,false);assert.ok(rejected.errors.some(error=>error.includes("حالة الحركة غير صالحة")));});


test("uploaded Studio audio preview paths are accepted while unsafe preview URLs are rejected",()=>{
  const accepted=normalizeMonsterBehavior({events:{attack:{steps:[{kind:"sound",atMs:0,sounds:[{key:"studio-monster-sound-acid-roar",assetId:"acid-roar",path:"/api/studio/assets?preview=acid-roar"}]}]}}});
  assert.equal(accepted.valid,true,accepted.errors.join("|"));
  assert.equal(accepted.behavior.events.attack.steps[0].sounds[0].path,"/api/studio/assets?preview=acid-roar");
  for(const path of ["/api/studio/assets?preview=..%2Fsecret","/api/studio/assets?preview=acid-roar&download=1","/api/studio/assets?preview=acid/roar"]) {
    const rejected=normalizeMonsterBehavior({events:{attack:{steps:[{kind:"sound",atMs:0,sounds:[{key:"studio-monster-sound-acid-roar",path}]}]}}});
    assert.equal(rejected.valid,false,path);
    assert.ok(rejected.errors.some(error=>error.includes("مسار الصوت غير آمن")),path);
  }
});

test("retriggering a non-attack event replaces only its pending timeline and preserves other events", () => {
  const behavior = normalizeMonsterBehavior({ events: {
    idle: { steps: [
      { id: "old-idle-fx", kind: "motion", state: "idle", atMs: 500 },
      { id: "new-idle-fx", kind: "motion", state: "idle", atMs: 700 }
    ] },
    hurt: { steps: [{ id: "hurt-fx", kind: "fx", effectId: "burn", atMs: 300 }] }
  } }).behavior;
  const calls = [];
  const player = createMonsterEventPlayer({ behavior, executors: {
    motion: action => { calls.push(action.id); return true; },
    fx: action => { calls.push(action.id); return true; }
  } });
  player.trigger("idle");
  player.trigger("hurt");
  player.update(100);
  player.trigger("idle");
  player.update(250);
  assert.deepEqual(calls, ["hurt-fx"]);
  player.update(200);
  assert.deepEqual(calls, ["hurt-fx"]);
  player.update(50);
  assert.deepEqual(calls, ["hurt-fx", "old-idle-fx"]);
  player.update(200);
  assert.deepEqual(calls, ["hurt-fx", "old-idle-fx", "new-idle-fx"]);
  assert.equal(player.pendingCount, 0);
});

test("a repeated attack cannot cancel its delayed projectile before the attack timeline completes", () => {
  const behavior = normalizeMonsterBehavior({ attacks: [{ id: "main-shot", kind: "projectile", enabled: true }], events: {
    attack: { steps: [
      { id: "attack-windup", kind: "motion", state: "attack", atMs: 0 },
      { id: "attack-projectile", kind: "projectile", attackId: "main-shot", atMs: 450 }
    ] }
  } }).behavior;
  const calls = [];
  const player = createMonsterEventPlayer({ behavior, executors: {
    motion: action => { calls.push(action.id); return true; },
    projectile: action => { calls.push(action.id); return true; }
  } });
  player.trigger("attack");
  player.update(250);
  assert.equal(player.trigger("attack"), 0);
  player.update(200);
  assert.deepEqual(calls, ["attack-windup", "attack-projectile"]);
  assert.equal(player.pendingCount, 0);
  assert.equal(player.trigger("attack"), 1);
  assert.deepEqual(calls, ["attack-windup", "attack-projectile", "attack-windup"]);
});



test("sound-only dispatch preserves authored audio timing without firing combat or visual steps", () => {
  const calls = [];
  const player = createMonsterEventPlayer({
    behavior: behavior(),
    executors: {
      motion: (action) => { calls.push(action.kind); return true; },
      fx: (action) => { calls.push(action.kind); return true; },
      sound: (action) => { calls.push(action.kind); return true; },
      projectile: (action) => { calls.push(action.kind); return true; }
    }
  });
  player.trigger("attack", {}, { onlyKind: "sound" });
  assert.deepEqual(calls, []);
  player.update(500);
  assert.deepEqual(calls, ["sound", "sound"]);
  player.dispose();
});


test("audio-only behavior profiles preserve an empty authored attack list", () => {
  const normalized = normalizeMonsterBehavior({ attacks: [], events: {
    attack: { steps: [{ kind: "sound", sounds: [{ key: "studio-monster-sound-test" }] }] }
  }});
  assert.equal(normalized.valid, true);
  assert.deepEqual(normalized.behavior.attacks, []);
});
