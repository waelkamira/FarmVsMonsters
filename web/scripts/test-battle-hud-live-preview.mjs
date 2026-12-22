import assert from "node:assert/strict";
import { mkdir, readFile, stat } from "node:fs/promises";
import { chromium } from "playwright";

const webRoot = new URL("../", import.meta.url);
const readJson = async (relativePath) => JSON.parse(await readFile(new URL(relativePath, webRoot), "utf8"));
const [stageConfig, registry, publishedPlants, publishedMonsters] = await Promise.all([
  readJson("game/data/stageEncounterConfig.json"),
  readJson("game/data/studioAssetRegistry.json"),
  readJson("public/assets/studio-plant-catalog.json"),
  readJson("public/assets/studio-monster-catalog.json")
]);
const testingPlants = registry.assets.filter((asset) => asset.type === "plant" && ["testing", "draft"].includes(asset.status));
const testingMonsters = registry.assets.filter((asset) => asset.type === "monster" && ["testing", "draft"].includes(asset.status));
const outputDirectory = new URL("../artifacts/battle-hud/", import.meta.url);
await mkdir(outputDirectory, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => window.localStorage.setItem("farmVsMonsters.language", "ar"));
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.route("**/api/studio/session", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true }) }));
  await page.route("**/api/studio/stage-encounters", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stageConfig) }));
  await page.route("**/api/studio/assets**", async (route) => {
    const url = new URL(route.request().url());
    const catalog = url.searchParams.get("catalog");
    const assets = catalog === "testing"
      ? testingPlants
      : catalog === "testing-monsters"
        ? testingMonsters
        : registry.assets;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets }) });
  });
  await page.route(/\/api\/studio\/battle-hud\?stage=1(?:&|$)/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        headSha: "visual-regression-fixture",
        layout: { version: 1, stage: 1, canvas: { width: 1120, height: 680 }, background: "", elements: [] },
        layouts: {}
      })
    }));
  await page.route("**/assets/studio-plant-catalog.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(publishedPlants) }));
  await page.route("**/assets/studio-monster-catalog.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(publishedMonsters) }));

  await page.goto("http://127.0.0.1:3000/studio/battle-hud", { waitUntil: "domcontentloaded" });
  await page.locator(".bh-live-battle").waitFor({ state: "attached", timeout: 30000 });
  await page.waitForFunction(() =>
    document.querySelector(".bh-stage-top span")?.textContent?.includes("اتصال Phaser جاهز"), null, { timeout: 60000 });
  const expectedPlantCount = stageConfig.stages["1"].plants.filter((plant) =>
    plant.visible !== false && plant.enabled !== false && plant.unlocked !== false
  ).length;
  await page.waitForFunction((expected) => {
    const cards = [...document.querySelectorAll(".bh-hit-target[data-plant-id]")];
    const pumpkin = document.querySelector('.bh-hit-target[data-plant-id="p009"]');
    return cards.length === expected &&
      cards.every((card) => Boolean(card.getAttribute("data-plant-texture"))) &&
      pumpkin?.getAttribute("data-plant-texture")?.includes("studio-plant-testing-p009");
  }, expectedPlantCount, { timeout: 60000 });
  assert.equal(await page.locator(".bh-hit-target[data-plant-id]").count(), expectedPlantCount, "all unlocked Stage 1 plants must have live Phaser card bindings");

  const pumpkin = page.locator('.bh-hit-target[data-plant-id="p009"]');
  assert.equal(await pumpkin.getAttribute("data-plant-name"), "اليقطين", "Stage 1 Pumpkin card must bind its real Studio name");
  assert.equal(await pumpkin.getAttribute("data-plant-cost"), "🍄 30", "Stage 1 Pumpkin card must retain its live energy cost");
  assert.equal(await pumpkin.getAttribute("data-plant-artwork-visible"), "true", "Stage 1 Pumpkin image must be visible in the real Phaser card");
  assert.ok(await page.locator('.bh-hit-target[aria-label="الطاقة"][data-live-value="150"]').count(), "real energy counter must display 150");
  assert.ok(await page.locator('.bh-hit-target[aria-label="زر الإعدادات والصوت"]').count(), "real settings/audio control must be bound");
  assert.ok(await page.locator('.bh-hit-target[aria-label="مؤشر تقدم الموجة"]').count(), "real wave progress control must be bound");
  assert.ok(await page.locator('.bh-hit-target[aria-label="عداد الموجة"][data-live-value="2/5"]').count(), "real wave counter must reflect the configured Stage 1 wave");
  assert.ok(await page.locator('.bh-hit-target[aria-label="الوحوش المهزومة"][data-live-value="0/8"]').count(), "defeated-monster counter must use the configured Stage 1 roster");

  const frame = page.frameLocator(".bh-live-battle");
  const canvas = frame.locator("canvas");
  await canvas.waitFor({ state: "visible", timeout: 30000 });
  const canvasSize = await canvas.evaluate((node) => ({ width: node.width, height: node.height }));
  assert.deepEqual(canvasSize, { width: 1120, height: 680 }, "preview must render the production Phaser game canvas dimensions");
  await page.screenshot({ path: new URL("stage-1-live-phaser-hud.png", outputDirectory).pathname, fullPage: false });
  const screenshotInfo = await stat(new URL("stage-1-live-phaser-hud.png", outputDirectory));
  assert.ok(screenshotInfo.size > 50000, "live Phaser HUD screenshot must contain rendered game content");

  await page.getByRole("button", { name: "معاينة بدون علامات التحرير" }).click();
  assert.equal(await page.locator(".bh-hit-target").count(), 0, "clean preview must remove editor hit targets so game input reaches Phaser");
  await page.screenshot({ path: new URL("stage-1-live-phaser-hud-clean.png", outputDirectory).pathname, fullPage: false });

  assert.deepEqual(pageErrors, [], "browser reported uncaught JavaScript errors");
  assert.deepEqual(consoleErrors, [], "browser console reported errors while rendering real HUD elements");
  process.stdout.write("Live Battle HUD browser integration passed: Stage 1 Pumpkin texture/name/cost, energy 150, wave 2/5, defeated 0/8, settings/audio, real Phaser canvas, and clean preview input.\n");
} finally {
  await browser.close();
}
