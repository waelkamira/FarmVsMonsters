import { isDeepStrictEqual } from "node:util";

export const PRODUCER_OWNED_RECORD_FIELDS = Object.freeze(["externalId", "type"]);

export const SHARED_RECORD_FIELDS = Object.freeze([
  "name", "filename", "path", "rows", "columns", "frameCount", "spriteSheet",
  "universalPackage"
]);

const MERGED_RECORD_FIELDS = Object.freeze([
  ...PRODUCER_OWNED_RECORD_FIELDS,
  ...SHARED_RECORD_FIELDS
]);

export const STUDIO_OWNED_RECORD_FIELDS = Object.freeze([
  "combat", "animationProfile", "stateAnimations", "animationStates",
  "rigProfile", "cutoutRigProfile", "fxProfile", "monsterProfile",
  "monsterBehavior", "monsterProductionProfile", "monsterStatusEffects",
  "effects", "effectAnchors", "projectileImpactAnchor", "pvzRigProfile",
  "pvzEffectsProfile", "singleImageProfile", "flipX", "dependencies",
  "status", "releaseRequest", "publishedAt", "testingAt", "archivedAt",
  "restoredFromVersion", "createdAt", "updatedAt", "revision", "versions"
]);

const MISSING = Symbol("missing-record-field");
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const clone = (value) => value === MISSING ? MISSING : value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const same = (left, right) => left === MISSING || right === MISSING
  ? left === right
  : isDeepStrictEqual(left, right);

function mergeThreeWay(base, current, incoming, field, conflicts) {
  if (same(current, base)) return clone(incoming);
  if (same(incoming, base)) return clone(current);
  if (same(current, incoming)) return clone(current);

  if (isObject(base) && isObject(current) && isObject(incoming)) {
    const merged = {};
    const keys = new Set([...Object.keys(base), ...Object.keys(current), ...Object.keys(incoming)]);
    for (const key of keys) {
      const value = mergeThreeWay(
        Object.hasOwn(base, key) ? base[key] : MISSING,
        Object.hasOwn(current, key) ? current[key] : MISSING,
        Object.hasOwn(incoming, key) ? incoming[key] : MISSING,
        field ? field + "." + key : key,
        conflicts
      );
      if (value !== MISSING) merged[key] = value;
    }
    return merged;
  }

  conflicts.push({ field, reason: "both_changed" });
  return clone(current);
}

function createFieldMeta(producerBaseline, previous = null) {
  const owners = {
    ...(previous?.owners && typeof previous.owners === "object" ? previous.owners : {}),
    id: "identity",
    ...Object.fromEntries(PRODUCER_OWNED_RECORD_FIELDS.map((field) => [field, "producer"])),
    ...Object.fromEntries(SHARED_RECORD_FIELDS.map((field) => [field, "shared"])),
    ...Object.fromEntries(STUDIO_OWNED_RECORD_FIELDS.map((field) => [field, "studio"])),
    "universalPackage.manifest.components": "shared"
  };
  return {
    version: 1,
    owners,
    producerBaseline: clone(producerBaseline)
  };
}

/**
 * Three-way merge for package reimports.
 *
 * producerBaseline is the last package value accepted by Studio. If Studio
 * changed a field while the producer left it alone, the Studio value wins.
 * If both changed the same leaf, the merge is rejected and nothing is saved.
 */
export function mergeRecord(existing, incoming) {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    throw new TypeError("Incoming package record must be an object.");
  }

  const producerBaseline = Object.fromEntries(
    MERGED_RECORD_FIELDS
      .filter((field) => Object.hasOwn(incoming, field))
      .map((field) => [field, clone(incoming[field])])
  );

  if (!existing) {
    return {
      ok: true,
      conflicts: [],
      record: {
        ...clone(incoming),
        fieldMeta: createFieldMeta(producerBaseline)
      }
    };
  }

  if (existing.id !== incoming.id) {
    return {
      ok: false,
      conflicts: [{ field: "id", reason: "identity_mismatch" }]
    };
  }

  const priorBaseline = existing.fieldMeta?.version === 1 &&
    existing.fieldMeta.producerBaseline &&
    typeof existing.fieldMeta.producerBaseline === "object"
    ? existing.fieldMeta.producerBaseline
    : null;
  const merged = { ...clone(existing) };
  const conflicts = [];

  for (const field of MERGED_RECORD_FIELDS) {
    if (!Object.hasOwn(incoming, field)) continue;
    const current = Object.hasOwn(existing, field) ? existing[field] : MISSING;
    const next = incoming[field];
    let value;

    if (priorBaseline && Object.hasOwn(priorBaseline, field)) {
      value = mergeThreeWay(priorBaseline[field], current, next, field, conflicts);
    } else if (current === MISSING || next === undefined || same(current, next)) {
      // Old records without fieldMeta are accepted only when the replacement
      // does not overwrite a value that Studio may have authored.
      value = current === MISSING ? clone(next) : clone(current);
    } else {
      conflicts.push({ field, reason: "baseline_missing" });
      value = clone(current);
    }

    if (value === MISSING) delete merged[field];
    else merged[field] = value;
  }

  if (conflicts.length) return { ok: false, conflicts };

  merged.fieldMeta = createFieldMeta(producerBaseline, existing.fieldMeta);
  return { ok: true, conflicts: [], record: merged };
}
