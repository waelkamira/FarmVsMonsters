import { validateStageEncounterConfig } from "./stageEncounterConfig.mjs";

const headers = token => ({
  Authorization: "Bearer " + token,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28"
});

export function stageEncounterGitHubUrl(repository, branch) {
  const repo = typeof repository === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)
    ? repository
    : "waelkamira/FarmVsMonsters";
  if (typeof branch !== "string" || !/^[A-Za-z0-9._/-]{1,200}$/.test(branch) || branch === "main") {
    throw new TypeError("Invalid Studio source branch.");
  }
  return "https://api.github.com/repos/" + repo + "/contents/web/game/data/stageEncounterConfig.json";
}

export async function readStageEncounterGitHub({ token, repository, branch, fetchImpl = fetch }) {
  if (typeof token !== "string" || !token) throw new Error("STUDIO_GITHUB_TOKEN is required.");
  const url = stageEncounterGitHubUrl(repository, branch);
  const response = await fetchImpl(url + "?ref=" + encodeURIComponent(branch), {
    headers: headers(token),
    cache: "no-store"
  });
  if (response.status === 404) throw new Error("Stage configuration not found on the Studio source branch.");
  if (!response.ok) throw new Error("GitHub read failed (" + response.status + ").");
  const data = await response.json();
  let raw;
  try {
    raw = JSON.parse(Buffer.from(data.content || "", "base64").toString("utf8"));
  } catch {
    throw new Error("Stage configuration on the Studio source branch is malformed.");
  }
  const config = validateStageEncounterConfig(raw);
  if (!data.sha) throw new Error("GitHub did not return a stage configuration SHA.");
  return { config, sha: data.sha };
}

export async function writeStageEncounterGitHub({ token, repository, branch, expectedSha, config, fetchImpl = fetch }) {
  if (typeof token !== "string" || !token) throw new Error("STUDIO_GITHUB_TOKEN is required.");
  if (typeof expectedSha !== "string" || !/^[a-f0-9]{40,64}$/i.test(expectedSha)) {
    throw Object.assign(new Error("The stage settings version is missing or stale."), { code: "STUDIO_WRITE_CONFLICT" });
  }
  const normalized = validateStageEncounterConfig(config);
  const url = stageEncounterGitHubUrl(repository, branch);
  const current = await readStageEncounterGitHub({ token, repository, branch, fetchImpl });
  if (expectedSha !== current.sha) {
    throw Object.assign(new Error("The stage settings changed while saving."), { code: "STUDIO_WRITE_CONFLICT" });
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: "PUT",
        headers: { ...headers(token), "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          message: "studio: update stage encounter configuration",
          content: Buffer.from(JSON.stringify(normalized, null, 2) + "\n", "utf8").toString("base64"),
          sha: expectedSha,
          branch
        })
      });
    } catch (error) {
      if (attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        continue;
      }
      throw error;
    }
    if (response.status === 409 || response.status === 422) {
      throw Object.assign(new Error("The stage settings changed while saving."), { code: "STUDIO_WRITE_CONFLICT" });
    }
    if (response.status === 429 || response.status >= 500) {
      if (attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        continue;
      }
    }
    if (!response.ok) throw new Error("GitHub stage configuration write failed (" + response.status + ").");
    const data = await response.json();
    return { sha: data.content?.sha || expectedSha, commitSha: data.commit?.sha || null };
  }
  throw new Error("GitHub stage configuration write failed after retries.");
}
