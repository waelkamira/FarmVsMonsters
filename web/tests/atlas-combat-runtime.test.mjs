import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceAtlasCombat,
  createAtlasCombatState,
  getAtlasCombatDebugState,
  markAtlasCombatDeath,
  registerAtlasCombatHurt,
  selectAtlasCombatTarget
} from "../game/studio/atlasCombatRuntime.mjs";
import { parseAtlasImport } from "../game/studio/atlasImporter.mjs";

const config = {
  facing: "left", walkSpeed: 40, range: 190, damage: 25, hitFrame: 2,
  cooldownMs: 2000, hurtImmunityMs: 500, fps: 12, attackSequenceLength: 4
};
const frameCount = config.attackSequenceLength;

function beginAttack(state, target = { alive: true }) {
  const result = advanceAtlasCombat(state, {
    config, deltaMs: 0, target, distance: 100, attackFrameCount: frameCount
  });
  assert.equal(result.state, "ATTACK");
  return target;
}

test("fires one hit at the sequence position time while preserving repeated source frames", () => {
  const state = createAtlasCombatState();
  const target = beginAttack(state);
  assert.equal(advanceAtlasCombat(state, {
    config, deltaMs: 166, target, distance: 100, attackFrameCount: frameCount
  }).events.some((event) => event.type === "hit"), false);
  const atHitPosition = advanceAtlasCombat(state, {
    config, deltaMs: 1, target, distance: 100, attackFrameCount: frameCount
  });
  assert.equal(atHitPosition.events.filter((event) => event.type === "hit").length, 1);
  const afterHit = advanceAtlasCombat(state, {
    config, deltaMs: 100, target, distance: 100, attackFrameCount: frameCount
  });
  assert.equal(afterHit.events.filter((event) => event.type === "hit").length, 0);
  assert.equal(config.hitFrame / config.fps, 2 / 12);
  assert.deepEqual([18, 41, 41, 42].slice(config.hitFrame, config.hitFrame + 1), [41]);
});

test("fires once when a low-FPS delta skips over the hit position", () => {
  const state = createAtlasCombatState();
  const target = beginAttack(state);
  const result = advanceAtlasCombat(state, {
    config, deltaMs: 500, target, distance: 100, attackFrameCount: frameCount
  });
  assert.equal(result.events.filter((event) => event.type === "hit").length, 1);
});

test("custom frame durations align the hit marker, damage event, and attack completion", () => {
  const state = createAtlasCombatState();
  const target = beginAttack(state);
  const durations = [40, 180, 90, 120];
  const beforeHit = advanceAtlasCombat(state, {
    config, deltaMs: 219, target, distance: 100,
    attackFrameCount: frameCount, attackFrameDurationsMs: durations
  });
  assert.equal(beforeHit.events.some((event) => event.type === "hit"), false);
  assert.equal(getAtlasCombatDebugState(state, config, frameCount, durations).currentFramePosition, 1);
  assert.equal(getAtlasCombatDebugState(state, config, frameCount, durations).hitTimeMs, 220);

  const atHit = advanceAtlasCombat(state, {
    config, deltaMs: 1, target, distance: 100,
    attackFrameCount: frameCount, attackFrameDurationsMs: durations
  });
  assert.equal(atHit.events.filter((event) => event.type === "hit").length, 1);
  assert.equal(getAtlasCombatDebugState(state, config, frameCount, durations).currentFramePosition, 2);

  const beforeComplete = advanceAtlasCombat(state, {
    config, deltaMs: 209, target, distance: 100,
    attackFrameCount: frameCount, attackFrameDurationsMs: durations
  });
  assert.equal(beforeComplete.state, "ATTACK");
  const complete = advanceAtlasCombat(state, {
    config, deltaMs: 1, target, distance: 100,
    attackFrameCount: frameCount, attackFrameDurationsMs: durations
  });
  assert.equal(complete.state, "RECOVER");
});

test("custom hurt frame durations determine when the runtime returns to walk", () => {
  const state = createAtlasCombatState();
  assert.equal(registerAtlasCombatHurt(state, {
    nowMs: 1000, hurtImmunityMs: config.hurtImmunityMs
  }).reacted, true);
  assert.equal(advanceAtlasCombat(state, {
    config, deltaMs: 219, hurtFrameCount: 2, hurtFrameDurationsMs: [40, 180]
  }).state, "HURT");
  assert.equal(advanceAtlasCombat(state, {
    config, deltaMs: 1, hurtFrameCount: 2, hurtFrameDurationsMs: [40, 180]
  }).state, "WALK");
});

test("keeps an attack and its original target instead of restarting or retargeting", () => {
  const state = createAtlasCombatState();
  const locked = beginAttack(state);
  advanceAtlasCombat(state, { config, deltaMs: 50, target: locked, distance: 100, attackFrameCount: frameCount });
  const other = { alive: true };
  const result = advanceAtlasCombat(state, {
    config, deltaMs: 50, target: other, distance: 50, attackFrameCount: frameCount
  });
  assert.equal(state.lockedTarget, locked);
  assert.equal(state.attackId, 1);
  assert.equal(result.events.filter((event) => event.type === "attack-start").length, 0);
});

test("releases a defeated Atlas target immediately and preserves the zombie attack interval", () => {
  const state = createAtlasCombatState();
  const locked = beginAttack(state);
  const other = { alive: true };
  locked.alive = false;
  const result = advanceAtlasCombat(state, {
    config, deltaMs: 200, target: other, distance: 20, attackFrameCount: frameCount
  });
  assert.equal(result.events.filter((event) => event.type === "hit").length, 0);
  assert.equal(result.events.filter((event) => event.type === "target-defeated").length, 1);
  assert.equal(result.events.filter((event) => event.type === "attack-start").length, 0);
  assert.equal(state.lockedTarget, null);
  assert.equal(state.state, "RECOVER");
  assert.equal(state.cooldownRemainingMs, config.cooldownMs - 200);
  advanceAtlasCombat(state, {
    config, deltaMs: config.cooldownMs - 201, target: other, distance: 20, attackFrameCount: frameCount
  });
  assert.equal(state.state, "RECOVER");
  advanceAtlasCombat(state, {
    config, deltaMs: 1, target: other, distance: 20, attackFrameCount: frameCount
  });
  assert.equal(state.state, "WALK");
  const restarted = advanceAtlasCombat(state, {
    config, deltaMs: 0, target: other, distance: 20, attackFrameCount: frameCount
  });
  assert.equal(restarted.state, "ATTACK");
  assert.equal(state.lockedTarget, other);
});

test("attack cooldown starts with the attack and overlaps its animation", () => {
  const state = createAtlasCombatState();
  const target = beginAttack(state);
  assert.equal(state.cooldownRemainingMs, config.cooldownMs);
  advanceAtlasCombat(state, { config, deltaMs: 334, target, distance: 100, attackFrameCount: frameCount });
  assert.equal(state.state, "RECOVER");
  assert.equal(state.cooldownRemainingMs, config.cooldownMs - 334);
  advanceAtlasCombat(state, { config, deltaMs: config.cooldownMs - 335, target, distance: 100, attackFrameCount: frameCount });
  assert.equal(state.state, "RECOVER");
  advanceAtlasCombat(state, { config, deltaMs: 1, target, distance: 100, attackFrameCount: frameCount });
  assert.equal(state.state, "WALK");
  assert.equal(advanceAtlasCombat(state, {
    config, deltaMs: 0, target, distance: 100, attackFrameCount: frameCount
  }).state, "ATTACK");
});

test("hurt immunity suppresses repeat reactions without suppressing damage handling", () => {
  const state = createAtlasCombatState();
  const first = registerAtlasCombatHurt(state, { nowMs: 1000, hurtImmunityMs: config.hurtImmunityMs });
  const second = registerAtlasCombatHurt(state, { nowMs: 1200, hurtImmunityMs: config.hurtImmunityMs });
  assert.equal(first.reacted, true);
  assert.equal(second.reacted, false);
  assert.equal(state.state, "HURT");
});

test("damage before the hit position cancels the locked attack and pending hit", () => {
  const state = createAtlasCombatState();
  const target = beginAttack(state);
  advanceAtlasCombat(state, { config, deltaMs: 50, target, distance: 100, attackFrameCount: frameCount });
  assert.deepEqual(
    registerAtlasCombatHurt(state, { nowMs: 100, hurtImmunityMs: config.hurtImmunityMs }),
    { reacted: true, cancelledAttack: true }
  );
  const result = advanceAtlasCombat(state, {
    config, deltaMs: 250, target, distance: 100, attackFrameCount: frameCount, hurtFrameCount: 1
  });
  assert.equal(result.events.some((event) => event.type === "hit"), false);
  assert.equal(state.state, "WALK");
});

test("death makes the state machine inert", () => {
  const state = createAtlasCombatState();
  markAtlasCombatDeath(state);
  const result = advanceAtlasCombat(state, {
    config, deltaMs: 5000, target: { alive: true }, distance: 0, attackFrameCount: frameCount
  });
  assert.equal(result.state, "DEATH");
  assert.deepEqual(result.events, []);
  assert.equal(result.movement, 0);
});

test("selects the nearest living plant ahead in the configured lane and facing", () => {
  const near = { id: "near", row: 2, alive: true };
  const far = { id: "far", row: 2, alive: true };
  const dead = { id: "dead", row: 2, alive: false };
  const selected = selectAtlasCombatTarget({
    plants: [{ plant: far, localX: 20 }, { plant: near, localX: 80 }, { plant: dead, localX: 90 }],
    row: 2, monsterLocalX: 100, facing: "left"
  });
  assert.equal(selected, near);
  assert.equal(selectAtlasCombatTarget({
    plants: [{ plant: near, localX: 80 }], row: 2, monsterLocalX: 100, facing: "right"
  }), null);
});

test("Atlas target selection prefers the nearest rendered body edge over the nearest center", () => {
  const centerNear = { id: "center-near", row: 2, alive: true };
  const edgeNear = { id: "edge-near", row: 2, alive: true };
  const selected = selectAtlasCombatTarget({
    plants: [
      { plant: centerNear, localX: 80, combatDistance: 24 },
      { plant: edgeNear, localX: 20, combatDistance: 8 }
    ],
    row: 2,
    monsterLocalX: 100,
    facing: "left"
  });
  assert.equal(selected, edgeNear);
});

test("projectile-style and melee-style atlases use the same validated combat and hit path", () => {
  const makeAtlas = (style) => ({
    fps: 12, frame_width: 8, frame_height: 8, atlas_width: 16, atlas_height: 8,
    frames: [{ x: 0, y: 0, w: 8, h: 8, ox: 0, oy: 0 }, { x: 8, y: 0, w: 8, h: 8, ox: 0, oy: 0 }],
    states: {
      walk: { count: 1, sequence: [0] },
      attack: { count: 2, sequence: [1, 1] },
      ...(style === "projectile" ? { windup: { count: 1, sequence: [0] } } : {})
    },
    combat: { facing: "left", walkSpeed: 40, range: 190, damage: 25, hitFrame: 1 }
  });
  const run = (style) => {
    const parsed = parseAtlasImport({
      imageDimensions: { width: 16, height: 8 },
      metadata: makeAtlas(style)
    });
    const state = createAtlasCombatState();
    const target = beginAttack(state);
    return advanceAtlasCombat(state, {
      config: parsed.atlasCombat, deltaMs: 100, target, distance: 100,
      attackFrameCount: parsed.animations.attack.frames.length
    }).events.map((event) => event.type);
  };
  assert.deepEqual(run("projectile"), ["hit"]);
  assert.deepEqual(run("melee"), ["hit"]);
});

test("a 92-frame custom Atlas sequence validates hit position 34", () => {
  const source = {
    file: "acceptance-atlas.webp",
    fps: 12,
    frame_width: 284,
    frame_height: 160,
    atlas_width: 1022,
    atlas_height: 2556,
    frames: Array.from({ length: 92 }, (_, index) => ({
      x: index % 20,
      y: Math.floor(index / 20),
      w: 1,
      h: 1,
      ox: 0,
      oy: 0
    })),
    states: {
      walk: { count: 18, sequence: Array.from({ length: 18 }, (_, index) => index) },
      attack: { count: 36, sequence: Array.from({ length: 36 }, (_, index) => index + 17) },
      hurt: { count: 12, sequence: Array.from({ length: 12 }, (_, index) => index) },
      death: { count: 30, sequence: Array.from({ length: 30 }, (_, index) => index) }
    }
  };
  const parsed = parseAtlasImport({
    imageDimensions: { width: 1022, height: 2556 },
    metadata: {
      ...source,
      combat: { facing: "left", walkSpeed: 40, range: 190, damage: 25, hitFrame: 34 }
    }
  });
  assert.equal(parsed.frames.length, 92);
  assert.deepEqual(Object.fromEntries(Object.entries(parsed.animations).map(([name, animation]) => [name, animation.frames.length])), {
    walk: 18, attack: 36, hurt: 12, death: 30
  });
  assert.equal(parsed.animations.attack.frames[34].frame, "51");
  assert.equal(parsed.atlasCombat.hitFrame / parsed.atlasCombat.fps, 34 / 12);
});
