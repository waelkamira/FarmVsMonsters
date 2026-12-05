import { access } from "node:fs/promises";
import path from "node:path";
import { collectStudioAssetFilePaths } from "./assetReadiness.mjs";

export async function auditStudioStoredFiles(assets, {
  driver,
  cwd = process.cwd(),
  token,
  repository = "waelkamira/FarmVsMonsters",
  branch = "studio/assets",
  fetchImpl = fetch
} = {}) {
  const paths = collectStudioAssetFilePaths(assets);
  const statuses = Object.create(null);

  if (driver === "github") {
    if (!token) throw new Error("STUDIO_GITHUB_TOKEN is required for the stored-file audit.");
    const url = "https://api.github.com/repos/" + repository + "/git/trees/" + encodeURIComponent(branch) + "?recursive=1";
    const response = await fetchImpl(url, {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      cache: "no-store"
    });
    if (!response.ok) throw new Error("Stored-file audit failed (" + response.status + ").");
    const tree = await response.json();
    if (tree.truncated || !Array.isArray(tree.tree)) {
      for (const assetPath of paths) statuses[assetPath] = "unknown";
      return statuses;
    }
    const files = new Set(tree.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path));
    for (const assetPath of paths) {
      statuses[assetPath] = files.has("web/public" + decodeURIComponent(assetPath)) ? "present" : "missing";
    }
    return statuses;
  }

  if (driver !== "local") throw new TypeError("Unsupported Studio storage driver for stored-file audit.");
  for (const assetPath of paths) {
    try {
      await access(path.join(cwd, "public", decodeURIComponent(assetPath.slice(1))));
      statuses[assetPath] = "present";
    } catch (error) {
      statuses[assetPath] = error.code === "ENOENT" ? "missing" : "unknown";
    }
  }
  return statuses;
}
