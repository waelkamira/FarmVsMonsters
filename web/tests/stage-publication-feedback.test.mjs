import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

test("stage publish action is available for complete rosters even when assets still need publication", () => {
  const campaign = read("../app/studio/StageCampaignManager.jsx");
  const start = campaign.indexOf("function stageHasRequiredRoster(stage){");
  const end = campaign.indexOf("function toggleStage(stageId){", start);
  assert.ok(start >= 0 && end > start, "stage roster readiness helper must exist");
  const helper = campaign.slice(start, end);
  assert.match(helper, /activePlants\(stage\)\.length>0/);
  assert.match(helper, /activeMonsters\(stage\)\.length>0/);
  assert.match(helper, /Boolean\(stage\?\.farmerId\)/);
  assert.doesNotMatch(helper, /status\s*===\s*["']published["']/,
    "asset lifecycle checks must be reported by the authoritative server gate, not hide the action");
});

test("stage publication displays actionable asset IDs returned by the server gate", () => {
  const campaign = read("../app/studio/StageCampaignManager.jsx");
  assert.match(campaign, /Array\.isArray\(prepared\.errors\)/);
  assert.match(campaign, /ASSET_NOT_PUBLISHED/);
  assert.match(campaign, /ASSET_INTEGRITY_FAILED/);
  assert.match(campaign, /ASSET_MOTION_UNREVIEWED/);
  assert.match(campaign, /blocker\.assetId/);
  assert.match(campaign, /blockerMessages/);
});

test("stage publication blocker labels have Arabic translations", () => {
  const locale = read("../app/LocaleProvider.jsx");
  for (const key of [
    "Required asset is not published",
    "Required asset files need repair",
    "Required asset motion needs review",
    "Required asset has an unresolved dependency",
    "A stage roster asset is missing from the asset library"
  ]) assert.match(locale, new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});
