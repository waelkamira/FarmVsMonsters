import { validateStageEncounterConfig } from "./stageEncounterConfig.mjs";

export function validateUniversalStagePackage(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Universal stage package must be a JSON object.");
  if (input.packageFormat !== "fvm-universal-stage-package" || input.packageVersion !== 1 || input.schemaVersion !== "1.0") throw new TypeError("Unsupported universal stage package or schema version.");
  if (!input.metadata || typeof input.metadata !== "object" || !String(input.metadata.id || "").trim()) throw new TypeError("Stage package metadata.id is required.");
  const config = validateStageEncounterConfig(input.stage);
  return {
    packageFormat: "fvm-universal-stage-package",
    packageVersion: 1,
    schemaVersion: "1.0",
    metadata: { id: String(input.metadata.id).trim().slice(0, 64), name: String(input.metadata.name || input.metadata.id).trim().slice(0, 80) },
    stage: config
  };
}
