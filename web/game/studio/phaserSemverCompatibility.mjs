const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export const PHASER_COMPATIBILITY_POLICY = Object.freeze({
  major: 3,
  minimumMinor: 90,
  minimumPatch: 0,
  description: "Accept Phaser 3.x releases with minor >= 90. Patch releases are compatible within the declared minor line; later 3.x minor releases remain compatible unless a future contract declares otherwise."
});

export function parseSupportedSemver(value) {
  if (typeof value !== "string") return { valid: false, reason: "Version declaration is missing.", version: null };
  const match = SEMVER.exec(value.trim());
  if (!match) return { valid: false, reason: "Version must be a SemVer string in major.minor.patch form.", version: null };
  return {
    valid: true,
    reason: null,
    version: { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
  };
}

export function isCompatiblePhaserVersion(value) {
  const parsed = parseSupportedSemver(value);
  if (!parsed.valid) return { compatible: false, reason: parsed.reason, version: null };
  const { major, minor, patch } = parsed.version;
  if (major !== PHASER_COMPATIBILITY_POLICY.major) {
    return { compatible: false, reason: "Incompatible Phaser major version.", version: parsed.version };
  }
  if (minor < PHASER_COMPATIBILITY_POLICY.minimumMinor) {
    return { compatible: false, reason: "Phaser minor version predates the supported compatibility floor.", version: parsed.version };
  }
  if (!Number.isInteger(patch) || patch < PHASER_COMPATIBILITY_POLICY.minimumPatch) {
    return { compatible: false, reason: "Invalid Phaser patch version.", version: parsed.version };
  }
  return { compatible: true, reason: null, version: parsed.version };
}
