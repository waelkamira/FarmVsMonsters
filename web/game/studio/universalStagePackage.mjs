import { validateStageEncounterConfig } from "./stageEncounterConfig.mjs";

function assertKnownFields(value, allowed, path) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      const error = new TypeError("Unknown field at " + path + "." + key + ".");
      error.code = "UNKNOWN_FIELD";
      error.path = path + "." + key;
      throw error;
    }
  }
}

export function validateUniversalStagePackage(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Universal stage package must be a JSON object.");
  assertKnownFields(input, ["packageFormat", "packageVersion", "schemaVersion", "metadata", "stage"], "stagePackage");
  if (input.packageFormat !== "fvm-universal-stage-package" || input.packageVersion !== 1 || input.schemaVersion !== "1.0") throw new TypeError("Unsupported universal stage package or schema version.");
  if (!input.metadata || typeof input.metadata !== "object" || Array.isArray(input.metadata) || !String(input.metadata.id || "").trim()) throw new TypeError("Stage package metadata.id is required.");
  assertKnownFields(input.metadata, ["id", "name"], "metadata");
  const config = validateStageEncounterConfig(input.stage);
  return {
    packageFormat: "fvm-universal-stage-package",
    packageVersion: 1,
    schemaVersion: "1.0",
    metadata: { id: String(input.metadata.id).trim().slice(0, 64), name: String(input.metadata.name || input.metadata.id).trim().slice(0, 80) },
    stage: config
  };
}
