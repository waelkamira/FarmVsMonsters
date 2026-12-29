import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const outputDirectory = new URL("../artifacts/studio-asset-libraries/", import.meta.url);
await mkdir(outputDirectory, { recursive: true });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="18" fill="#dcebd4"/><circle cx="48" cy="36" r="20" fill="#5b9b52"/><path d="M48 54V84" stroke="#315b36" stroke-width="8" stroke-linecap="round"/></svg>';
const assets = [
  { id: "p001", name: "نبتة الاختبار", type: "plant", status: "published", path: "/assets/plants/p001.png", previewUrl: "/api/studio/assets?preview=%2Fassets%2Fplants%2Fp001.png", rows: 2, columns: 2, frameCount: 4, spriteSheet: true, sortOrder: 1 },
  { id: "m001", name: "وحش الاختبار", type: "monster", status: "published", path: "/assets/monsters/m001.png", previewUrl: "/api/studio/assets?preview=%2Fassets%2Fmonsters%2Fm001.png", rows: 2, columns: 2, frameCount: 4, spriteSheet: true, sortOrder: 1 },
  { id: "farmer-001", name: "المزارع التجريبي", type: "farmer", status: "draft", path: "/assets/farmers/farmer-001.png", previewUrl: "/api/studio/assets?preview=%2Fassets%2Ffarmers%2Ffarmer-001.png", rows: 2, columns: 2, frameCount: 4, spriteSheet: true, atlasFormat: "sprite-sheet-json", atlasFrameConfig: { frameWidth: 96, frameHeight: 96 }, sortOrder: 1 }
];

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor: 1,
      extraHTTPHeaders: { "x-real-ip": "127.0.0.1" }
    });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("console", message => { if (message.type() === "error" && !message.text().includes("502 (Bad Gateway)")) pageErrors.push(message.text()); });
    page.on("requestfailed", request => pageErrors.push("request failed: " + request.url() + " " + (request.failure()?.errorText || "")));
    await page.route("**/api/studio/session*", route => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, storage: "local" })
    }));
    await page.route("**/api/studio/assets*", async route => {
      if (new URL(route.request().url()).searchParams.has("preview")) {
        console.log("Intercepted preview request", route.request().url());
        return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "Preview proxy unavailable for fallback regression." }) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets, storage: "local", syncStates: [], gitStatus: null }) });
    });
    await page.route("**/assets/**", route => route.fulfill({
      status: 200, contentType: "image/svg+xml", body: svg
    }));

    await page.goto("http://127.0.0.1:3000/studio", { waitUntil: "networkidle" });
    await page.locator(".studio-library-tabs").waitFor({ state: "visible", timeout: 10000 });
    assert.equal(await page.locator(".studio-library-tab").count(), 4, "all-assets plus the three character libraries must be visible");
    assert.equal(await page.locator(".studio-library-tab[aria-pressed=true]").count(), 1, "exactly one library tab must be active");
    await page.locator(".studio-asset-row").nth(2).waitFor({ state: "visible", timeout: 10000 });
    assert.equal(await page.locator(".studio-asset-row").count(), 3, "the shared registry fixture must render all three character assets");

    const libraryTabs = [
      { index: 1, type: "plant", name: "نبتة الاختبار" },
      { index: 2, type: "monster", name: "وحش الاختبار" },
      { index: 3, type: "farmer", name: "المزارع التجريبي" }
    ];
    for (const library of libraryTabs) {
      await page.locator(".studio-library-tab").nth(library.index).click();
      await page.locator('.studio-asset-row[data-asset-type="' + library.type + '"]').waitFor({ state: "visible" });
      assert.equal(await page.locator(".studio-asset-row").count(), 1, library.type + " library must filter to its own assets");
      await page.getByText(library.name, { exact: true }).first().waitFor({ state: "visible" });
    }
    const farmerTestButton = page.locator('.studio-asset-row[data-asset-type="farmer"] .studio-prepare-test-button');
    assert.equal(await farmerTestButton.count(), 1, "farmer records must expose the existing prepare-for-test action");
    assert.equal(await farmerTestButton.isEnabled(), true, "a ready draft farmer can be prepared through the existing lifecycle");
    const overflow = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth
    }));
    assert.ok(overflow.scrollWidth <= overflow.innerWidth + 1, "character libraries must not overflow horizontally");
    assert.deepEqual(pageErrors, [], "Studio character libraries must not produce browser errors");
    await page.screenshot({
      path: new URL("studio-character-libraries-" + viewport.width + "x" + viewport.height + ".png", outputDirectory).pathname,
      fullPage: true
    });
    await page.close();
  }

  const rosterPage = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    extraHTTPHeaders: { "x-real-ip": "127.0.0.1" }
  });
  const rosterErrors = [];
  rosterPage.on("pageerror", error => rosterErrors.push(error.message));
  rosterPage.on("console", message => {
    if (message.type() === "error" && !message.text().includes("502 (Bad Gateway)")) rosterErrors.push(message.text());
  });
  rosterPage.on("requestfailed", request => rosterErrors.push("request failed: " + request.url() + " " + (request.failure()?.errorText || "")));
  await rosterPage.route("**/api/studio/session*", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, storage: "local" })
  }));
  await rosterPage.route("**/api/studio/assets*", async route => {
    if (new URL(route.request().url()).searchParams.has("preview")) {
      console.log("Intercepted roster preview request", route.request().url());
      return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "Preview proxy unavailable for fallback regression." }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets, storage: "local", syncStates: [], gitStatus: null }) });
  });
  await rosterPage.route("**/api/studio/stage-encounters*", route => route.fulfill({
    status: 502, contentType: "application/json", body: JSON.stringify({ error: "تعذر تحميل إعدادات المراحل." })
  }));
  await rosterPage.route("**/assets/**", route => route.fulfill({
    status: 200, contentType: "image/svg+xml", body: svg
  }));
  await rosterPage.goto("http://127.0.0.1:3000/studio/stages/plants", { waitUntil: "networkidle" });
  await rosterPage.locator(".stage-roster-farmer-library").waitFor({ state: "visible", timeout: 10000 });
  await rosterPage.getByText("نبتة الاختبار", { exact: true }).first().waitFor({ state: "visible", timeout: 10000 });
  await rosterPage.getByText("المزارع التجريبي", { exact: true }).first().waitFor({ state: "visible", timeout: 10000 });
  const thumbnailDebug = await rosterPage.evaluate(() => Array.from(document.querySelectorAll(".stage-roster-asset-card")).map(card => ({
    name: card.innerText,
    thumbs: Array.from(card.querySelectorAll(".is-sprite-sheet")).map(el => ({ background: getComputedStyle(el).backgroundImage, cls: el.className })),
    images: Array.from(card.querySelectorAll("img")).map(img => ({ src: img.currentSrc || img.src, width: img.naturalWidth, complete: img.complete }))
  })));
  console.log("Stage roster thumbnail fallback debug", JSON.stringify(thumbnailDebug));
  await rosterPage.waitForFunction(() => {
    const plant = document.querySelector(".stage-roster-picker:not(.stage-roster-farmer-library) .stage-roster-asset-card .is-sprite-sheet");
    const farmer = document.querySelector(".stage-roster-farmer-library .stage-roster-asset-card .is-sprite-sheet");
    return plant && farmer &&
      getComputedStyle(plant).backgroundImage.includes("/assets/plants/p001.png") &&
      getComputedStyle(farmer).backgroundImage.includes("/assets/farmers/farmer-001.png");
  }, null, { timeout: 10000 });
  assert.equal(await rosterPage.locator(".stage-roster-farmer-library .stage-roster-asset-card").count(), 1,
    "the farmer library must render even when stage encounter settings fail");
  assert.equal(await rosterPage.locator(".stage-roster-picker").last().locator(".stage-roster-asset-card").count(), 1,
    "the plant library must render even when stage encounter settings fail");
  assert.equal(await rosterPage.locator(".stage-roster-farmer-library .stage-roster-asset-card").first().isDisabled(), true,
    "farmer assignment must remain read-only until stage settings load");
  assert.equal(await rosterPage.locator(".stage-roster-picker").last().locator(".stage-roster-asset-card").first().isDisabled(), true,
    "plant assignment must remain read-only until stage settings load");
  assert.equal(await rosterPage.getByRole("button", { name: "حفظ المسودة محلياً" }).isDisabled(), true,
    "saving must remain disabled while stage settings are unavailable");
  assert.equal(await rosterPage.getByRole("button", { name: "اختبار هذه المرحلة في المعركة" }).isDisabled(), true,
    "playtesting must remain disabled while stage settings are unavailable");
  assert.match(await rosterPage.locator(".stage-roster-footer [role=status]").innerText(), /إعدادات المرحلة غير متاحة/,
    "the editor must not present the empty fallback as a saved stage when settings failed");
  assert.deepEqual(rosterErrors, [], "a failed stage settings request must not break asset library rendering");
  await rosterPage.screenshot({
    path: new URL("stage-roster-libraries-stage-settings-failure-1440x1000.png", outputDirectory).pathname,
    fullPage: true
  });
  await rosterPage.close();
} finally {
  await browser.close();
}
