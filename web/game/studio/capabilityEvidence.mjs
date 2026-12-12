/**
 * Evidence guard for the capability registry (spec T1.1 acceptance 4, section 4).
 *
 * A capability may not hold a status above `declared` unless the evidence for
 * every earlier step exists:
 *   validated   -> validatedBy
 *   implemented -> validatedBy + implementedBy
 *   verified    -> validatedBy + implementedBy + conformanceTest
 *
 * An evidence value is a package-root-relative path string (an optional
 * `#test name` fragment is allowed), or an object with a string `path` and an
 * optional string `test`. This representation is provisional: the spec names
 * the three evidence fields but not their shape.
 *
 * The guard checks that each referenced file exists and that conformance tests
 * are discoverable by the CI command (`node --test tests/*.test.mjs`). It does
 * NOT run them; CI does that.
 */
export const CAPABILITY_STATUS_ORDER = Object.freeze(["declared", "validated", "implemented", "verified"]);

export const REQUIRED_EVIDENCE_BY_STATUS = Object.freeze({
  declared: Object.freeze([]),
  validated: Object.freeze(["validatedBy"]),
  implemented: Object.freeze(["validatedBy", "implementedBy"]),
  verified: Object.freeze(["validatedBy", "implementedBy", "conformanceTest"])
});

const CONFORMANCE_TEST_PATH = /^tests\/[A-Za-z0-9._-]+\.test\.mjs$/;

function evidencePath(value) {
  if (typeof value === "string") return value.split("#")[0];
  if (value && typeof value === "object" && !Array.isArray(value) && typeof value.path === "string") return value.path;
  return null;
}

function isSafeRelativePath(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    !value.startsWith("/") && !value.includes("\\") && !value.includes("\0") &&
    !/^[A-Za-z]:/.test(value) && value.split("/").every((part) => part && part !== "." && part !== "..");
}

/**
 * @param {{ policy?: { statusOrder?: string[] }, capabilities?: object[] }} registry
 * @param {{ fileExists: (relativePath: string) => boolean }} options
 * @returns {{ ok: boolean, problems: { id: string|null, code: string, field?: string, message: string }[] }}
 */
export function validateCapabilityEvidence(registry, { fileExists } = {}) {
  if (typeof fileExists !== "function") throw new TypeError("validateCapabilityEvidence requires a fileExists function.");
  const problems = [];
  const add = (id, code, message, field) => problems.push({ id, code, ...(field ? { field } : {}), message });

  const declaredOrder = registry?.policy?.statusOrder;
  if (!Array.isArray(declaredOrder) || declaredOrder.join(",") !== CAPABILITY_STATUS_ORDER.join(",")) {
    add(null, "CAPABILITY_STATUS_ORDER_MISMATCH", "Registry policy.statusOrder must be " + CAPABILITY_STATUS_ORDER.join(" → ") + ".");
  }
  if (!Array.isArray(registry?.capabilities)) {
    add(null, "CAPABILITY_REGISTRY_INVALID", "Registry has no capabilities array.");
    return { ok: false, problems };
  }

  for (const capability of registry.capabilities) {
    const id = typeof capability?.id === "string" ? capability.id : null;
    const status = capability?.status;
    if (!CAPABILITY_STATUS_ORDER.includes(status)) {
      add(id, "CAPABILITY_UNKNOWN_STATUS", "Unknown capability status: " + String(status) + ".", "status");
      continue;
    }
    for (const field of REQUIRED_EVIDENCE_BY_STATUS[status]) {
      const value = capability[field];
      if (value == null || value === "") {
        add(id, "CAPABILITY_EVIDENCE_MISSING", "Status " + status + " requires " + field + " evidence.", field);
        continue;
      }
      const relative = evidencePath(value);
      if (!isSafeRelativePath(relative)) {
        add(id, "CAPABILITY_EVIDENCE_INVALID", field + " must be a safe package-root-relative path.", field);
        continue;
      }
      if (!fileExists(relative)) {
        add(id, "CAPABILITY_EVIDENCE_NOT_FOUND", field + " references a file that does not exist: " + relative, field);
        continue;
      }
      if (field === "conformanceTest" && !CONFORMANCE_TEST_PATH.test(relative)) {
        add(id, "CAPABILITY_CONFORMANCE_NOT_DISCOVERABLE", "conformanceTest must be tests/<name>.test.mjs so `node --test tests/*.test.mjs` discovers it.", field);
      }
    }
  }
  return { ok: problems.length === 0, problems };
}
