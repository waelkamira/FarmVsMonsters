import assert from "node:assert/strict";
import { mkdir, readFile, stat } from "node:fs/promises";
import { chromium } from "playwright";

const webRoot = new URL("../", import.meta.url);
const readJson = async (relativePath) => JSON.parse(await readFile(new URL(relativePath, webRoot), "utf8"));
const [stageConfig, registry, publishedPlants, publishedMonsters, gridCalibration] = await Promise.all([
  readJson("game/data/stageEncounterConfig.json"),
  readJson("game/data/studioAssetRegistry.json"),
  readJson("public/assets/studio-plant-catalog.json"),
  readJson("public/assets/studio-monster-catalog.json"),
  readJson("game/data/farm-grid-calibration.json")
]);
const stagePlants = stageConfig.stages["1"].plants.filter((plant) =>
  plant.visible !== false && plant.enabled !== false && plant.unlocked !== false
).map((plant) => registry.assets.find((asset) => asset.id.toLowerCase() === plant.id.toLowerCase())).filter(Boolean);
const testingPlants = registry.assets.filter((asset) => asset.type === "plant" && ["testing", "draft"].includes(asset.status));
const testingMonsters = registry.assets.filter((asset) => asset.type === "monster" && ["testing", "draft"].includes(asset.status));
const gap = Math.min(92, 440 / Math.max(1, stagePlants.length - 1));
const catalog = [
  ["energy", "الطاقة", 82, 30, 124, 42],
  ["score", "العملات", 214, 30, 88, 42],
  ["health", "صحة المزرعة", 310, 30, 88, 42],
  ["stage-progress", "النباتات المزروعة", 406, 30, 88, 42],
  ["defeated", "الوحوش المهزومة", 506, 30, 96, 42],
  ["wave", "مؤشر تقدم الموجة", 680, 30, 170, 38],
  ["monster-count", "عداد الموجة", 875, 30, 87, 38],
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
    visible: false,
    locked: true,
    opacity: 1,
    rotation: 0,
    z: 10,
    asset: ""
  });
}
const backgroundShapes = Array.from({ length: 520 }, (_, index) => {
  const x = (index * 97) % 1120;
  const y = (index * 53) % 680;
  const radius = 4 + (index % 17);
  const hue = (index * 29) % 360;
  return '<circle cx="' + x + '" cy="' + y + '" r="' + radius + '" fill="hsl(' + hue + ' 48% 42%)" opacity="0.78"/>';
}).join("");
const battleHudBackground = "data:image/svg+xml;base64," + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="680"><defs><linearGradient id="field" x2="1" y2="1"><stop stop-color="#153d27"/><stop offset="1" stop-color="#78a84a"/></linearGradient></defs><rect width="1120" height="680" fill="url(#field)"/>' + backgroundShapes + '</svg>'
).toString("base64");
const plantCardIds = elements.filter((element) => element.id.startsWith("plant-card-")).map((element) => element.id);
for (const element of elements) {
  if (element.id.startsWith("plant-card-")) {
    element.parentId = "plant-cards-container";
    element.groupId = "plant-cards-container";
  }
}
elements.push({
  id: "custom-button-overlap",
  label: "Overlapping HUD hit area",
  x: 560, y: 144, width: 396, height: 144,
  visible: true, opacity: 1, rotation: 0, z: 1000
});
elements.push({
  id: "plant-cards-container",
  type: "group",
  childIds: plantCardIds,
  label: "حاوية بطاقات النباتات",
  x: 560, y: 144, width: 396, height: 144,
  visible: false, locked: true, opacity: 1, rotation: 0, z: 8
});
const layout = { version: 1, stage: 1, canvas: { width: 1120, height: 680 }, background: battleHudBackground, plantCardIds: stagePlants.map((plant) => plant.id), groups: { "plant-cards-container": { id: "plant-cards-container", type: "group", childIds: plantCardIds } }, elements };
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
  const expectedStageNavigationAborts = [];
  page.on("requestfailed", (request) => {
    const failure = request.failure()?.errorText || "unknown";
    let expectedStageSwitch = false;
    if (failure === "net::ERR_ABORTED" && request.isNavigationRequest()) {
      try {
        const url = new URL(request.url());
        expectedStageSwitch = url.pathname === "/game" && url.searchParams.has("stage") &&
          url.searchParams.get("studioHudEditor") === "1";
      } catch {}
    }
    const record = { url: request.url(), failure };
    if (expectedStageSwitch) expectedStageNavigationAborts.push(record);
    else requestFailures.push(record);
  });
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
  await page.route("**/api/studio/battle-grid**", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      stage: 1,
      controlPoints: gridCalibration.grid.controlPoints,
      sha: "visual-regression-grid-fixture",
      storage: "local"
    })
  }));
  await page.route("**/api/studio/battle-hud?stage=*", (route) => {
    const stage = Number(new URL(route.request().url()).searchParams.get("stage")) || 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        headSha: "visual-regression-fixture",
        layout: stage === 1 ? layout : { version: 1, stage, canvas: { width: 1120, height: 680 }, background: "", elements: [] },
        layouts: {}
      })
    });
  });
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
  assert.equal(pumpkin.plantCost, "30");
  assert.equal(pumpkin.plantTextureKey, "studio-plant-testing-p009");
  assert.equal(pumpkin.plantArtworkVisible, true);
  assert.equal(bindings.get("energy")?.liveValue, "150", "real energy counter must display 150");
  assert.equal(bindings.get("monster-count")?.liveValue, "1/5", "real wave counter must reflect the configured Stage 1 wave");
  assert.equal(bindings.get("defeated")?.liveValue, "0/30", "defeated-monster counter must use the configured Stage 1 roster");
  assert.ok(bindings.has("wave"), "real wave progress display must be bound");
  assert.ok(bindings.has("menu"), "real settings/audio control must be bound");
  const stageCardBindings = stagePlants.map((plant) => bindings.get("plant-card-" + plant.id));
  assert.equal(stageCardBindings.length, stagePlants.length, "all unlocked Stage 1 plants must have live Phaser cards");
  for (const card of stageCardBindings) {
    assert.ok(card?.plantTextureKey, "every Stage 1 card must use its real Studio texture");
    assert.equal(card.plantArtworkVisible, true, "every Stage 1 card must show its real artwork");
  }

  await page.waitForFunction(() => {
    const scene = document.querySelector("#battle")?.contentWindow?.__farmStudioBattleHudScene;
    return scene?.studioHudBackgroundSource?.startsWith("data:image/") &&
      scene?.farmBackground?.texture?.key?.startsWith("studio-battle-hud-background-1-");
  }, null, { timeout: 15000 });
  const backgroundState = await page.locator("#battle").contentFrame().locator("body").evaluate(() => {
    const scene = window.__farmStudioBattleHudScene;
    return {
      source: scene?.studioHudBackgroundSource,
      texture: scene?.farmBackground?.texture?.key,
      stageConfigTextureLoaded: scene?.textures?.exists("stage-background") || false
    };
  });
  assert.equal(backgroundState.source, battleHudBackground, "the battlefield must use the exact background selected in Battle HUD");
  assert.match(backgroundState.texture || "", /^studio-battle-hud-background-1-/);
  assert.equal(backgroundState.stageConfigTextureLoaded, false, "stageEncounterConfig.background must not load a competing battlefield image");

  const canvasSize = await canvas.evaluate((node) => ({ width: node.width, height: node.height }));
  assert.deepEqual(canvasSize, { width: 1120, height: 680 }, "preview must render the production Phaser game canvas dimensions");
  await page.screenshot({ path: new URL("stage-1-live-phaser-hud.png", outputDirectory).pathname, fullPage: false });
  const screenshotInfo = await stat(new URL("stage-1-live-phaser-hud.png", outputDirectory));
  assert.ok(screenshotInfo.size > 50000, "live Phaser HUD screenshot must contain rendered game content");

  await canvas.click({ position: { x: 1060, y: 30 } });
  await page.waitForTimeout(250);
  await page.screenshot({ path: new URL("stage-1-live-phaser-settings-menu.png", outputDirectory).pathname, fullPage: false });
  await canvas.click({ position: { x: 1012, y: 218 } });
  await page.waitForTimeout(250);
  await page.screenshot({ path: new URL("stage-1-live-phaser-audio-menu.png", outputDirectory).pathname, fullPage: false });

  // Exercise the real Studio editor handles against the same Phaser scene.
  // The production proxy allows this CI-only loopback address via the workflow env.
  await page.setExtraHTTPHeaders({ "x-real-ip": "127.0.0.1" });
  // The Studio page now correctly requires a signed session before mounting the editor.
  // This browser regression isolates editor/Phaser interactions by simulating an authenticated session.
  await page.route("**/api/studio/session", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ authenticated: true })
  }));
  await page.goto("http://127.0.0.1:3000/studio/battle-hud", { waitUntil: "domcontentloaded" });
  await page.locator(".bh-live-battle").waitFor({ state: "visible", timeout: 30000 });
  const pumpkinHandle = page.locator('.bh-object[data-plant-id="p009"]');
  await page.getByRole("button", { name: "معاينة بدون علامات التحرير" }).click();
  await page.getByRole("button", { name: "تحديد حاوية بطاقات النباتات" }).click();
  assert.match(await page.locator(".bh-properties h3").textContent(), /حاوية بطاقات النباتات/,
    "the toolbar must select the group even when its saved hit target is hidden");
  const groupDragHandle = page.getByRole("button", { name: "تحريك مجموعة بطاقات النباتات" });
  await groupDragHandle.waitFor({ state: "visible", timeout: 10000 });
  assert.match(await groupDragHandle.textContent(), /فتح القفل/, "the group grip must explain that locked cards need unlocking");
  await groupDragHandle.click();
  await page.waitForFunction(() => [...document.querySelectorAll(".bh-object[data-plant-id],.bh-plant-cards-container")].every(node => !node.classList.contains("locked")), { timeout: 10000 });
  await pumpkinHandle.waitFor({ state: "visible", timeout: 60000 });
  assert.doesNotMatch(await pumpkinHandle.getAttribute("class"), /locked/,
    "the explicit recovery action must unlock saved plant cards");
  const hitTargetPriorities = await page.evaluate(() => ({
    group: getComputedStyle(document.querySelector(".bh-plant-cards-container")).zIndex,
    card: getComputedStyle(document.querySelector('.bh-object[data-plant-id="p009"]')).zIndex,
    overlappingHud: getComputedStyle(document.querySelector('[aria-label="Overlapping HUD hit area"]')).zIndex
  }));
  assert.deepEqual(hitTargetPriorities, { group: "10000", card: "20000", overlappingHud: "1010" },
    "the plant group and cards must be above the overlapping HUD hit target in the editor stacking context");
  assert.equal(await page.locator(".bh-binding-warning").count(), 0, "all default Stage 1 HUD elements must bind to real Phaser objects");
  // The HUD has no per-element image uploader; the live values remain directly inspectable.
  const energyHandle = page.locator('.bh-object[aria-label="الطاقة"]');
  await energyHandle.waitFor({ state: "visible", timeout: 10000 });
  assert.equal(await energyHandle.getAttribute("data-live-value"), "150", "the plain energy value must remain live without a decorative image");
  assert.equal(await pumpkinHandle.getAttribute("data-plant-texture"), "studio-plant-testing-p009");
  await pumpkinHandle.click();
  assert.match(await pumpkinHandle.getAttribute("class"), /selected/, "selecting the transparent handle must select the real Pumpkin card");

  // A locked card must remain locked, but selecting it must expose its unlock control immediately.
  await page.locator(".bh-lock-toggle").click();
  assert.match(await pumpkinHandle.getAttribute("class"), /locked/, "the test card must be locked before checking recovery");
  await pumpkinHandle.click();
  const pumpkinLabel = await pumpkinHandle.getAttribute("aria-label");
  assert.ok(pumpkinLabel, "the live Pumpkin card must expose its localized accessible label");
  await page.waitForFunction(label => {
    const heading = document.querySelector(".bh-properties h3");
    return Boolean(heading && heading.textContent.includes(label));
  }, pumpkinLabel);
  assert.match(await page.locator(".bh-lock-toggle").textContent(), /فتح قفل العنصر/, "selecting a locked card must switch to its properties and expose the unlock action");
  await page.locator(".bh-lock-toggle").click();
  await page.waitForFunction(() => !document.querySelector('.bh-object[data-plant-id="p009"]')?.classList.contains("locked"));
  const beforeMove = await pumpkinHandle.boundingBox();
  assert.ok(beforeMove, "the live Pumpkin card must expose a measurable editor handle");
  await page.mouse.move(beforeMove.x + beforeMove.width / 2, beforeMove.y + beforeMove.height / 2);
  await page.mouse.down();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("bh-hud-dragging")), true,
    "pointerdown on a plant card must enter the active drag state");
  await page.mouse.move(beforeMove.x + beforeMove.width / 2 + 90, beforeMove.y + beforeMove.height / 2 + 90, { steps: 9 });
  await page.mouse.up();
  await page.waitForFunction(() => !document.documentElement.classList.contains("bh-hud-dragging"), { timeout: 5000 });
  await page.waitForFunction(({ x, y }) => {
    const element = document.querySelector('.bh-object[data-plant-id="p009"]');
    const bounds = element?.getBoundingClientRect();
    return bounds && bounds.x > x + 20 && bounds.y > y + 10;
  }, { x: beforeMove.x, y: beforeMove.y }, { timeout: 10000 });
  const afterMove = await pumpkinHandle.boundingBox();
  assert.ok(afterMove.x > beforeMove.x + 20 && afterMove.y > beforeMove.y + 10, "drag must move the measured Phaser card, not a detached placeholder");

  const resizeHandle = pumpkinHandle.locator(".bh-resize-handle");
  const resizeBounds = await resizeHandle.boundingBox();
  assert.ok(resizeBounds, "selected live plant card must expose its resize handle");
  const beforeResize = await pumpkinHandle.boundingBox();
  const liveBeforeCardResize = await pumpkinHandle.evaluate(node => ({ width: Number(node.dataset.liveWidth), height: Number(node.dataset.liveHeight) }));
  assert.ok(liveBeforeCardResize.width > 0 && liveBeforeCardResize.height > 0, "the editor must expose measured bounds from the real Phaser plant card");
  await page.mouse.move(resizeBounds.x + resizeBounds.width / 2, resizeBounds.y + resizeBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(resizeBounds.x + resizeBounds.width / 2 + 26, resizeBounds.y + resizeBounds.height / 2 + 18, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(({ width, height }) => {
    const element = document.querySelector('.bh-object[data-plant-id="p009"]');
    const bounds = element?.getBoundingClientRect();
    return bounds && bounds.width > width + 18 && bounds.height > height + 10;
  }, { width: beforeResize.width, height: beforeResize.height }, { timeout: 10000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
  const afterResize = await pumpkinHandle.boundingBox();
  assert.ok(afterResize.width > beforeResize.width + 18 && afterResize.height > beforeResize.height + 10, "resize must update the editor hit target bounds");
  await page.waitForFunction(({ width, height }) => {
    const node = document.querySelector('.bh-object[data-plant-id="p009"]');
    return Number(node?.dataset.liveWidth) > width + 1 && Number(node?.dataset.liveHeight) > height + 1;
  }, liveBeforeCardResize, { timeout: 10000 });
  const liveAfterCardResize = await pumpkinHandle.evaluate(node => ({ width: Number(node.dataset.liveWidth), height: Number(node.dataset.liveHeight) }));
  assert.ok(liveAfterCardResize.width > liveBeforeCardResize.width && liveAfterCardResize.height > liveBeforeCardResize.height,
    "individual resize must change the actual Phaser card dimensions, not only the transparent editor handle");
  assert.equal(await pumpkinHandle.getAttribute("data-plant-texture"), "studio-plant-testing-p009", "resizing must preserve the real plant texture");
  // Exercise the plant-card group without assuming any decorative frame exists.
  assert.ok(await groupDragHandle.isVisible(), "the group drag grip must remain available while an individual plant card is selected");
  const groupHandle = page.locator(".bh-plant-cards-container");
  await groupHandle.waitFor({ state: "visible", timeout: 10000 });
  assert.equal(await page.locator(".bh-plant-cards-frame").count(), 0,
    "plant-card group movement must not depend on a decorative frame being present");
  const groupBefore = await groupHandle.boundingBox();
  assert.ok(groupBefore, "the plant group must have measurable bounds without a decorative frame");
  const groupGapHit = await page.evaluate(({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    return { className: target?.className || "", label: target?.getAttribute("aria-label") || "" };
  }, { x: groupBefore.x + 8, y: groupBefore.y + 32 });
  assert.match(String(groupGapHit.className), /bh-plant-cards-container/,
    "the group must receive pointer hits in unused space even when another HUD hit target overlaps it");
  const pumpkinCenter = await pumpkinHandle.boundingBox();
  const pumpkinHit = await page.evaluate(({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    return { className: target?.className || "", plantId: target?.getAttribute("data-plant-id") || "" };
  }, { x: pumpkinCenter.x + pumpkinCenter.width / 2, y: pumpkinCenter.y + pumpkinCenter.height / 2 });
  assert.match(String(pumpkinHit.className), /bh-plant-card-hit-target/,
    "the individual plant card must receive pointer hits above the overlapping group and HUD hit targets");
  assert.equal(pumpkinHit.plantId, "p009");
  const cardsBeforeGroupMove = await page.locator(".bh-object[data-plant-id]").evaluateAll((nodes) =>
    nodes.map((node) => ({ id: node.dataset.plantId, box: node.getBoundingClientRect().toJSON() })));
  const liveCardsBeforeGroupMove = await page.locator(".bh-object[data-plant-id]").evaluateAll(nodes =>
    nodes.map(node => ({ id: node.dataset.plantId, x: Number(node.dataset.liveX), y: Number(node.dataset.liveY) })));
  assert.ok(liveCardsBeforeGroupMove.every(card => Number.isFinite(card.x) && Number.isFinite(card.y)),
    "every child must expose its actual Phaser position before group movement");
  await page.mouse.move(groupBefore.x + 8, groupBefore.y + 32);
  await page.mouse.down();
  await page.mouse.move(groupBefore.x + 36, groupBefore.y + 50, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction((before) => {
    const cards = [...document.querySelectorAll(".bh-object[data-plant-id]")];
    return cards.length === before.length && cards.every((node, index) => {
      const box = node.getBoundingClientRect();
      return box.x > before[index].box.x + 20 && box.y > before[index].box.y + 10;
    });
  }, cardsBeforeGroupMove, { timeout: 10000 });
  await page.waitForFunction((before) => {
    const cards = [...document.querySelectorAll(".bh-object[data-plant-id]")];
    return cards.length === before.length && cards.every((node, index) =>
      Math.abs(Number(node.dataset.liveX) - before[index].x - 40) < 2 &&
      Math.abs(Number(node.dataset.liveY) - before[index].y - 26) < 2);
  }, liveCardsBeforeGroupMove, { timeout: 10000 });
  const liveCardsAfterGroupMove = await page.locator(".bh-object[data-plant-id]").evaluateAll(nodes =>
    nodes.map(node => ({ id: node.dataset.plantId, x: Number(node.dataset.liveX), y: Number(node.dataset.liveY) })));
  for (let index = 0; index < liveCardsBeforeGroupMove.length; index += 1) {
    assert.ok(Math.abs(liveCardsAfterGroupMove[index].x - liveCardsBeforeGroupMove[index].x - 40) < 2,
      "group movement must translate every real Phaser child by the same world-space X offset");
    assert.ok(Math.abs(liveCardsAfterGroupMove[index].y - liveCardsBeforeGroupMove[index].y - 26) < 2,
      "group movement must translate every real Phaser child by the same world-space Y offset");
  }
  const cardsAfterGroupMove = await page.locator(".bh-object[data-plant-id]").evaluateAll((nodes) =>
    nodes.map((node) => ({ id: node.dataset.plantId, box: node.getBoundingClientRect().toJSON() })));
  for (let index = 0; index < cardsBeforeGroupMove.length; index += 1) {
    assert.ok(Math.abs(cardsAfterGroupMove[index].box.x - cardsBeforeGroupMove[index].box.x - 28) < 3,
      "group drag must move every child card by the same horizontal offset");
    assert.ok(Math.abs(cardsAfterGroupMove[index].box.y - cardsBeforeGroupMove[index].box.y - 18) < 3,
      "group drag must move every child card by the same vertical offset");
  }
  // The explicit grip must move the entire group even when the cards occupy its interior.
  const dragGripBefore = await groupDragHandle.boundingBox();
  const cardsBeforeGripMove = await page.locator(".bh-object[data-plant-id]").evaluateAll(nodes =>
    nodes.map(node => ({ id: node.dataset.plantId, box: node.getBoundingClientRect().toJSON() })));
  assert.ok(dragGripBefore, "the selected unlocked plant group must expose a dedicated drag grip");
  await page.mouse.move(dragGripBefore.x + dragGripBefore.width / 2, dragGripBefore.y + dragGripBefore.height / 2);
  await page.mouse.down();
  await page.mouse.move(dragGripBefore.x + dragGripBefore.width / 2 + 24, dragGripBefore.y + dragGripBefore.height / 2 + 18, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction((before) => {
    const cards = [...document.querySelectorAll(".bh-object[data-plant-id]")];
    return cards.length === before.length && cards.every((node, index) => {
      const box = node.getBoundingClientRect();
      return box.x > before[index].box.x + 10 && box.y > before[index].box.y + 8;
    });
  }, cardsBeforeGripMove, { timeout: 10000 });
  const cardsAfterGripMove = await page.locator(".bh-object[data-plant-id]").evaluateAll(nodes =>
    nodes.map(node => ({ id: node.dataset.plantId, box: node.getBoundingClientRect().toJSON() })));
  for (let index = 0; index < cardsBeforeGripMove.length; index += 1) {
    assert.ok(Math.abs(cardsAfterGripMove[index].box.x - cardsBeforeGripMove[index].box.x - 24) < 3,
      "the dedicated group grip must move every child card by the same horizontal offset");
    assert.ok(Math.abs(cardsAfterGripMove[index].box.y - cardsBeforeGripMove[index].box.y - 18) < 3,
      "the dedicated group grip must move every child card by the same vertical offset");
  }
  const groupResizeHandle = page.locator(".bh-plant-group-resize-handle");
  const groupResizeBounds = await groupResizeHandle.boundingBox();
  assert.ok(groupResizeBounds, "the selected plant group must expose its resize handle");
  const resizeHitTarget = await groupResizeHandle.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return hit === node || node.contains(hit);
  });
  assert.equal(resizeHitTarget, true, "the group resize handle must be the topmost pointer target above plant cards");
  const cardsBeforeGroupResize = await page.locator(".bh-object[data-plant-id]").evaluateAll((nodes) =>
    nodes.map((node) => ({ id: node.dataset.plantId, box: node.getBoundingClientRect().toJSON() })));
  const liveCardsBeforeGroupResize = await page.locator(".bh-object[data-plant-id]").evaluateAll(nodes =>
    nodes.map(node => ({ id: node.dataset.plantId, width: Number(node.dataset.liveWidth), height: Number(node.dataset.liveHeight) })));
  assert.ok(liveCardsBeforeGroupResize.every(card => card.width > 0 && card.height > 0),
    "every child must expose actual Phaser dimensions before group resize");
  await page.mouse.move(groupResizeBounds.x + groupResizeBounds.width / 2, groupResizeBounds.y + groupResizeBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(groupResizeBounds.x + groupResizeBounds.width / 2 + 28, groupResizeBounds.y + groupResizeBounds.height / 2 + 20, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction((before) => {
    const cards = [...document.querySelectorAll(".bh-object[data-plant-id]")];
    return cards.length === before.length && cards.every((node, index) => {
      const box = node.getBoundingClientRect();
      return box.width > before[index].box.width + 3 && box.height > before[index].box.height + 6;
    });
  }, cardsBeforeGroupResize, { timeout: 10000 });
  await page.waitForFunction((before) => {
    const cards = [...document.querySelectorAll(".bh-object[data-plant-id]")];
    return cards.length === before.length && cards.every((node, index) =>
      Number(node.dataset.liveWidth) > before[index].width + 1 &&
      Number(node.dataset.liveHeight) > before[index].height + 1);
  }, liveCardsBeforeGroupResize, { timeout: 10000 });
  const liveCardsAfterGroupResize = await page.locator(".bh-object[data-plant-id]").evaluateAll(nodes =>
    nodes.map(node => ({ id: node.dataset.plantId, width: Number(node.dataset.liveWidth), height: Number(node.dataset.liveHeight) })));
  const editorCardsAfterGroupResize = await page.locator(".bh-object[data-plant-id]").evaluateAll(nodes =>
    nodes.map(node => ({ id: node.dataset.plantId, width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
  for (let index = 0; index < liveCardsBeforeGroupResize.length; index += 1) {
    const liveScaleX = liveCardsAfterGroupResize[index].width / liveCardsBeforeGroupResize[index].width;
    const liveScaleY = liveCardsAfterGroupResize[index].height / liveCardsBeforeGroupResize[index].height;
    const editorScaleX = editorCardsAfterGroupResize[index].width / cardsBeforeGroupResize[index].box.width;
    const editorScaleY = editorCardsAfterGroupResize[index].height / cardsBeforeGroupResize[index].box.height;
    assert.ok(Math.abs(liveScaleX - editorScaleX) < 0.08 && Math.abs(liveScaleY - editorScaleY) < 0.08,
      "group resize must scale actual Phaser child geometry by the same ratios as the Studio group, for " + liveCardsBeforeGroupResize[index].id);
  }
  const afterGroupResize = await pumpkinHandle.boundingBox();
  assert.ok(afterGroupResize, "the plant card must remain measurable after the group transform");

  const editorCardStates = await page.locator(".bh-object[data-plant-id]").evaluateAll((nodes) => nodes.map((node) => ({
    id: node.dataset.plantId,
    texture: node.dataset.plantTexture,
    artworkVisible: node.dataset.plantArtworkVisible,
    overlayBackground: getComputedStyle(node).backgroundColor
  })));
  assert.equal(editorCardStates.length, stagePlants.length, "the editor must expose one real selection handle per Stage 1 plant card");
  for (const card of editorCardStates) {
    assert.ok(card.texture, "editor selection handles must remain linked to real Phaser textures");
    assert.equal(card.artworkVisible, "true", "editor handles must not replace or hide the real plant artwork");
  }
  assert.ok(editorCardStates.every((card) => card.overlayBackground === "rgba(0, 0, 0, 0)" || card.overlayBackground === "rgba(255, 242, 108, 0.055)"), "selection handles must stay visually transparent over real HUD art");
  await page.screenshot({ path: new URL("stage-1-live-phaser-editor-card-resize.png", outputDirectory).pathname, fullPage: false });
  await page.getByRole("button", { name: "معاينة بدون علامات التحرير" }).click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".bh-object").count(), 0, "clean preview must remove editor hit areas and show the actual Phaser HUD");
  const liveFrame = page.locator(".bh-live-battle");
  const waveProgress = await liveFrame.contentFrame().locator("body").evaluate(() => {
    const scene = window.__farmStudioBattleHudScene;
    if (!scene || !(scene.waveSize > 0)) throw new Error("live Phaser scene has no active wave progress state");
    const original = scene.waveDefeatedMonsters || 0;
    scene.waveDefeatedMonsters = Math.max(0, Math.min(scene.waveSize - 1, Math.ceil(scene.waveSize / 2)));
    scene.refreshHud();
    const partial = { text: scene.waveProgressLabel.text };
    scene.waveDefeatedMonsters = scene.waveSize;
    scene.refreshHud();
    const full = { text: scene.waveProgressLabel.text };
    scene.waveDefeatedMonsters = original;
    scene.refreshHud();
    return { partial, full, size: scene.waveSize };
  });
  assert.match(waveProgress.partial.text, /(?:DEFEATED|مهزوم) \d+\/\d+/, "wave progress must display a live plain-text partial count");
  assert.match(waveProgress.full.text, new RegExp("(?:DEFEATED|مهزوم) " + waveProgress.size + "/" + waveProgress.size), "wave progress must display the completed plain-text count");
  assert.equal(await liveFrame.evaluate((node) => getComputedStyle(node).pointerEvents), "auto", "clean preview must route pointer input to the real Phaser iframe");
  const liveCanvas = liveFrame.contentFrame().locator("canvas");
  const liveCanvasBounds = await liveCanvas.boundingBox();
  assert.ok(liveCanvasBounds?.width > 0, "the real Phaser canvas must have measurable preview bounds");
  const previewScale = liveCanvasBounds.width / 1120;
  await liveCanvas.evaluate((node) => { window.__hudCanvasPointerDowns = 0; node.addEventListener("pointerdown", () => { window.__hudCanvasPointerDowns += 1; }); });
  await liveCanvas.click({ position: { x: 1060 * previewScale, y: 30 * previewScale } });
  assert.equal(await liveCanvas.evaluate(() => window.__hudCanvasPointerDowns), 1, "the real Phaser canvas must receive settings-menu clicks in clean preview");
  const settingsOpen = await liveFrame.contentFrame().locator("body").evaluate(() => {
    const scene = window.__farmStudioBattleHudScene;
    return { open: scene?.battleMenuOpen, visible: scene?.battleMenuLayer?.visible };
  });
  assert.deepEqual(settingsOpen, { open: true, visible: true }, "the actual settings menu must open inside the editor's clean preview");
  await liveCanvas.click({ position: { x: 1060 * previewScale, y: 30 * previewScale } });
  const settingsClosed = await liveFrame.contentFrame().locator("body").evaluate(() => {
    const scene = window.__farmStudioBattleHudScene;
    return { open: scene?.battleMenuOpen, visible: scene?.battleMenuLayer?.visible };
  });
  assert.deepEqual(settingsClosed, { open: false, visible: false }, "the actual settings menu must close again inside the editor");
  await liveCanvas.click({ position: { x: 1060 * previewScale, y: 30 * previewScale } });
  const settingsMenuReopened = await liveFrame.contentFrame().locator("body").evaluate(() =>
    window.__farmStudioBattleHudScene?.battleMenuOpen === true
  );
  assert.equal(settingsMenuReopened, true, "the single Menu control must reopen before selecting its Settings action");
  await liveCanvas.click({ position: { x: 1012 * previewScale, y: 150 * previewScale } });
  await page.waitForFunction(() => {
    const iframe = document.querySelector(".bh-live-battle");
    const pause = iframe?.contentWindow?.__farmStudioBattleHudScene?.scene?.manager?.getScene?.("PauseScene");
    return pause?.scene?.isActive() && pause.menuMode === "settings";
  }, null, { timeout: 10000 });
  assert.equal(await liveCanvas.evaluate(() => window.__hudCanvasPointerDowns), 4, "the Menu control and its real Settings item must receive four canvas interactions");
  const audioSettingsOpen = await liveFrame.contentFrame().locator("body").evaluate(() => {
    const pause = window.__farmStudioBattleHudScene?.scene?.manager?.getScene?.("PauseScene");
    return {
      active: Boolean(pause?.scene?.isActive()),
      mode: pause?.menuMode,
      controls: pause?.children?.list?.filter((item) => item?.input?.enabled).length || 0
    };
  });
  assert.equal(audioSettingsOpen.active, true, "the real pause/settings scene must open inside the editor preview");
  assert.equal(audioSettingsOpen.mode, "settings", "the menu action must open the audio settings directly");
  assert.ok(audioSettingsOpen.controls >= 6, "the audio settings must expose working volume controls");
  await liveCanvas.click({ position: { x: 700 * previewScale, y: 284 * previewScale } });
  const volumeChanged = await liveFrame.contentFrame().locator("body").evaluate(() => {
    const pause = window.__farmStudioBattleHudScene?.scene?.manager?.getScene?.("PauseScene");
    return pause?.temporaryAudioOverrides?.musicVolume;
  });
  assert.equal(volumeChanged, 75, "the real audio settings must change the temporary music volume in Studio playtest");
  await liveCanvas.click({ position: { x: 560 * previewScale, y: 520 * previewScale } });
  const audioSettingsClosed = await liveFrame.contentFrame().locator("body").evaluate(() => {
    const pause = window.__farmStudioBattleHudScene?.scene?.manager?.getScene?.("PauseScene");
    return { active: Boolean(pause?.scene?.isActive()), mode: pause?.menuMode };
  });
  assert.deepEqual(audioSettingsClosed, { active: true, mode: "pause" }, "the audio settings BACK control must return to the pause menu");
  await liveCanvas.click({ position: { x: 560 * previewScale, y: 235 * previewScale } });
  await page.waitForFunction(() => {
    const scene = document.querySelector(".bh-live-battle")?.contentWindow?.__farmStudioBattleHudScene;
    const pause = scene?.scene?.manager?.getScene?.("PauseScene");
    return pause && !pause.scene.isActive() && scene.isPaused === false;
  }, null, { timeout: 10000 });
  const pauseClosed = await liveFrame.contentFrame().locator("body").evaluate(() => {
    const pause = window.__farmStudioBattleHudScene?.scene?.manager?.getScene?.("PauseScene");
    const battle = window.__farmStudioBattleHudScene;
    return { active: Boolean(pause?.scene?.isActive()), paused: battle?.isPaused };
  });
  assert.deepEqual(pauseClosed, { active: false, paused: false }, "the real pause menu RESUME control must return to the live battle");
  await page.waitForTimeout(250);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: new URL("stage-1-live-phaser-editor-clean-preview.png", outputDirectory).pathname, fullPage: false });

  // Persist the edited real Phaser card, reload Studio, and verify the same
  // position and dimensions are restored from the browser's durable draft.
  const saveButton = page.getByRole("button", { name: "حفظ محلي" });
  assert.equal(await saveButton.isEnabled(), true, "Studio save must be enabled after entering clean preview");
  await saveButton.click();
  try {
    await page.waitForFunction(() =>
      document.querySelector(".bh-notice")?.textContent?.includes("تم حفظ المسودة"), null, { timeout: 10000 });
  } catch (error) {
    const saveDiagnostic = await page.evaluate(() => ({
      notice: document.querySelector(".bh-notice")?.textContent || null,
      saveDisabled: document.querySelector(".bh-head button")?.disabled ?? null,
      toolbarText: document.querySelector(".bh-toolbar")?.innerText?.slice(0, 1200) || null
    }));
    console.error("Battle HUD draft save diagnostic", JSON.stringify(saveDiagnostic));
    await page.screenshot({ path: new URL("stage-1-live-phaser-save-diagnostic.png", outputDirectory).pathname, fullPage: false }).catch(() => {});
    throw error;
  }
  const saveNotice = await page.locator(".bh-notice").textContent();
  assert.match(saveNotice || "", /تم حفظ المسودة/, "Studio draft save failed: " + (saveNotice || "no notice"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".bh-live-battle").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForFunction(() =>
    document.querySelector(".bh-stage-top span")?.textContent?.includes("اتصال Phaser جاهز"), null, { timeout: 30000 });
  const persistedPumpkin = page.locator('.bh-object[data-plant-id="p009"]');
  await persistedPumpkin.waitFor({ state: "visible", timeout: 10000 });
  // The iframe ready handshake can precede its first postMessage layout
  // application. Wait until the real Phaser binding reflects the saved
  // geometry rather than sampling its initial default card dimensions.
  await page.waitForFunction(({ x, y, width, height }) => {
    const element = document.querySelector('.bh-object[data-plant-id="p009"]');
    const bounds = element?.getBoundingClientRect();
    return bounds &&
      Math.abs(bounds.x - x) < 3 &&
      Math.abs(bounds.y - y) < 3 &&
      Math.abs(bounds.width - width) < 3 &&
      Math.abs(bounds.height - height) < 3;
  }, afterGroupResize, { timeout: 30000 });
  const persistedBounds = await persistedPumpkin.boundingBox();
  assert.ok(persistedBounds, "saved Pumpkin card must be restored in the editor after reload");
  assert.ok(Math.abs(persistedBounds.x - afterGroupResize.x) < 3, "saved Pumpkin X position must survive a full editor reload");
  assert.ok(Math.abs(persistedBounds.y - afterGroupResize.y) < 3, "saved Pumpkin Y position must survive a full editor reload");
  assert.ok(Math.abs(persistedBounds.width - afterGroupResize.width) < 3, "saved Pumpkin width must survive a full editor reload");
  assert.ok(Math.abs(persistedBounds.height - afterGroupResize.height) < 3, "saved Pumpkin height must survive a full editor reload");

  // Switching stages must reload the actual Phaser scene for the selected stage.
  await page.locator(".bh-toolbar select").selectOption("2");
  await page.locator(".bh-stage-unavailable").waitFor({ state: "visible", timeout: 10000 });
  assert.match(await page.locator(".bh-stage-top b").textContent(), /المرحلة 2/, "the editor heading must reflect the selected stage");
  assert.equal(await page.locator(".bh-live-battle").count(), 0, "an unconfigured stage must not display a fake or permanently loading Phaser scene");
  assert.match(await page.locator(".bh-stage-unavailable").textContent(), /غير مهيأة/, "an unconfigured stage must be clearly identified");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: new URL("stage-2-live-phaser-editor-preview.png", outputDirectory).pathname, fullPage: false });
  await page.locator(".bh-toolbar select").selectOption("1");
  await page.locator(".bh-live-battle").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForFunction(() =>
    document.querySelector(".bh-stage-top span")?.textContent?.includes("اتصال Phaser جاهز"), null, { timeout: 30000 });
  await page.waitForFunction(() => {
    const scene = document.querySelector(".bh-live-battle")?.contentWindow?.__farmStudioBattleHudScene;
    const cards = scene?.studioHudElementBindings?.filter(element => element.id.startsWith("plant-card-")) || [];
    return cards.length === 4 && cards.every(card => card.plantTextureKey && card.plantArtworkVisible);
  }, null, { timeout: 30000 });
  assert.match(await page.locator(".bh-stage-top b").textContent(), /المرحلة 1/, "returning from Stage 2 must restore the configured Stage 1 preview");
  assert.equal(await page.locator(".bh-live-battle").count(), 1, "returning to Stage 1 must restore exactly one real Phaser iframe");
  const restoredSceneState = await page.locator(".bh-live-battle").contentFrame().locator("body").evaluate(() => {
    const scene = window.__farmStudioBattleHudScene;
    const cards = Object.entries(scene.plantCardsByType || {}).map(([type, card]) => {
      const artwork = card.getData("plantArtwork");
      const cost = card.getData("plantCost");
      const source = artwork?.texture?.getSourceImage?.();
      return {
        type,
        containerVisible: card.visible,
        containerAlpha: card.alpha,
        artwork: { visible: artwork?.visible, alpha: artwork?.alpha, texture: artwork?.texture?.key, textureExists: artwork?.texture?.key ? scene.textures.exists(artwork.texture.key) : false, displayWidth: artwork?.displayWidth, displayHeight: artwork?.displayHeight, sourceWidth: source?.naturalWidth || source?.width || 0, sourceHeight: source?.naturalHeight || source?.height || 0 },
        cost: { visible: cost?.visible, alpha: cost?.alpha, text: cost?.text }
      };
    });
    return {
      stage: scene.stageNumber,
      farmer: { visible: scene.caveman?.visible, alpha: scene.caveman?.alpha, spriteVisible: scene.cavemanVisual?.visible, spriteAlpha: scene.cavemanVisual?.alpha, texture: scene.cavemanVisual?.texture?.key, textureExists: scene.textures.exists(scene.cavemanVisual?.texture?.key || ""), displayWidth: scene.cavemanVisual?.displayWidth, displayHeight: scene.cavemanVisual?.displayHeight, sourceWidth: scene.cavemanVisual?.texture?.getSourceImage?.()?.naturalWidth || 0, sourceHeight: scene.cavemanVisual?.texture?.getSourceImage?.()?.naturalHeight || 0 },
      energy: { visible: scene.energyValueText?.visible, alpha: scene.energyValueText?.alpha, text: scene.energyValueText?.text },
      counters: (scene.hudValueTexts || []).map(item => ({ visible: item.visible, alpha: item.alpha, text: item.text })),
      cards
    };
  });
  process.stdout.write("Restored Stage 1 visual state: " + JSON.stringify(restoredSceneState) + "\\n");
  assert.equal(restoredSceneState.cards.length, 4, "returning to Stage 1 must restore all four real plant cards: " + JSON.stringify(restoredSceneState));
  assert.ok(restoredSceneState.cards.every(card => card.containerVisible && card.containerAlpha > 0.5 &&
    card.artwork.visible && card.artwork.alpha > 0.5 && card.artwork.textureExists &&
    card.cost.visible && card.cost.alpha > 0.5),
  "returning to Stage 1 must restore visible plant artwork and costs without card-name labels: " + JSON.stringify(restoredSceneState.cards));
  assert.ok(restoredSceneState.farmer.visible && restoredSceneState.farmer.spriteVisible &&
    restoredSceneState.farmer.textureExists, "returning to Stage 1 must restore the real farmer sprite: " + JSON.stringify(restoredSceneState.farmer));
  assert.ok(restoredSceneState.energy.visible && restoredSceneState.energy.text === "150" &&
    restoredSceneState.counters.every(item => item.visible && item.text),
  "returning to Stage 1 must restore all live HUD counter labels and values: " + JSON.stringify({ energy: restoredSceneState.energy, counters: restoredSceneState.counters }));
  // Wait for the iframe renderer to paint the restored objects before capturing pixels.
  await page.locator(".bh-live-battle").contentFrame().locator("canvas").evaluate(node =>
    new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: new URL("stage-1-live-phaser-editor-after-stage-switch.png", outputDirectory).pathname, fullPage: false });
  await page.locator(".bh-live-battle").contentFrame().locator("canvas").screenshot({ path: new URL("stage-1-live-phaser-editor-after-stage-switch-canvas.png", outputDirectory).pathname });

  assert.deepEqual(pageErrors, [], "browser reported uncaught JavaScript errors");
  assert.deepEqual(consoleErrors, [], "browser console reported errors while rendering real HUD elements: " + JSON.stringify({ httpErrors, requestFailures }));
  assert.deepEqual(httpErrors, [], "browser received HTTP error responses: " + JSON.stringify(httpErrors));
  assert.deepEqual(requestFailures, [], "browser had failed network requests: " + JSON.stringify(requestFailures));
  process.stdout.write("Live Battle HUD browser integration passed: Stage 1 Pumpkin texture/cost, energy 150, wave 2/5, defeated 0/8, settings/audio, real Phaser canvas, and screenshots.\n");
} finally {
  await browser.close();
}
