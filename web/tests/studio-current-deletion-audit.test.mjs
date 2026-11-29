import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { planDeletion } from "../game/studio/assetDeletion.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(await readFile(path.join(projectRoot, "game/data/studioAssetRegistry.json"), "utf8"));

test("temporary audit: report dependency blockers for every current Studio plant and monster", async () => {
  const assets = (registry.assets || []).filter(asset => asset.type === "plant" || asset.type === "monster");
  assert.ok(assets.length > 0, "expected current Studio plant/monster assets");
  for (const asset of assets) {
    const plan = await planDeletion(asset.id, { projectRoot, mode: "local-draft" });
    console.log("STUDIO_DELETE_AUDIT " + JSON.stringify({
      id: asset.id, type: asset.type, status: asset.status, canDelete: plan.canDelete,
      blockers: plan.blockers, filesToDelete: plan.filesToDelete,
      sharedFilesToKeep: plan.sharedFilesToKeep,
      affectedStages: plan.affectedStages,
      codeReferences: plan.codeReferences,
      blockingDataReferences: plan.blockingDataReferences,
      unresolvedDependencies: plan.unresolvedDependencies
    }));
    assert.equal(plan.entity?.id, asset.id);
  }
});
