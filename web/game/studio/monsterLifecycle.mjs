import { createMonsterStatusEffectProfile } from "./monsterStatusEffects.mjs";

/**
 * Monster production lifecycle (single source of truth for monsters).
 *
 * Six stages replace the legacy asset statuses for monsters. Legacy consumers
 * (game testing catalog, release PR flow) keep reading `status`, which is now a
 * pure projection of the stage via `legacyStatusForStage`.
 *
 * Saving never advances a stage. "passed-test" requires a test record whose
 * configHash matches the monster's current settings; any later edit
 * invalidates it (see `applyConfigChange`).
 */
export const MONSTER_STAGES = Object.freeze([
  "draft",
  "preparing",
  "ready-to-test",
  "passed-test",
  "ready-to-publish",
  "published"
]);

/** Baseline scenarios; getRequiredMonsterTestScenarios adds configured actions and statuses. */
export const REQUIRED_TEST_SCENARIOS = Object.freeze(["idle", "walk", "hurt", "death"]);

export function getRequiredMonsterTestScenarios(config = {}) {
  const productionProfile = config.monsterProductionProfile || {};
  const profile = config.singleImageProfile || {};
  const behavior = productionProfile.behavior || config.monsterBehavior || config.behavior || {};
  const events = behavior.events || {};
  const configured = (id) => events[id]?.enabled !== false && Array.isArray(events[id]?.steps) && events[id].steps.length > 0;
  const hasMotionOverride = (state) => {
    const override = profile.stateMotionOverrides?.[state];
    return Boolean(override && typeof override === "object" && Object.keys(override).length > 0);
  };
  const stateEnabled = (state) => profile.states?.[state] !== false;
  const attacks = Array.isArray(behavior.attacks) ? behavior.attacks : null;
  const enabledAttacks = (attacks || []).filter((attack) => attack?.enabled !== false);
  const combatMode = String(config.combat?.mode || config.combat?.behavior || "").toLowerCase();
  // The runtime normalizer supplies its legacy primary melee attack only
  // when the behavior omits the attack list. An explicit empty list means the
  // monster has no configured attack and must not be forced through that test.
  const isAttacker = attacks
    ? enabledAttacks.length > 0 || configured("attack") || hasMotionOverride("attack")
    : ["melee", "projectile", "contact", "ranged"].includes(combatMode) || configured("attack") || hasMotionOverride("attack");
  const required = ["idle", "walk"];
  if (stateEnabled("spawn") && (configured("spawn") || hasMotionOverride("spawn"))) required.push("spawn");
  if (stateEnabled("run") && (configured("run") || hasMotionOverride("run"))) required.push("run");
  const jumpEnabled = stateEnabled("jump") && (profile.jump === true || configured("jump"));
  if (jumpEnabled) required.push("jump");
  if (jumpEnabled && stateEnabled("land") && (configured("land") || hasMotionOverride("land"))) required.push("land");
  if (isAttacker && stateEnabled("attack")) required.push("attack");
  const projectileAttachment = config.fxProfile?.profile?.projectileAttachment;
  const hasFxProjectileAttachment = Boolean(projectileAttachment?.assetId || projectileAttachment?.path || projectileAttachment?.key);
  const hasProjectileAttack = enabledAttacks.some((attack) => attack?.kind === "projectile") ||
    hasFxProjectileAttachment ||
    (combatMode === "projectile" && Boolean(config.combat?.projectile?.path));
  if (hasProjectileAttack) required.push("projectile");
  if (hasProjectileAttack && configured("projectile-impact")) required.push("projectile-impact");
  required.push("hurt");
  if (configured("hurt-heavy")) required.push("hurt-heavy");
  if (stateEnabled("explosion") && (configured("explosion") || hasMotionOverride("explosion"))) required.push("explosion");
  const statusScenarios = [
    ["burn", "status-burn"], ["freeze", "status-freeze"], ["poison", "status-poison"],
    ["electric-shock", "status-electric-shock"], ["stun-stars", "status-stun-stars"]
  ];
  for (const [state, eventId] of statusScenarios) {
    if (stateEnabled(state) && (configured(eventId) || hasMotionOverride(state))) required.push(eventId);
  }
  const monsterStatusEffects = config.monsterStatusEffects || productionProfile.monsterStatusEffects;
  const statusProfile = monsterStatusEffects
    ? createMonsterStatusEffectProfile(monsterStatusEffects)
    : null;
  for (const [effectId, binding] of Object.entries(statusProfile?.effects || {})) {
    if (binding?.enabled === true && typeof effectId === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(effectId) &&
      typeof binding.stateId === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(binding.stateId)) {
      required.push("status-effect-" + effectId);
    }
  }
  required.push("death");
  return Object.freeze([...new Set(required)]);
}

const TRANSITIONS = Object.freeze({
  draft: ["preparing"],
  preparing: ["draft", "ready-to-test"],
  "ready-to-test": ["preparing", "passed-test"],
  "passed-test": ["ready-to-test", "ready-to-publish"],
  "ready-to-publish": ["passed-test", "ready-to-test", "published"],
  published: []
});

const LEGACY_STATUS = Object.freeze({
  draft: "draft",
  preparing: "draft",
  "ready-to-test": "testing",
  "passed-test": "testing",
  "ready-to-publish": "approved",
  published: "published"
});

const FROM_LEGACY = Object.freeze({
  draft: "draft",
  testing: "ready-to-test",
  approved: "ready-to-test",
  published: "published"
});

export class MonsterLifecycleError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MonsterLifecycleError";
    this.code = code;
  }
}

export function isMonsterStage(value) {
  return MONSTER_STAGES.includes(value);
}

export function legacyStatusForStage(stage) {
  if (!isMonsterStage(stage)) throw new MonsterLifecycleError("UNKNOWN_STAGE", "Unknown monster stage: " + String(stage));
  return LEGACY_STATUS[stage];
}

/**
 * Safe migration of old records. Old "testing" and "approved" monsters never
 * passed a recorded arena test, so they are not migrated into "passed-test".
 * Unknown/archived statuses fall back to "draft"; archiving stays a separate flag.
 */
export function migrateLegacyStatusToStage(status) {
  return FROM_LEGACY[status] || "draft";
}

export function canTransition(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

/**
 * Canonical production configuration shared by save, readiness, test and release paths.
 * Keep this shape in one place so a passing test remains valid through approval and publish.
 */
export function createMonsterProductionConfig(asset = {}) {
  return {
    path: asset?.path,
    singleImageProfile: asset?.singleImageProfile || null,
    cutoutRigProfile: asset?.cutoutRigProfile || null,
    monsterProfile: asset?.monsterProfile || null,
    combat: asset?.combat || null,
    ...(asset?.atlasFormat ? {
      atlasFormat: asset.atlasFormat,
      atlasFrameConfig: asset.atlasFrameConfig || null,
      atlasAnimations: asset.atlasAnimations || {},
      atlasCombat: asset.atlasCombat || null,
      atlasAudioAssets: asset.atlasAudioAssets || {},
      atlasAudioCues: asset.atlasAudioCues || []
    } : {}),
    monsterBehavior: asset?.monsterProductionProfile?.behavior || asset?.monsterBehavior || {},
    monsterStatusEffects: asset?.monsterStatusEffects || null,
    stateAnimations: asset?.stateAnimations || {},
    fxProfile: asset?.fxProfile || null,
    effects: asset?.effects || [],
    effectAnchors: asset?.effectAnchors || null,
    projectileImpactAnchor: asset?.projectileImpactAnchor || null,
    flipX: Boolean(asset?.flipX)
  };
}

const KEYS_EXCLUDED_FROM_HASH = new Set(["updatedAt", "lifecycle", "testRecord", "releaseRequest"]);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (KEYS_EXCLUDED_FROM_HASH.has(key)) continue;
      const item = value[key];
      if (item === undefined || typeof item === "function") continue;
      out[key] = canonical(item);
    }
    return out;
  }
  return value;
}

/** cyrb53: fast, deterministic change-detection hash (not a security primitive). */
function cyrb53(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Stable hash of everything that affects in-game behaviour. */
export function computeMonsterConfigHash(config) {
  return cyrb53(JSON.stringify(canonical(config ?? null)));
}

export function createMonsterLifecycle(input = {}, { legacyStatus } = {}) {
  const source = input && typeof input === "object" ? input : {};
  const stage = isMonsterStage(source.stage)
    ? source.stage
    : migrateLegacyStatusToStage(legacyStatus);
  return Object.freeze({
    version: 1,
    stage,
    stageChangedAt: typeof source.stageChangedAt === "string" ? source.stageChangedAt : null,
    testRecord: source.testRecord && typeof source.testRecord === "object" ? source.testRecord : null,
    migratedFromLegacy: source.migratedFromLegacy === true || (!isMonsterStage(source.stage) && Boolean(legacyStatus))
  });
}

/**
 * Build a test record from real arena results.
 * results: { scenarioId: boolean | { ok: boolean } }. Missing required scenarios fail the record.
 */
export function createTestRecord({ config, results, now = new Date().toISOString() }) {
  const source = results && typeof results === "object" ? results : {};
  const requiredScenarios = getRequiredMonsterTestScenarios(config);
  const scenarios = requiredScenarios.map((id) => {
    const value = source[id];
    const ok = value === true || (value && typeof value === "object" && value.ok === true);
    return { id, ok };
  });
  return Object.freeze({
    configHash: computeMonsterConfigHash(config),
    testedAt: now,
    requiredScenarios,
    scenarios: Object.freeze(scenarios),
    passed: scenarios.every((entry) => entry.ok)
  });
}

export function isTestRecordValidFor(record, config) {
  return Boolean(
    record && record.passed === true &&
    getRequiredMonsterTestScenarios(config).every((id) => record.scenarios?.some((entry) => entry.id === id && entry.ok === true)) &&
    record.configHash === computeMonsterConfigHash(config)
  );
}

/**
 * Move a monster to another stage. `config` is the current behaviour config the
 * hash is computed from. Throws MonsterLifecycleError when the move is not allowed.
 */
export function transitionMonsterStage(lifecycle, to, { config, now = new Date().toISOString() } = {}) {
  const current = createMonsterLifecycle(lifecycle);
  if (!isMonsterStage(to)) throw new MonsterLifecycleError("UNKNOWN_STAGE", "Unknown target stage: " + String(to));
  if (!canTransition(current.stage, to)) {
    throw new MonsterLifecycleError("TRANSITION_NOT_ALLOWED", "Cannot move from " + current.stage + " to " + to + ".");
  }
  if ((to === "passed-test" || to === "ready-to-publish") && !isTestRecordValidFor(current.testRecord, config)) {
    throw new MonsterLifecycleError("TEST_RECORD_REQUIRED", "A passing arena test matching the current settings is required.");
  }
  return Object.freeze({ ...current, stage: to, stageChangedAt: now, migratedFromLegacy: false });
}

/**
 * Call after any save that changes behaviour settings. Past "preparing" the
 * monster falls back to "ready-to-test" if its test record no longer matches.
 * Published monsters are never silently modified here.
 */
export function applyConfigChange(lifecycle, config, { now = new Date().toISOString() } = {}) {
  const current = createMonsterLifecycle(lifecycle);
  if (current.stage === "published" || current.stage === "draft" || current.stage === "preparing" || current.stage === "ready-to-test") {
    return current;
  }
  if (isTestRecordValidFor(current.testRecord, config)) return current;
  return Object.freeze({ ...current, stage: "ready-to-test", stageChangedAt: now, testRecord: null });
}

export function attachTestRecord(lifecycle, record) {
  const current = createMonsterLifecycle(lifecycle);
  return Object.freeze({ ...current, testRecord: record });
}
