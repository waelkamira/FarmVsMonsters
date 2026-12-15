const CHARACTER_PREFIXES = Object.freeze({ plant: "p", monster: "m" });
const KNOWN_FILE_EXTENSION = /\\.(?:png|webp|jpe?g|gif|json|ogg|mp3|wav|m4a)$/i;

function identityError(code, message, details = {}) {
  const error = new TypeError(message);
  error.code = code;
  Object.assign(error, details);
  return error;
}

/**
 * Produces a comparison key, not a display name or storage filename.
 * Separators and case are ignored so M004, m-004, m 004 and m004.png
 * cannot become separate identities.
 */
export function normalizeStudioIdentity(value) {
  return String(value ?? "")
    .trim()
    .replace(KNOWN_FILE_EXTENSION, "")
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function addRecordIdentity(record, output) {
  if (typeof record === "string" || typeof record === "number") {
    output.push(String(record));
    return;
  }
  if (!record || typeof record !== "object") return;
  if (record.id != null) output.push(String(record.id));
  for (const value of [
    ...(Array.isArray(record.aliases) ? record.aliases : []),
    ...(Array.isArray(record.legacyIds) ? record.legacyIds : []),
    ...(Array.isArray(record.identity?.aliases) ? record.identity.aliases : [])
  ]) output.push(String(value));
  for (const version of Array.isArray(record.versions) ? record.versions : []) {
    if (version?.id != null) output.push(String(version.id));
  }
}

export function collectStudioIdentityKeys({
  assets = [],
  deletedAssetIds = [],
  additionalIds = []
} = {}) {
  const values = [];
  for (const record of assets) addRecordIdentity(record, values);
  for (const record of deletedAssetIds) addRecordIdentity(record, values);
  for (const record of additionalIds) addRecordIdentity(record, values);
  return new Set(values.map(normalizeStudioIdentity).filter(Boolean));
}

export function assertStudioIdentityAvailable(candidate, sources = {}, { ignoreId = null } = {}) {
  const key = normalizeStudioIdentity(candidate);
  if (!key) {
    throw identityError("INVALID_STUDIO_ASSET_ID", "A non-empty Studio asset identity is required.");
  }
  const ignoredKey = ignoreId == null ? null : normalizeStudioIdentity(ignoreId);
  const occupied = collectStudioIdentityKeys(sources);
  if (occupied.has(key) && key !== ignoredKey) {
    throw identityError(
      "STUDIO_ASSET_ID_COLLISION",
      'The Studio asset identity "' + String(candidate) + '" is already reserved.',
      { candidate: String(candidate), normalizedId: key }
    );
  }
  return key;
}

/**
 * Allocates the next monotonically increasing character ID for the selected
 * library. The occupied set is global: plant, monster, projectile, audio,
 * archived records, legacy aliases, and deletion tombstones all reserve IDs.
 */
export function createStudioCharacterIdentity(type, sources = {}) {
  const prefix = CHARACTER_PREFIXES[type];
  if (!prefix) {
    throw identityError("UNSUPPORTED_CHARACTER_TYPE", 'Unsupported character type "' + String(type) + '".');
  }

  const occupied = collectStudioIdentityKeys(sources);
  let highestSequence = 0;
  for (const key of occupied) {
    const match = key.match(new RegExp("^" + prefix + "([0-9]+)$"));
    if (match) highestSequence = Math.max(highestSequence, Number(match[1]));
  }

  let sequence = highestSequence + 1;
  while (sequence <= Number.MAX_SAFE_INTEGER) {
    const id = prefix + String(sequence).padStart(3, "0");
    if (!occupied.has(normalizeStudioIdentity(id))) {
      return Object.freeze({ id, type, prefix, sequence });
    }
    sequence += 1;
  }

  throw identityError("STUDIO_ASSET_ID_SPACE_EXHAUSTED", "No available character identity remains for this type.");
}
