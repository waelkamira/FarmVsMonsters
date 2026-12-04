export const STUDIO_WRITE_UNVERIFIED = "STUDIO_WRITE_UNVERIFIED";

export function stageEncounterWriteError(error) {
  if (error?.code === "STUDIO_WRITE_CONFLICT") {
    return {
      status: 409,
      body: { error: "The stage settings changed while saving. Reload them and try again.", code: "STUDIO_WRITE_CONFLICT" }
    };
  }
  if (error?.code === STUDIO_WRITE_UNVERIFIED) {
    return {
      status: 503,
      body: {
        error: "The GitHub save result could not be verified. Reload the remote stage settings before retrying.",
        code: STUDIO_WRITE_UNVERIFIED,
        verificationRequired: true,
        retryable: false
      }
    };
  }
  return {
    status: 502,
    body: { error: "Could not synchronize stage settings to the Studio source branch.", code: "STAGE_SYNC_FAILED" }
  };
}

function verificationError(message, cause) {
  return Object.assign(
    new Error(message || "The remote save result could not be verified. Reload remote stage settings before retrying."),
    { code: STUDIO_WRITE_UNVERIFIED, cause }
  );
}

export async function requestStageEncounterSave(config, sha, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl("/api/studio/stage-encounters", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ config, sha })
    });
  } catch (error) {
    throw verificationError(undefined, error);
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    if (response.ok || response.status >= 500) throw verificationError(undefined, error);
    data = {};
  }

  if (response.ok) {
    if (!data || typeof data.sha !== "string" || !data.config || typeof data.config !== "object") {
      throw verificationError();
    }
    return data;
  }

  const message = data?.error || data?.message || "Could not save stage settings.";
  if (data?.code === STUDIO_WRITE_UNVERIFIED || (!data?.code && response.status >= 500)) {
    throw verificationError(message);
  }
  throw Object.assign(new Error(message), { code: data?.code || "STAGE_SAVE_FAILED", status: response.status });
}

function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function reconcileUnverifiedStageSave(remote, draft) {
  if (!remote || typeof remote.sha !== "string" || !remote.stages || !draft?.stages) {
    throw new TypeError("Remote stage settings could not be reconciled.");
  }
  const remoteConfig = { version: remote.version, stages: remote.stages };
  const draftConfig = { version: draft.version, stages: draft.stages };
  const matches = stableJson(remoteConfig) === stableJson(draftConfig);
  return {
    matches,
    config: matches ? remote : draft,
    sha: remote.sha
  };
}
