import test from "node:test";
import assert from "node:assert/strict";
import stageConfig from "../game/data/stageEncounterConfig.json" with { type: "json" };
import {
  CAMPAIGN_STAGE_MAPPINGS,
  CAMPAIGN_WORLDS,
  MISSIONS_PER_WORLD,
  getCampaignMissionAvailability
} from "../game/data/campaignWorlds.mjs";

test("campaign map defines eleven distinct original worlds", () => {
  assert.equal(CAMPAIGN_WORLDS.length, 11);
  const ids = CAMPAIGN_WORLDS.map((world) => world.id);
  assert.equal(new Set(ids).size, 11);
  for (const world of CAMPAIGN_WORLDS) {
    assert.ok(world.id);
    assert.ok(world.name);
    assert.ok(world.ar);
    assert.ok(world.theme);
    assert.ok(world.icon);
    assert.ok(world.description);
    assert.ok(world.descriptionAr);
  }
});

test("each campaign world reserves exactly ten mission slots", () => {
  assert.equal(MISSIONS_PER_WORLD, 10);
  assert.equal(CAMPAIGN_WORLDS.length * MISSIONS_PER_WORLD, 110);
});

test("campaign missions use explicit, unique world-to-stage mappings", () => {
  assert.deepEqual(CAMPAIGN_STAGE_MAPPINGS, [
    { worldId: "farm-valley", mission: 1, stageId: "1", implemented: true }
  ]);
  assert.equal(new Set(CAMPAIGN_STAGE_MAPPINGS.map((entry) => entry.stageId)).size, CAMPAIGN_STAGE_MAPPINGS.length);
  assert.equal(CAMPAIGN_STAGE_MAPPINGS.every((entry) =>
    CAMPAIGN_WORLDS.some((world) => world.id === entry.worldId) &&
    Number.isInteger(entry.mission) &&
    entry.mission >= 1 &&
    entry.mission <= MISSIONS_PER_WORLD
  ), true);
});

test("a mapped campaign mission is playable only when implemented, configured, and published", () => {
  const stage = stageConfig.stages["1"];
  const configuredDraft = {
    version: 1,
    stages: { 1: { ...stage, published: false } }
  };
  const publishedStage = {
    version: 1,
    stages: { 1: { ...stage, published: true } }
  };
  assert.deepEqual(getCampaignMissionAvailability("farm-valley", 1, configuredDraft), {
    stageId: "1", implemented: true, configured: true, published: false, playable: false
  });
  assert.equal(getCampaignMissionAvailability("farm-valley", 1, publishedStage).playable, true);
  assert.equal(getCampaignMissionAvailability("farm-valley", 2, publishedStage).playable, false);
});

test("unmapped missions and missing configured stages remain unavailable", () => {
  assert.equal(getCampaignMissionAvailability("broken-coast", 1, {
    version: 1,
    stages: { 2: { published: true, monstersConfigured: true, plantsConfigured: true, monsters: [{}], plants: [{}] } }
  }).playable, false);
  assert.equal(getCampaignMissionAvailability("farm-valley", 1, { version: 1, stages: {} }).playable, false);
  assert.equal(getCampaignMissionAvailability("farm-valley", 1, {
    version: 1,
    stages: { 1: { published: true, monstersConfigured: true, plantsConfigured: true, monsters: [], plants: [] } }
  }).playable, false);
});

test("campaign map does not read client or cloud progress to decide playable missions", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/stages/page.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /localStorage|loadUnlockedStage|getPlayerSession|restoreOrInitializeCloudProgress/);
  assert.match(source, /getCampaignMissionAvailability\(world\.id, mission, stageConfig\)/);
});

test("campaign map topbar uses JSX whitespace between links, not a literal newline escape", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/stages/page.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /<\/Link>\\n\s*<Link className="campaign-map-secondary"/);
  assert.match(source, /<\/Link>\{" "\}\s*<Link className="campaign-map-secondary"/);
});
