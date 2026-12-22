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
const stagePlants = stageConfig.stages["1"].plants.filter((plant) =>
  plant.visible !== false && plant.enabled !== false && plant.unlocked !== false
).map((plant) => registry.assets.find((asset) => asset.id.toLowerCase() === plant.id.toLowerCase())).filter(Boolean);
const testingPlants = registry.assets.filter((asset) => asset.type === "plant" && ["testing", "draft"].includes(asset.status));
const testingMonsters = registry.assets.filter((asset) => asset.type === "monster" && ["testing", "draft"].includes(asset.status));
const gap = Math.min(92, 440 / Math.max(1, stagePlants.length - 1));
const stageTrayWidth = Math.max(500, Math.max(0, stagePlants.length - 1) * gap + 104);
const catalog = [
  ["energy", "الطاقة", 82, 30, 124, 42],
  ["score", "العملات", 214, 30, 88, 42],
  ["health", "صحة المزرعة", 310, 30, 88, 42],
  ["stage-progress", "النباتات المزروعة", 406, 30, 88, 42],
  ["defeated", "الوحوش المهزومة", 506, 30, 96, 42],
  ["wave", "مؤشر تقدم الموجة", 680, 30, 170, 38],
  ["monster-count", "عداد الموجة", 875, 30, 87, 38],
  ["plant-tray", "لوحة بطاقات النباتات", 560, 144, stageTrayWidth, 132],
  ["menu", "زر الإعدادات والصوت", 1060, 30, 42, 42],
  ["message", "رسالة الحالة", 560, 575, 650, 70],
  ["instruction", "إرشادات المعركة", 560, 646, 650, 36],
  ["farmer", "شخصية المزارع", 220, 500, 90, 130]
];
const elements = catalog.map(([id, label, x, y, width, height]) => ({
  id, label, x, y, width, height, visible: id !== "message", opacity: 1, rotation: 0, z: 10, asset: ""
}));
for (let index = 0; index < stagePlants.length; index += 1) {
  const plant = stagePlants[index];
  elements.push({
    id: "plant-card-" + plant.id,
    plantId: plant.id,
    label: plant.name || plant.id,
    x: 560 + (index - (stagePlants.length - 1) / 2) * gap,
    y: 144,
    width: 84,
    height: 108,
    visible: true,
    opacity: 1,
    rotation: 0,
    z: 10,
    asset: ""
  });
}
const layout = { version: 1, stage: 1, canvas: { width: 1120, height: 680 }, background: "", elements };
const outputDirectory = new URL("../artifacts/battle-hud/", import.meta.url);
await mkdir(outputDirectory, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => window.localStorage.setItem("farmVsMonsters.language", "ar"));
  const pageErrors = [];
  const consoleErrors = [];
  const requestFailures = [];
  const httpErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) httpErrors.push({ status: response.status(), url: response.url() });
  });
  page.on("requestfailed", (request) => requestFailures.push({ url: request.url(), failure: request.failure()?.errorText || "unknown" }));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.route("**/api/studio/stage-encounters", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stageConfig) }));
  await page.route("**/api/studio/assets**", async (route) => {
    const url = new URL(route.request().url());
    const catalogName = url.searchParams.get("catalog");
    const payload = catalogName === "testing-monsters"
      ? { version: 1, monsters: testingMonsters }
      : catalogName === "testing"
        ? { version: 1, assets: testingPlants }
        : { version: 1, assets: registry.assets };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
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

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#101b14}iframe{display:block;width:1120px;height:680px;border:0;margin:0 auto}</style></head>
<body>
<script>
  window.__battleHudBindings = null;
  window.__battleHudErrors = [];
  window.addEventListener("message", (event) => {
    const frame = document.getElementById("battle");
    if (event.origin !== window.location.origin || event.source !== frame?.contentWindow) return;
    if (event.data?.type === "farm-studio-battle-scene-ready") {
      frame.contentWindow.postMessage({ type: "farm-studio-battle-hud-layout", stage: 1, layout: ${JSON.stringify(layout)} }, window.location.origin);
    }
    if (event.data?.type === "farm-studio-battle-hud-bindings") window.__battleHudBindings = event.data;
    if (event.data?.type === "farm-studio-battle-scene-error") window.__battleHudErrors.push(event.data);
  });
</script>
<iframe id="battle" src="/game?stage=1&studioHudPreview=1&studioHudEditor=1" title="Live Phaser Battle HUD Stage 1"></iframe>
</body></html>`;
  const harnessUrl = "http://127.0.0.1:3000/__battle-hud-live-preview";
  await page.route(harnessUrl, (route) => route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: html
  }));
  await page.goto(harnessUrl, { waitUntil: "domcontentloaded" });
  const frame = page.frameLocator("#battle");
  const canvas = frame.locator("canvas");
  try {
    await canvas.waitFor({ state: "visible", timeout: 30000 });
  } catch (error) {
    const iframeDebug = await page.locator("#battle").evaluate((node) => ({
      src: node.src,
      readyState: node.contentDocument?.readyState || null,
      title: node.contentDocument?.title || null,
      bodyText: node.contentDocument?.body?.innerText?.slice(0, 1200) || null
    })).catch((innerError) => ({ error: innerError.message }));
    console.error("Battle HUD iframe diagnostic", JSON.stringify({
      pageUrl: page.url(),
      iframeDebug,
      frames: page.frames().map((item) => item.url()),
      pageErrors,
      consoleErrors,
      requestFailures
    }));
    await page.screenshot({ path: new URL("stage-1-live-phaser-diagnostic.png", outputDirectory).pathname, fullPage: false }).catch(() => {});
    throw error;
  }
  await page.waitForFunction(() =>
    window.__battleHudBindings?.stage === 1 || window.__battleHudErrors?.length > 0, null, { timeout: 60000 });

  const sceneErrors = await page.evaluate(() => window.__battleHudErrors);
  assert.deepEqual(sceneErrors, [], "Phaser reported a runtime, layout, or asset loading error");
  const bindingPayload = await page.evaluate(() => window.__battleHudBindings);
  const bindings = new Map(bindingPayload.elements.map((element) => [element.id, element]));
  const pumpkin = bindings.get("plant-card-p009");
  assert.ok(pumpkin, "Stage 1 Pumpkin must be bound to its real Phaser card");
  assert.equal(pumpkin.plantId, "p009");
  assert.equal(pumpkin.plantName, "اليقطين");
  assert.equal(pumpkin.plantCost, "🍄 30");
  assert.equal(pumpkin.plantTextureKey, "studio-plant-testing-p009");
  assert.equal(pumpkin.plantArtworkVisible, true);
  assert.equal(bindings.get("energy")?.liveValue, "150", "real energy counter must display 150");
  assert.equal(bindings.get("monster-count")?.liveValue, "2/5", "real wave counter must reflect the configured Stage 1 wave");
  assert.equal(bindings.get("defeated")?.liveValue, "0/8", "defeated-monster counter must use the configured Stage 1 roster");
  assert.ok(bindings.has("wave"), "real wave progress display must be bound");
  assert.ok(bindings.has("menu"), "real settings/audio control must be bound");
  assert.equal([...bindings.keys()].filter((id) => id.startsWith("plant-card-")).length, stagePlants.length, "all unlocked Stage 1 plants must have live Phaser cards");

  const canvasSize = await canvas.evaluate((node) => ({ width: node.width, height: node.height }));
  assert.deepEqual(canvasSize, { width: 1120, height: 680 }, "preview must render the production Phaser game canvas dimensions");
  await page.screenshot({ path: new URL("stage-1-live-phaser-hud.png", outputDirectory).pathname, fullPage: false });
  const screenshotInfo = await stat(new URL("stage-1-live-phaser-hud.png", outputDirectory));
  assert.ok(screenshotInfo.size > 50000, "live Phaser HUD screenshot must contain rendered game content");

  await canvas.click({ position: { x: 1060, y: 30 } });
  await page.waitForTimeout(250);
  await page.screenshot({ path: new URL("stage-1-live-phaser-settings-menu.png", outputDirectory).pathname, fullPage: false });
  await canvas.click({ position: { x: 1073, y: 17 } });
  await page.waitForTimeout(250);
  await page.screenshot({ path: new URL("stage-1-live-phaser-audio-menu.png", outputDirectory).pathname, fullPage: false });

  assert.deepEqual(pageErrors, [], "browser reported uncaught JavaScript errors");
  assert.deepEqual(consoleErrors, [], "browser console reported errors while rendering real HUD elements: " + JSON.stringify({ httpErrors, requestFailures }));
  process.stdout.write("Live Battle HUD browser integration passed: Stage 1 Pumpkin texture/name/cost, energy 150, wave 2/5, defeated 0/8, settings/audio, real Phaser canvas, and screenshots.\n");
} finally {
  await browser.close();
}
