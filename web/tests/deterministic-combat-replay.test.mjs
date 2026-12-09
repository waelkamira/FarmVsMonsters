import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  COMBAT_REPLAY_VERSION,
  createApprovedCombatSnapshot,
  runCombatReplay,
  validateCombatReplayInput
} from "../game/rules/deterministicCombatReplay.mjs";
import { createSeededRandom } from "../game/rules/seededRandom.mjs";
import {
  battleBoardCoordinates,
  battleGridCellCenter,
  battleLanePoint
} from "../game/rules/battlefieldGeometry.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const boardControlPoints = JSON.parse(readFileSync(
  resolve(here, "../game/data/farm-grid-calibration.json"),
  "utf8"
)).grid.controlPoints;
const sourceCommitSha = "a".repeat(40);

function createFixture({
  count = 1,
  spawnDelayMs = 10000,
  durationMs = 90000,
  damage = 100,
  cost = 10,
  monsterBehavior,
  monsterStatusEffects,
  plantEffects
} = {}) {
  const configuration = {
    version: 1,
    stages: {
      "1": {
        published: true,
        monstersConfigured: true,
        plantsConfigured: true,
        background: "/assets/backgrounds/farm-battlefield-clean.svg",
        monsters: [{
          id: "test-monster",
          count,
          wave: 1,
          firstSpawnDelayMs: spawnDelayMs,
          spawnIntervalMs: 100,
          hpMultiplier: 1,
          speedMultiplier: 1,
          damageMultiplier: 1,
          attackIntervalMultiplier: 1,
          enabled: true
        }],
        plants: [{
          id: "test-shooter",
          count: 8,
          visible: true,
          enabled: true,
          unlocked: true
        }]
      }
    }
  };
  const snapshot = createApprovedCombatSnapshot({
    sourceCommitSha,
    stageId: 1,
    configuration,
    durationMs,
    boardControlPoints,
    resources: [
      {
        id: "test-projectile",
        path: "/assets/projectiles/test-projectile.png",
        status: "published"
      },
      {
        id: "test-monster-projectile",
        path: "/assets/projectiles/monsters/test-shot.png",
        status: "published"
      }
    ],
    plants: [{
      id: "test-shooter",
      status: "published",
      combat: {
        behavior: "projectile",
        projectile: {
          id: "test-projectile",
          path: "/assets/projectiles/test-projectile.png",
          frameCount: 1,
          rows: 1,
          columns: 1
        },
        energyCost: cost,
        hp: 100,
        cooldownMs: 500,
        damage,
        range: 500,
        projectileSpeed: 1200,
        projectileCollisionRadius: 40
      },
      visualWidthPx: 90,
      visualHeightPx: 88,
      effects: plantEffects,
      attackDurationMs: 0,
      impactDelayMs: 0
    }],
    monsters: [{
      id: "test-monster",
      status: "published",
      monsterProfile: { baseArchetype: "standard" },
      combat: { mode: "melee" },
      monsterStatusEffects,
      monsterBehavior
    }]
  });
  return { snapshot, configuration };
}

function plantInput(row) {
  return {
    version: COMBAT_REPLAY_VERSION,
    events: [
      { tick: 0, sequence: 0, type: "select-plant", plantId: "test-shooter" },
      { tick: 0, sequence: 1, type: "plant", col: 5, row }
    ]
  };
}

test("the approved snapshot is immutable and identical Node replays are byte-stable", () => {
  const { snapshot } = createFixture();
  const seed = 41;
  const row = createSeededRandom(seed).nextInt(0, 4);
  const input = plantInput(row);
  const first = runCombatReplay({ snapshot, seed, input });
  const second = runCombatReplay({ snapshot, seed, input });

  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.stage.monsters[0]), true);
  assert.deepEqual(first, second);
  assert.equal(first.status, "victory");
  assert.equal(first.victory, true);
  assert.equal(first.kills, 1);
});

test("shared battlefield geometry round-trips board cells and lane coordinates", () => {
  const center = battleGridCellCenter(boardControlPoints, 4, 2);
  const board = battleBoardCoordinates(boardControlPoints, 8, 5, center.x, center.y);
  const lane = battleLanePoint(boardControlPoints, 8, 5, 0, 2);

  assert.equal(board.inside, true);
  assert.ok(Math.abs(board.u - 4.5 / 8) < 0.02);
  assert.ok(Math.abs(board.v - 2.5 / 5) < 0.02);
  assert.ok(Number.isFinite(lane.x));
  assert.ok(Number.isFinite(lane.y));
});

test("different server seeds remain deterministic and can change randomized spawn lanes", () => {
  const { snapshot } = createFixture({ count: 5, spawnDelayMs: 0, durationMs: 1000 });
  const input = { version: COMBAT_REPLAY_VERSION, events: [] };
  const firstA = runCombatReplay({ snapshot, seed: 1, input });
  const firstB = runCombatReplay({ snapshot, seed: 2, input });
  const secondA = runCombatReplay({ snapshot, seed: 1, input });
  assert.deepEqual(firstA, secondA);
  assert.notDeepEqual(
    firstA.events.filter(event => event.type === "monster-spawned").map(event => event.row),
    firstB.events.filter(event => event.type === "monster-spawned").map(event => event.row)
  );
});

test("authored monster projectile timelines replay delayed launches and impacts deterministically", () => {
  const monsterBehavior = {
    version: 2,
    attacks: [{
      id: "spit",
      kind: "projectile",
      enabled: true,
      cooldownMs: 250,
      damageMultiplier: 1,
      projectile: {
        assetId: "test-monster-projectile",
        path: "/assets/projectiles/monsters/test-shot.png",
        key: "studio-monster-projectile-test-monster-projectile",
        speed: 1200,
        range: 500,
        collisionRadius: 22,
        trajectoryType: "straight"
      }
    }],
    events: {
      attack: {
        enabled: true,
        steps: [{ id: "spit-after-windup", kind: "projectile", atMs: 50, attackId: "spit" }]
      }
    }
  };
  const { snapshot } = createFixture({
    spawnDelayMs: 0,
    durationMs: 12000,
    damage: 1,
    monsterBehavior
  });
  const seed = 73;
  const row = createSeededRandom(seed).nextInt(0, 4);
  const input = plantInput(row);
  const first = runCombatReplay({ snapshot, seed, input });
  const second = runCombatReplay({ snapshot, seed, input });

  assert.deepEqual(first, second);
  assert.ok(first.events.some(event => event.type === "monster-projectile-fired"));
  assert.ok(first.events.some(event => event.type === "plant-damaged"));
});

test("freeze stages, full hold, and recovery are replayed from authored status profiles", () => {
  const { snapshot } = createFixture({
    spawnDelayMs: 0,
    durationMs: 10000,
    damage: 1,
    plantEffects: ["freeze"],
    monsterStatusEffects: {
      effects: {
        freeze: {
          enabled: true,
          durationMs: 500,
          cumulativeHits: 2,
          fullHoldMs: 1000,
          recoveryIntervalMs: 100,
          instantDamage: 1
        }
      }
    }
  });
  const seed = 59;
  const input = plantInput(createSeededRandom(seed).nextInt(0, 4));
  const result = runCombatReplay({ snapshot, seed, input });
  const freezeStages = result.events
    .filter(event => event.type === "status-applied" && event.effectId === "freeze")
    .map(event => event.freezeStage);

  assert.ok(freezeStages.includes(1));
  assert.ok(freezeStages.includes(2));
  assert.ok(result.events.some(event => event.type === "freeze-thawed"));
});

test("approved snapshots fail closed on dangling authored attacks and missing plant dimensions", () => {
  const { configuration } = createFixture();
  const danglingBehavior = {
    version: 2,
    attacks: [{
      id: "spit",
      kind: "projectile",
      enabled: true,
      projectile: {
        assetId: "missing-projectile",
        path: "/assets/projectiles/monsters/missing.png",
        key: "studio-monster-projectile-missing-projectile"
      }
    }],
    events: {}
  };
  assert.throws(() => createFixture({ monsterBehavior: danglingBehavior }), /UNRESOLVED_MONSTER_PROJECTILE/);

  const plants = [{
    id: "test-shooter",
    status: "published",
    combat: {
      behavior: "projectile",
      projectile: {
        id: "test-projectile",
        path: "/assets/projectiles/test-projectile.png",
        frameCount: 1,
        rows: 1,
        columns: 1
      },
      energyCost: 10,
      hp: 100,
      cooldownMs: 500,
      damage: 1,
      range: 500,
      projectileSpeed: 1200
    },
    visualWidthPx: 90
  }];
  assert.throws(() => createApprovedCombatSnapshot({
    sourceCommitSha,
    stageId: 1,
    configuration,
    durationMs: 1000,
    boardControlPoints,
    resources: [{ id: "test-projectile", path: "/assets/projectiles/test-projectile.png", status: "published" }],
    plants,
    monsters: [{
      id: "test-monster",
      status: "published",
      monsterProfile: { baseArchetype: "standard" },
      combat: { mode: "melee" }
    }]
  }), /MISSING_OR_INVALID_PLANT_DIMENSIONS/);
});

test("input is ordered, bounded, and cannot supply results or unknown actions", () => {
  const { snapshot } = createFixture();
  const valid = { version: COMBAT_REPLAY_VERSION, events: [] };
  assert.equal(validateCombatReplayInput(valid, snapshot), true);
  assert.throws(() => runCombatReplay({
    snapshot: Object.freeze({ ...snapshot }), seed: 2, input: valid
  }), /UNSUPPORTED_COMBAT_SNAPSHOT/);
  assert.throws(() => runCombatReplay({
    snapshot, seed: 2, input: { ...valid, victory: true }
  }), /UNKNOWN_REPLAY_FIELD/);
  for (const field of ["seed", "kills", "health", "rewards", "completedStages", "stageConfiguration"]) {
    assert.throws(() => runCombatReplay({
      snapshot, seed: 2, input: { ...valid, [field]: 1 }
    }), /UNKNOWN_REPLAY_FIELD/);
  }
  assert.throws(() => runCombatReplay({
    snapshot, seed: 2,
    input: { version: COMBAT_REPLAY_VERSION, events: [{ tick: 0, sequence: 0, type: "claim-victory" }] }
  }), /UNKNOWN_REPLAY_EVENT/);
  assert.throws(() => runCombatReplay({
    snapshot, seed: 2,
    input: { version: COMBAT_REPLAY_VERSION, events: [{ tick: 0, sequence: 0, type: "club-attack", kills: 99 }] }
  }), /UNKNOWN_REPLAY_EVENT_FIELD/);
  assert.throws(() => runCombatReplay({
    snapshot, seed: 2,
    input: { version: COMBAT_REPLAY_VERSION, events: [{ tick: snapshot.durationTicks + 1, sequence: 0, type: "club-attack" }] }
  }), /REPLAY_EVENT_OUTSIDE_DURATION/);
  assert.throws(() => runCombatReplay({
    snapshot, seed: 2,
    input: {
      version: COMBAT_REPLAY_VERSION,
      events: [{
        tick: snapshot.durationTicks - 1,
        sequence: 0,
        type: "farmer-move",
        dx: 1,
        dy: 0,
        durationTicks: 2
      }]
    }
  }), /INVALID_FARMER_MOVE/);
  assert.throws(() => runCombatReplay({
    snapshot, seed: 2,
    input: { version: COMBAT_REPLAY_VERSION, events: [{ tick: 0, sequence: 0, type: "plant", col: 8, row: 0 }] }
  }), /INVALID_PLANT_CELL/);
  assert.throws(() => validateCombatReplayInput({
    version: COMBAT_REPLAY_VERSION,
    events: Array.from({ length: 20001 }, (_, sequence) => ({
      tick: 0, sequence, type: "club-attack"
    }))
  }, snapshot), /INVALID_REPLAY_EVENTS/);
});

test("impossible placements, unavailable assets, and malformed published snapshots are rejected", () => {
  const { snapshot, configuration } = createFixture();
  assert.throws(() => runCombatReplay({
    snapshot,
    seed: 4,
    input: { version: COMBAT_REPLAY_VERSION, events: [{ tick: 0, sequence: 0, type: "plant", col: 2, row: 1 }] }
  }), /PLANT_NOT_AVAILABLE/);

  const costly = createFixture({ cost: 250 }).snapshot;
  assert.throws(() => runCombatReplay({
    snapshot: costly,
    seed: 4,
    input: plantInput(2)
  }), /INSUFFICIENT_ENERGY/);

  const missingAssetConfiguration = structuredClone(configuration);
  missingAssetConfiguration.stages["1"].plants[0].id = "missing-plant";
  assert.throws(() => createApprovedCombatSnapshot({
    sourceCommitSha,
    stageId: 1,
    configuration: missingAssetConfiguration,
    durationMs: 1000,
    boardControlPoints,
    plants: [],
    monsters: [{
      id: "test-monster",
      status: "published",
      monsterProfile: { baseArchetype: "standard" },
      combat: { mode: "melee" }
    }]
  }), /MISSING_PLANT_ASSET/);

  const unpublished = structuredClone(configuration);
  unpublished.stages["1"].published = false;
  assert.throws(() => createApprovedCombatSnapshot({
    sourceCommitSha,
    stageId: 1,
    configuration: unpublished,
    durationMs: 1000,
    boardControlPoints,
    plants: [],
    monsters: []
  }), /STAGE_NOT_PUBLISHED/);

  const invalidVersion = structuredClone(configuration);
  invalidVersion.version = 2;
  assert.throws(() => createApprovedCombatSnapshot({
    sourceCommitSha,
    stageId: 1,
    configuration: invalidVersion,
    durationMs: 1000,
    boardControlPoints,
    plants: [],
    monsters: []
  }), /Unsupported stage configuration version/);
});

