import test from "node:test";
import assert from "node:assert/strict";
import { CHARACTER_ACTION_STATES, CHARACTER_EFFECT_STATES, CHARACTER_STATUS_STATES, validateCharacterStateAnimation } from "../game/studio/characterStateAnimations.mjs";
import { normalizeStudioCharacterData, resolveStudioCharacterActionState } from "../game/studio/characterDataV2.mjs";

test("V2 keeps action sheets and effect sheets in the existing stateAnimations field", () => {
  assert.deepEqual(CHARACTER_ACTION_STATES.map((state) => state.id), ["idle", "walk", "run", "attack", "hurt", "death"]);
  assert.deepEqual(CHARACTER_EFFECT_STATES.map((state) => state.id), ["burn", "freeze", "electric-shock", "poison", "stun-stars"]);
  assert.equal(CHARACTER_STATUS_STATES, CHARACTER_EFFECT_STATES);
});

test("state animation validator accepts action states and uses state-specific loop defaults", () => {
  const idle = validateCharacterStateAnimation({ stateId: "idle", path: "plants/test/idle.png", rows: 1, columns: 4, frameCount: 4 });
  const attack = validateCharacterStateAnimation({ stateId: "attack", path: "plants/test/attack.png", rows: 1, columns: 5, frameCount: 5 });
  const burn = validateCharacterStateAnimation({ stateId: "burn", path: "plants/test/burn.png", rows: 1, columns: 3, frameCount: 3 });
  assert.equal(idle.ok, true);
  assert.equal(idle.profile.loop, true);
  assert.equal(idle.profile.category, "action");
  assert.equal(attack.ok, true);
  assert.equal(attack.profile.loop, false);
  assert.equal(burn.ok, true);
  assert.equal(burn.profile.loop, true);
  assert.equal(burn.profile.category, "effect");
});

test("V2 resolves rig clips first, then explicit per-state sheets, then legacy animationProfile clips", () => {
  const asset = {
    id: "test-monster",
    type: "monster",
    stateAnimations: {
      idle: { path: "idle.png", rows: 1, columns: 4, frameCount: 4 },
      attack: { path: "attack.png", rows: 1, columns: 5, frameCount: 5 }
    },
    animationProfile: { idle: { startFrame: 0, endFrame: 3 }, move: { startFrame: 4, endFrame: 7 }, attack: { startFrame: 8, endFrame: 11 } },
    rigProfile: { clips: [{ id: "idle", durationMs: 500 }, { id: "hit", durationMs: 200 }] }
  };
  const runtime = normalizeStudioCharacterData(asset);
  assert.equal(runtime.schemaVersion, 2);
  assert.equal(runtime.animation.actions.idle.source, "rig");
  assert.equal(runtime.animation.actions.hurt.source, "rig");
  assert.equal(runtime.animation.actions.attack.source, "state-sheet");
  assert.equal(runtime.animation.actions.attack.animationKey, "studio-monster-test-monster-state-attack");
  assert.equal(runtime.animation.actions.walk.source, "legacy-sheet");
  assert.equal(runtime.animation.actions.walk.animationKey, "studio-monster-test-monster-move");
});

test("V2 resolves legacy plant animation keys without changing their persisted profile", () => {
  const asset = {
    id: "hazelnut-level-1",
    type: "plant",
    animationProfile: { idle: { startFrame: 0, endFrame: 3 }, attack: { startFrame: 4, endFrame: 7 } }
  };
  const runtime = normalizeStudioCharacterData(asset);
  assert.equal(runtime.animation.actions.idle.source, "legacy-sheet");
  assert.equal(runtime.animation.actions.idle.animationKey, "studio-hazelnut-level-1-idle");
  assert.equal(runtime.animation.actions.attack.animationKey, "studio-hazelnut-level-1-attack");
  assert.equal(Object.hasOwn(asset, "characterDataV2"), false);
});

test("V2 keeps effect overlays separate from action-state resolution", () => {
  const asset = {
    id: "electric-mushroom-level-1",
    type: "plant",
    stateAnimations: {
      "electric-shock": { path: "electric.png", rows: 1, columns: 4, frameCount: 4 },
      idle: { path: "idle.png", rows: 1, columns: 4, frameCount: 4 }
    }
  };
  const runtime = normalizeStudioCharacterData(asset);
  assert.equal(runtime.animation.actions.idle.source, "state-sheet");
  assert.equal(runtime.animation.effects["electric-shock"].source, "state-sheet");
  assert.equal(runtime.animation.effects.burn.source, "none");
});

test("V2 exposes nested ranged-weapon launch metadata and legacy offset fallback", () => {
  const modern = normalizeStudioCharacterData({
    id: "test-plant",
    type: "plant",
    combat: {
      projectileLaunchOffsetX: 14,
      projectileLaunchOffsetY: -30,
      projectile: { path: "projectiles/test.png", fireFrame: 3, muzzleOffset: { x: 18, y: -12 } }
    }
  });
  assert.equal(modern.weapon.fireFrame, 3);
  assert.deepEqual(modern.weapon.muzzleOffset, { x: 18, y: -12 });
  const legacy = normalizeStudioCharacterData({
    id: "legacy-plant",
    type: "plant",
    combat: { projectileLaunchOffsetX: 22, projectileLaunchOffsetY: -18 }
  });
  assert.equal(legacy.weapon.fireFrame, null);
  assert.deepEqual(legacy.weapon.muzzleOffset, { x: 22, y: -18 });
});

test("V2 action resolver returns a stable none result for unsupported states", () => {
  const result = resolveStudioCharacterActionState({ id: "x", type: "plant" }, "special");
  assert.equal(result.source, "none");
  assert.equal(result.stateId, "special");
});
