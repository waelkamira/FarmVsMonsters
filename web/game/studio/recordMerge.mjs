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
  "rigProfile", "cutoutRigProfile", "fxProfile", "monsterProfile", "plantTestProfile",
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

function summarize(value) {
  if (value === MISSING) return "(missing)";
  let serialized;
  try { serialized = JSON.stringify(value); } catch { return "(unavailable)"; }
  if (serialized === undefined) return "(undefined)";
  return serialized.length > 700 ? serialized.slice(0, 700) + "…" : serialized;
}

function mergeThreeWay(base, current, incoming, field, conflicts, resolutions, usedResolutions) {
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
        conflicts,
        resolutions,
        usedResolutions
      );
      if (value !== MISSING) merged[key] = value;
    }
    return merged;
  }

  const choice = resolutions[field];
  if (choice === "studio") {
    usedResolutions.add(field);
    return clone(current);
  }
  if (choice === "producer") {
    usedResolutions.add(field);
    return clone(incoming);
  }
  conflicts.push({
    field,
    reason: "both_changed",
    studioValue: summarize(current),
    packageValue: summarize(incoming)
  });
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
 * If both changed the same leaf, the caller must provide an explicit choice.
 */
export function mergeRecord(existing, incoming, resolutions = {}) {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    throw new TypeError("Incoming package record must be an object.");
  }
  if (!isObject(resolutions) || Object.keys(resolutions).length > 128 ||
      Object.entries(resolutions).some(([field, choice]) => !field.trim() || field.length > 512 || !["studio", "producer"].includes(choice))) {
    return { ok: false, code: "INVALID_CONFLICT_RESOLUTION", conflicts: [] };
  }
  const usedResolutions = new Set();

  const producerBaseline = Object.fromEntries(
    MERGED_RECORD_FIELDS
      .filter((field) => Object.hasOwn(incoming, field))
      .map((field) => [field, clone(incoming[field])])
  );

  if (!existing) {
    if (Object.keys(resolutions).length) {
      return { ok: false, code: "STUDIO_CONFLICT_STALE", conflicts: Object.keys(resolutions).map((field) => ({ field, reason: "stale_resolution" })) };
    }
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
      value = mergeThreeWay(priorBaseline[field], current, next, field, conflicts, resolutions, usedResolutions);
    } else if (current === MISSING || next === undefined || same(current, next)) {
      // Old records without fieldMeta are accepted only when the replacement
      // does not overwrite a value that Studio may have authored.
      value = current === MISSING ? clone(next) : clone(current);
    } else {
      const choice = resolutions[field];
      if (choice === "studio") {
        usedResolutions.add(field);
        value = clone(current);
      } else if (choice === "producer") {
        usedResolutions.add(field);
        value = clone(next);
      } else {
        conflicts.push({
          field,
          reason: "baseline_missing",
          studioValue: summarize(current),
          packageValue: summarize(next)
        });
        value = clone(current);
      }
    }

    if (value === MISSING) delete merged[field];
    else merged[field] = value;
  }

  const staleResolutions = Object.keys(resolutions).filter((field) => !usedResolutions.has(field));
  if (staleResolutions.length) {
    return {
      ok: false,
      code: "STUDIO_CONFLICT_STALE",
      conflicts: staleResolutions.map((field) => ({ field, reason: "stale_resolution" }))
    };
  }
  if (conflicts.length) return { ok: false, code: "STUDIO_WRITE_CONFLICT", conflicts };

  merged.fieldMeta = createFieldMeta(producerBaseline, existing.fieldMeta);
  return { ok: true, conflicts: [], record: merged };
}
