import { validateStageEncounterConfig } from "./stageEncounterConfig.mjs";
import { isDeepStrictEqual } from "node:util";

const STAGE_CONFIG_PATH = "web/game/data/stageEncounterConfig.json";
const DEFAULT_STUDIO_SOURCE_BRANCH = "studio/assets";

const headers = token => ({
  Authorization: "Bearer " + token,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28"
});

function normalizeBranchReference(value) {
  if (typeof value !== "string") throw new TypeError("Invalid Studio source branch.");
  let branch = value.trim();
  if (branch.startsWith("refs/heads/")) branch = branch.slice("refs/heads/".length);
  if (
    !branch ||
    branch.startsWith("refs/") ||
    !/^[A-Za-z0-9._/-]{1,200}$/.test(branch) ||
    branch.includes("..") ||
    branch.includes("//") ||
    branch.endsWith("/") ||
    branch.endsWith(".") ||
    branch.split("/").some(part => !part || part === "." || part === ".." || part.startsWith(".") || part.endsWith(".lock"))
  ) {
    throw new TypeError("Invalid Studio source branch.");
  }
  return branch;
}

export function normalizeStudioSourceBranch(branch) {
  const configuredBranch = normalizeBranchReference(
    process.env.STUDIO_GITHUB_BRANCH || DEFAULT_STUDIO_SOURCE_BRANCH
  );
  const normalizedBranch = normalizeBranchReference(branch);
  if (configuredBranch === "main" || normalizedBranch === "main" || normalizedBranch !== configuredBranch) {
    throw new TypeError("Invalid Studio source branch.");
  }
  return normalizedBranch;
}

export function stageEncounterGitHubUrl(repository, branch) {
  const repo = typeof repository === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)
    ? repository
    : "waelkamira/FarmVsMonsters";
  normalizeStudioSourceBranch(branch);
  return "https://api.github.com/repos/" + repo + "/contents/" + STAGE_CONFIG_PATH;
}

export async function readStageEncounterGitHub({ token, repository, branch, fetchImpl = fetch }) {
  if (typeof token !== "string" || !token) throw new Error("STUDIO_GITHUB_TOKEN is required.");
  const sourceBranch = normalizeStudioSourceBranch(branch);
  const url = stageEncounterGitHubUrl(repository, branch);
  const response = await fetchImpl(url + "?ref=" + encodeURIComponent(sourceBranch), {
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

async function readLatestStageConfigCommitSha({ token, repository, branch, fetchImpl }) {
  const repo = typeof repository === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)
    ? repository
    : "waelkamira/FarmVsMonsters";
  const url = "https://api.github.com/repos/" + repo + "/commits?path=" +
    encodeURIComponent(STAGE_CONFIG_PATH) + "&sha=" + encodeURIComponent(branch) + "&per_page=1";
  const response = await fetchImpl(url, { headers: headers(token), cache: "no-store" });
  if (!response.ok) throw new Error("GitHub commit lookup failed (" + response.status + ").");
  const commits = await response.json();
  return Array.isArray(commits) && typeof commits[0]?.sha === "string" ? commits[0].sha : null;
}

export async function writeStageEncounterGitHub({ token, repository, branch, expectedSha, config, fetchImpl = fetch }) {
  if (typeof token !== "string" || !token) throw new Error("STUDIO_GITHUB_TOKEN is required.");
  if (typeof expectedSha !== "string" || !/^[a-f0-9]{40,64}$/i.test(expectedSha)) {
    throw Object.assign(new Error("The stage settings version is missing or stale."), { code: "STUDIO_WRITE_CONFLICT" });
  }
  const sourceBranch = normalizeStudioSourceBranch(branch);
  const normalized = validateStageEncounterConfig(config);
  const url = stageEncounterGitHubUrl(repository, sourceBranch);
  const current = await readStageEncounterGitHub({ token, repository, branch: sourceBranch, fetchImpl });
  if (expectedSha !== current.sha) {
    throw Object.assign(new Error("The stage settings changed while saving."), { code: "STUDIO_WRITE_CONFLICT" });
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    let ambiguousError;
    try {
      response = await fetchImpl(url, {
        method: "PUT",
        headers: { ...headers(token), "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          message: "studio: update stage encounter configuration",
          content: Buffer.from(JSON.stringify(normalized, null, 2) + "\n", "utf8").toString("base64"),
          sha: expectedSha,
          branch: sourceBranch
        })
      });
    } catch (error) {
      ambiguousError = error;
    }
    if (response) {
      if (response.status === 409 || response.status === 422) {
        throw Object.assign(new Error("The stage settings changed while saving."), { code: "STUDIO_WRITE_CONFLICT" });
      }
      if (response.status === 429 || response.status >= 500) {
        ambiguousError = new Error("GitHub stage configuration write returned " + response.status + ".");
      } else if (!response.ok) {
        throw new Error("GitHub stage configuration write failed (" + response.status + ").");
      } else {
        try {
          const data = await response.json();
          if (typeof data.content?.sha === "string" && data.content.sha) {
            const commitSha = data.commit?.sha || null;
            return { config: normalized, sha: data.content.sha, commitSha, commitInfoUnavailable: !commitSha };
          }
          ambiguousError = new Error("GitHub did not return the saved stage configuration SHA.");
        } catch (error) {
          ambiguousError = error;
        }
      }
    }
    if (!ambiguousError) throw new Error("GitHub stage configuration write failed.");

    let remote;
    try {
      remote = await readStageEncounterGitHub({ token, repository, branch: sourceBranch, fetchImpl });
    } catch (error) {
      throw Object.assign(
        new Error("The GitHub save result is unknown and could not be verified. Reload the stage settings before retrying."),
        { code: "STUDIO_WRITE_UNVERIFIED", cause: error }
      );
    }
    if (isDeepStrictEqual(remote.config, normalized)) {
      let commitSha = null;
      let commitInfoUnavailable = false;
      try {
        commitSha = await readLatestStageConfigCommitSha({
          token, repository, branch: sourceBranch, fetchImpl
        });
      } catch {
        commitInfoUnavailable = true;
      }
      return {
        config: remote.config,
        sha: remote.sha,
        commitSha,
        commitInfoUnavailable: commitInfoUnavailable || !commitSha
      };
    }
    if (remote.sha !== expectedSha) {
      throw Object.assign(new Error("The stage settings changed while saving."), { code: "STUDIO_WRITE_CONFLICT" });
    }
    if (attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
      continue;
    }
    throw ambiguousError;
  }
  throw new Error("GitHub stage configuration write failed after retries.");
}
