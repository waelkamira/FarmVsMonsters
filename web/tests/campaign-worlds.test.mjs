import test from "node:test";
import assert from "node:assert/strict";
import stageConfig from "../game/data/stageEncounterConfig.json" with { type: "json" };
import { CAMPAIGN_WORLD_NODES, getPublishedCampaignStages, getCampaignStageAccess } from "../game/data/campaignWorldMap.mjs";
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

test("player campaign map defines exactly 24 ordered world nodes", () => {
  assert.equal(CAMPAIGN_WORLD_NODES.length, 24);
  assert.deepEqual(CAMPAIGN_WORLD_NODES.map(world => world.id), Array.from({ length: 24 }, (_, index) => index + 1));
  assert.ok(CAMPAIGN_WORLD_NODES.every(world => world.ar && world.en && world.icon && world.theme));
});

test("player map exposes only published stages from the stage encounter source", () => {
  const config = { stages: {
    "1": { published: true }, "2": { published: true }, "3": { published: false },
    "25": { published: true }, "draft": { published: true }
  } };
  assert.deepEqual(Object.keys(getPublishedCampaignStages(config)), ["1", "2"]);
});

test("published stages remain visible while access is independently progression-locked", () => {
  const published = { "1": { published: true }, "2": { published: true }, "3": { published: true } };
  assert.deepEqual(getCampaignStageAccess(2, published, 1), { published: true, unlocked: false });
  assert.deepEqual(getCampaignStageAccess(1, published, 1), { published: true, unlocked: true });
  assert.deepEqual(getCampaignStageAccess(3, published, 3), { published: true, unlocked: true });
  assert.deepEqual(getCampaignStageAccess(4, published, 4), { published: false, unlocked: false });
});

test("campaign page fetches publication state dynamically and links unlocked stages to playable routes", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/stages/page.js", import.meta.url), "utf8");
  assert.match(source, /fetch\("\/api\/studio\/stage-encounters", \{ cache: "no-store"/);
  assert.match(source, /getPublishedCampaignStages\(config\)/);
  assert.match(source, /published && id <= unlockedStage/);
  assert.match(source, /router\.push\("\/stage\/" \+ id\)/);
  assert.doesNotMatch(source, /stageEncounterConfig\.json/);
});

test("campaign stage entry routes check publication and progression before allowing play", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/stage/[id]/page.js", import.meta.url), "utf8");
  assert.match(source, /published === true/);
  assert.match(source, /number > unlocked/);
  assert.match(source, /\/stage\/1\/select\?stage=/);
});

test("plant selection cannot bypass unpublished or progression-locked stages", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/stage/1/select/page.js", import.meta.url), "utf8");
  assert.match(source, /configuredStage\?\.published !== true/);
  assert.match(source, /activeStage > unlockedStage/);
  assert.match(source, /router\.replace\("\/stages"\)/);
  assert.match(source, /studioPlaytest/);
});

test("campaign map topbar contains working main-menu and account links", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/stages/page.js", import.meta.url), "utf8");
  assert.match(source, /href="\/" aria-label=\{ar \? "القائمة الرئيسية" : "Main menu"\}/);
  assert.match(source, /href="\/account" aria-label=\{ar \? "حساب اللاعب" : "Player account"\}/);
});


test("campaign map uses the exact supplied 16:9 artwork with responsive interactive hotspots", async () => {
  const { readFile, stat } = await import("node:fs/promises");
  const page = await readFile(new URL("../app/stages/page.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const art = await stat(new URL("../public/assets/campaign/world-map-reference.webp", import.meta.url));
  assert.ok(art.size > 100_000);
  assert.match(page, /world-map-reference\.webp/);
  assert.match(page, /STAGE_HOTSPOTS/);
  assert.match(page, /campaign-stage-hotspot/);
  assert.match(page, /router\.push\("\/stage\/" \+ id\)/);
  assert.match(page, /campaign-hotspot-prev/);
  assert.match(page, /campaign-hotspot-next/);
  assert.match(css, /aspect-ratio: 16 \/ 9/);
  assert.match(css, /campaign-stage-hotspot\.is-current/);
  assert.match(css, /campaign-stage-hotspot\.is-selected/);
});


test("campaign map has restrained ambient motion and respects reduced-motion preferences", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /campaign-reference-board::before/);
  assert.match(css, /campaign-ambient-drift/);
  assert.match(css, /campaign-light-pass/);
  assert.match(css, /campaign-art-breathe/);
  assert.match(css, /campaign-current-beacon/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
