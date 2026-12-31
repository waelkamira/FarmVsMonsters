import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { importManifestFarmers } from "../game/studio/assetLibraryImport.mjs";

const outputDirectory = new URL("../artifacts/stage-campaign/", import.meta.url);
await mkdir(outputDirectory, { recursive: true });
const svg = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="18" fill="#dcebd4"/><circle cx="48" cy="36" r="20" fill="#5b9b52"/><path d="M48 54V84" stroke="#315b36" stroke-width="8" stroke-linecap="round"/></svg>');
const registry = JSON.parse(await readFile(new URL("../game/data/studioAssetRegistry.json", import.meta.url), "utf8"));
const actualPlants = ["fire-pepper", "p002", "p008", "p009"].map(id => {
  const asset = registry.assets.find(entry => entry.id === id && entry.type === "plant");
  assert.ok(asset?.path && (asset.spriteSheet === true || (Array.isArray(asset.atlasFrames) && asset.atlasFrames.length)), "real Stage 1 plant artwork must exist in the Studio registry: " + id);
  return { ...asset, previewUrl: "/api/studio/assets?preview=" + encodeURIComponent(asset.path) };
});
const manifest = JSON.parse(await readFile(new URL("../public/assets/asset-manifest.json", import.meta.url), "utf8"));
const farmerImport = importManifestFarmers({ version: 1, assets: [], deletedAssetIds: [] }, manifest, "2026-12-29T00:00:00.000Z");
const actualFarmer = farmerImport.registry.assets.find(asset => asset.id === "farmer-default" && asset.type === "farmer");
const actualMonster = registry.assets.find(asset => asset.id === "m007" && asset.type === "monster");
assert.ok(actualFarmer?.path, "the real built-in farmer must be imported from the existing manifest");
assert.ok(actualMonster?.path && Array.isArray(actualMonster.atlasFrames) && actualMonster.atlasFrames.length, "the real Stage 1 monster atlas must exist in the Studio registry");
const actualRosterPaths = new Set([...actualPlants, actualMonster, actualFarmer].map(asset => new URL(asset.path, "http://127.0.0.1").pathname));
const assets = [
  ...actualPlants.map(asset => ({ ...asset, previewUrl: "/api/studio/assets?preview=" + encodeURIComponent(asset.path) })),
  { ...actualMonster, previewUrl: "/api/studio/assets?preview=" + encodeURIComponent(actualMonster.path) },
  { ...actualFarmer, previewUrl: "/api/studio/assets?preview=" + encodeURIComponent(actualFarmer.path) }
];
const stageConfig = {
  version: 1,
  storage: "github",
  sha: "visual-stage-campaign-fixture",
  stages: {
    "1": {
      plants: actualPlants.map((asset, index) => ({ id: asset.id, count: [22, 6, 5, 7][index], visible: true, enabled: true, unlocked: true })),
      monsters: [{ key: "monster-group-1", id: actualMonster.id, count: 3, wave: 1, enabled: true }],
      farmerId: actualFarmer.id,
      plantsConfigured: true,
      monstersConfigured: true,
      published: true
    },
    "2": {
      plants: [{ id: actualPlants[0].id, count: 1, visible: true, enabled: true, unlocked: true }],
      monsters: [{ key: "monster-group-2", id: actualMonster.id, count: 2, wave: 1, enabled: true }],
      farmerId: actualFarmer.id,
      plantsConfigured: true,
      monstersConfigured: true,
      published: true
    },
    "3": {
      plants: [{ id: actualPlants[0].id, count: 1, visible: true, enabled: true, unlocked: true }],
      monsters: [{ key: "monster-group-3", id: actualMonster.id, count: 2, wave: 1, enabled: true }],
      farmerId: actualFarmer.id,
      plantsConfigured: true,
      monstersConfigured: true,
      published: false
    }
  }
};
const publishedStages = Object.fromEntries(Array.from({ length: 24 }, (_, index) => {
  const id = String(index + 1);
  return [id, { published: id === "1", plants: id === "1" ? actualPlants.length : 0, monsters: id === "1" ? 1 : 0, farmerId: id === "1" ? actualFarmer.id : null, stage: stageConfig.stages[id] || null }];
}));

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor: 1,
      // Production-mode Studio routes are private and trust only the proxy IP.
      // The visual test runs on the same local host allowlisted by the workflow.
      extraHTTPHeaders: { "x-real-ip": "127.0.0.1" }
    });
    const pageErrors = [];
    const assetImageResponses = new Map();
    page.on("response", response => {
      const pathname = new URL(response.url()).pathname;
      if (actualRosterPaths.has(pathname)) assetImageResponses.set(pathname, response.status());
    });
    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("console", message => { if(message.type()==="error"&&!message.text().includes("502 (Bad Gateway)")) pageErrors.push(message.text()); });
    page.on("requestfailed", request => pageErrors.push("request failed: "+request.url()+" "+(request.failure()?.errorText||"")));
    await page.route("**/api/studio/stage-encounters*", route => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify(stageConfig)
    }));
    let assetLibraryRequests = 0;
    await page.route("**/api/studio/assets*", async route => {
      if (new URL(route.request().url()).searchParams.has("preview")) {
        return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "Preview proxy unavailable for stage campaign fallback regression." }) });
      }
      assetLibraryRequests += 1;
      // The campaign parent supplies the library; any accidental duplicate request
      // returns an empty list so this test catches the stale-empty-response regression.
      const responseAssets = assetLibraryRequests === 1 ? assets : [];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets: responseAssets, storage: "github" }) });
    });
    await page.route("**/api/studio/battle-hud*", route => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify({
        layout: { version: 1, stage: 1, canvas: { width: 1120, height: 680 }, background: "/assets/studio/battle-hud/stage-1/background-1.webp", elements: [] },
        backgrounds: {
          "1": "/assets/studio/battle-hud/stage-1/background-1.webp",
          "2": "/assets/studio/battle-hud/stage-2/background-2.webp",
          "12": "/assets/studio/battle-hud/stage-12/background-12.webp",
          "24": "/assets/studio/battle-hud/stage-24/background-24.webp"
        }
      })
    }));
    await page.route("**/api/studio/stage-release*", route => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify({ stages: publishedStages, releaseSha: "visual-release-sha", latestRun: null })
    }));
    await page.route("**/assets/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/assets/backgrounds/stage-one-empty-farm.webp" || actualRosterPaths.has(url.pathname)) return route.continue();
      return route.fulfill({
        status: 200, contentType: "image/svg+xml", body: decodeURIComponent(svg.split(",")[1])
      });
    });

    await page.goto("http://127.0.0.1:3000/studio/stages", { waitUntil: "domcontentloaded", timeout: 60000 });
    try {
      await page.locator(".sc-stage").first().waitFor({ state: "visible", timeout: 10000 });
      await page.locator(".sc-empty-selection").waitFor({ state: "visible", timeout: 10000 });
    } catch (error) {
      console.error("Stage campaign page diagnostic", {
        url: page.url(),
        title: await page.title(),
        body: (await page.locator("body").innerText()).slice(0, 4000),
        pageErrors
      });
      throw error;
    }
    assert.equal(await page.locator(".sc-stage").count(), 24, "exactly 24 stage rows must render");
    const firstStageRowHeight = await page.locator(".sc-stage-toggle").first().evaluate(element => element.getBoundingClientRect().height);
    assert.ok(firstStageRowHeight >= 55, "stage rows must remain tall enough to read");
    const stageListScrolls = await page.locator(".sc-stage-list").evaluate(element => element.scrollHeight > element.clientHeight);
    assert.equal(stageListScrolls, true, "the 24-stage list must scroll rather than compressing every row");
    assert.equal(await page.locator(".sc-stage-panel").count(), 0, "all stage details must be collapsed on initial load");
    assert.equal(await page.locator(".sc-stage.is-open").count(), 0, "no stage is expanded on initial load");
    await page.locator(".sc-stage").first().locator(".sc-stage-toggle").click();
    await page.locator("#stage-panel-1").waitFor({ state: "visible" });
    assert.equal(await page.locator(".sc-stage-panel").count(), 1, "selecting Stage 1 opens its detail panel");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".sc-stage-toggle"), "::before").backgroundImage.includes("stage-1/background-1.webp"));
    assert.match(await page.locator(".sc-battlefield-preview").evaluate(element => getComputedStyle(element).backgroundImage), /stage-1\/background-1\.webp/, "Stage 1 battlefield preview must use the exact saved Battle HUD background");
    assert.equal(await page.locator(".sc-battlefield-preview").evaluate(element => getComputedStyle(element).backgroundSize), "100% 100%", "battlefield preview must preserve the complete Battle HUD image without cropping");
    assert.equal(await page.locator(".sc-battlefield-preview").evaluate(element => getComputedStyle(element).aspectRatio), "1120 / 680", "battlefield preview must use the exact Battle HUD canvas ratio");
    assert.match(await page.locator(".sc-stage").nth(1).locator(".sc-stage-toggle").evaluate(element => getComputedStyle(element, "::before").backgroundImage), /stage-2\/background-2\.webp/, "each stage list thumbnail must use its own Battle HUD background");
    assert.equal(await page.locator(".sc-stage-toggle").first().evaluate(element => getComputedStyle(element, "::before").backgroundSize), "100% 100%", "stage thumbnails must show the complete uploaded image without cropping");
    assert.equal(await page.locator(".sc-stage-roster-preview--plants .sc-asset-chip").count(), 4, "all four assigned Stage 1 plant library artworks must be visible in the roster preview");
    assert.equal(await page.locator(".sc-stage-roster-preview--monsters .sc-asset-chip").count(), 1, "Stage 1 monster library artwork must be visible in its roster preview");
    assert.equal(await page.locator(".sc-stage-farmer-card").count(), 1, "the assigned farmer library artwork must be visible in its roster preview");
    assert.ok(await page.locator(".sc-stage-roster-preview--plants .studio-atlas-first-frame").count() >= 3, "the three atlas-backed Stage 1 plants must render first-frame canvases; the legacy sprite-sheet plant must render its source artwork");
    assert.ok(await page.locator(".sc-stage-roster-preview--monsters .studio-atlas-first-frame").count() >= 1, "real monster atlas must render its first-frame canvas");
    assert.equal(await page.locator(".sc-stage-farmer-art .is-sprite-sheet").count(), 1, "farmer preview must render its sprite-sheet thumbnail");
    await page.waitForFunction(({ farmerPath, rosterPaths }) => {
      const monster = document.querySelector(".sc-stage-roster-preview--monsters .studio-atlas-first-frame");
      const farmer = document.querySelector(".sc-stage-farmer-art .is-sprite-sheet");
      if (!monster || !farmer) return false;
      const rect = monster.getBoundingClientRect();
      const pixels = monster.getContext("2d")?.getImageData(0, 0, monster.width, monster.height).data;
      const farmerBackground = getComputedStyle(farmer).backgroundImage;
      const loadedPaths = performance.getEntriesByType("resource").map(entry => new URL(entry.name).pathname);
      return rect.width > 0 && rect.height > 0 && pixels && pixels.some((value, index) => index % 4 === 3 && value > 0) && farmerBackground.includes(farmerPath) && rosterPaths.every(path => loadedPaths.includes(path));
    }, { farmerPath: actualFarmer.path, rosterPaths: [...actualRosterPaths] }, { timeout: 10000 });
    for (const assetPath of actualRosterPaths) {
      assert.equal(assetImageResponses.get(assetPath), 200, "real roster image must load successfully: " + assetPath);
    }
    assert.equal(assetLibraryRequests, 1, "the embedded roster must reuse the parent asset library instead of issuing a duplicate request");
    assert.equal(await page.locator(".sc-stage-farmer-art .is-sprite-sheet").evaluate((element, farmerPath) => getComputedStyle(element).backgroundImage.includes(farmerPath), actualFarmer.path), true, "farmer thumbnail must fall back to its original animation-sheet path when GitHub preview requests fail");

    const actionPalette = await page.evaluate(() => ({
      preview: getComputedStyle(document.querySelector(".sc-preview-button")).backgroundImage,
      save: getComputedStyle(document.querySelector(".sc-secondary-action")).backgroundImage,
      panelBorder: getComputedStyle(document.querySelector(".sc-stage-panel")).borderTopColor
    }));
    assert.ok(actionPalette.preview.includes("rgb(128, 223, 35)"), "preview action must use the farm-green reference gradient");
    assert.ok(actionPalette.save.includes("rgb(143, 229, 58)"), "save action must use the farm-green reference gradient");
    assert.equal(actionPalette.panelBorder, "rgb(154, 92, 49)", "Stage 1 main frame must use the warm wood border");
    const stageSurfacePalette = await page.evaluate(() => ({
      panel: getComputedStyle(document.querySelector(".sc-stage-panel")).backgroundImage,
      preview: getComputedStyle(document.querySelector(".sc-preview-card")).backgroundImage,
      recipe: getComputedStyle(document.querySelector(".sc-recipe-card")).backgroundImage
    }));
    console.log("Stage campaign surface palette", JSON.stringify(stageSurfacePalette));
    for (const [surface, background] of Object.entries(stageSurfacePalette)) {
      assert.ok(background.includes("rgb(51, 35, 44)"), surface + " must use the dark plum reference surface");
    }

    if (viewport.width > 900) {
      const bounds = await page.evaluate(() => {
        const rect = selector => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          sidebar: rect(".sc-sidebar"), main: rect(".sc-main"),
          preview: rect(".sc-preview-card"), recipe: rect(".sc-recipe-card"),
          plants: rect(".sc-roster-placeholder-grid .sc-placeholder-panel:nth-child(1)"),
          farmer: rect(".sc-roster-placeholder-grid .sc-placeholder-panel:nth-child(3)"),
          save: rect(".sc-secondary-action"), publish: rect(".sc-publish-button"),
          brand: rect(".sc-brand"), nav: rect(".sc-main-nav"), actions: rect(".sc-topbar-actions")
        };
      });
      assert.ok(bounds.sidebar.left < bounds.main.left, "stage list must occupy the left rail");
      assert.ok(bounds.preview.left < bounds.recipe.left, "battlefield preview must be left of the recipe panel");
      assert.ok(bounds.plants.left < bounds.farmer.left, "plant panel must be left of the farmer panel");
      assert.ok(bounds.save.left < bounds.publish.left, "save action must be left of publish action");
      assert.ok(bounds.brand.left < bounds.nav.left && bounds.nav.left < bounds.actions.left, "brand, navigation, and Studio controls must follow the reference header order");
    }

    assert.equal(await page.locator(".sc-stage.is-open").count(), 1, "Stage 1 remains selected after the user opens it");
    assert.match(await page.locator(".sc-stage").nth(23).locator(".sc-difficulty").innerText(), /24\s*\/\s*24/, "difficulty must reach 24/24 at stage 24");
    assert.equal(await page.locator(".sc-stage").first().locator(".sc-published-mark.is-published").count(), 1, "production-published stage must show a green check");
    assert.equal(await page.locator(".sc-stage").nth(1).locator(".sc-published-mark.is-published").count(), 0, "unpublished stage must not show a green check");

    await page.locator(".sc-stage").nth(1).locator(".sc-stage-toggle").click();
    await page.locator("#stage-panel-2").waitFor({ state: "visible" });
    assert.match(await page.locator(".sc-stage-panel .sc-battlefield-preview").evaluate(element => getComputedStyle(element).backgroundImage), /stage-2\/background-2\.webp/, "Stage 2 detail preview must use its own Battle HUD background");

    await page.locator(".sc-stage").nth(11).locator(".sc-stage-toggle").click();
    await page.locator("#stage-panel-12").waitFor({ state: "visible" });
    assert.match(await page.locator(".sc-stage-panel .sc-battlefield-preview").evaluate(element => getComputedStyle(element).backgroundImage), /stage-12\/background-12\.webp/, "Stage 12 detail preview must use its own Battle HUD background");

    await page.locator(".sc-stage").nth(23).locator(".sc-stage-toggle").click();
    await page.locator("#stage-panel-24").waitFor({ state: "visible" });
    assert.match(await page.locator(".sc-stage-panel .sc-battlefield-preview").evaluate(element => getComputedStyle(element).backgroundImage), /stage-24\/background-24\.webp/, "Stage 24 detail preview must use its own Battle HUD background");

    await page.locator(".sc-stage").nth(2).locator(".sc-stage-toggle").click();
    await page.locator("#stage-panel-3").waitFor({ state: "visible" });
    assert.equal(await page.locator(".sc-main .sc-publish-button").isDisabled(), true, "stage 3 cannot publish while stage 2 is not published");
    await page.locator(".sc-stage").first().locator(".sc-stage-toggle").click();
    await page.locator("#stage-panel-1").waitFor({ state: "visible" });

    const rosterSections = page.locator(".sc-roster-placeholder-grid section");
    assert.equal(await rosterSections.count(), 3, "Stage 1 must keep separate plant, monster, and farmer panels");
    assert.equal(await page.locator(".sc-stage-roster-preview--plants .sc-asset-chip").count(), 4, "all four assigned plants must appear in the Stage 1 roster");
    assert.equal(await page.locator(".sc-stage-roster-preview--monsters .sc-asset-chip").count(), 1, "the assigned monster group must appear in the Stage 1 roster");
    assert.equal(await page.locator(".sc-stage-farmer-card").count(), 1, "the assigned farmer must appear in the Stage 1 roster");
    assert.equal(await page.locator(".sc-battlefield-preview img").count(), 0, "empty battlefield preview must not render character sprites");
    assert.ok(await page.locator(".sc-roster-placeholder-grid .studio-atlas-first-frame").count() >= 4, "the roster must show all three real plant atlases and the real monster atlas");
    assert.equal(await page.locator(".sc-stage-farmer-art .is-sprite-sheet").count(), 1, "the farmer panel must show exactly one real farmer sprite-sheet artwork");
    assert.equal(await page.locator(".sc-editor-details[open]").count(), 0, "the full character editor remains collapsed until explicitly opened");
    assert.equal(await page.locator(".sc-editor-details .stage-roster-embedded").count(), 1, "the actual roster editor must stay mounted so collapsing details cannot discard its draft");
    assert.equal(await page.locator(".sc-editor-details .stage-roster-embedded").isVisible(), false, "the mounted roster editor must remain visually collapsed until explicitly opened");
    assert.match(await page.locator(".sc-battlefield-preview").evaluate(element => getComputedStyle(element).backgroundImage), /stage-1\/background-1\.webp/, "preview must use the saved Stage 1 Battle HUD artwork");
    assert.equal(await page.locator(".studio-global-nav").evaluate(element => getComputedStyle(element).display), "none", "the page-specific reference navigation replaces the generic Studio navigation");
    if (viewport.width <= 620) {
      assert.equal(await page.locator(".sc-main-nav a").count(), 5, "all five mobile navigation links must render");
      const mobileNavigation = await page.locator(".sc-main-nav").evaluate(element => ({ clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }));
      assert.ok(mobileNavigation.scrollWidth <= mobileNavigation.clientWidth + 1, "mobile navigation links must fit on their own row");
      const mobileStageColumns = await page.locator(".sc-stage-list").evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length);
      assert.equal(mobileStageColumns, 1, "the 24 stages must remain in one vertical column on mobile");
    }
    const overflowDiagnostics = await page.evaluate(() => {
      const width = window.innerWidth;
      const offenders = [...document.querySelectorAll("body *")].map(element => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          className: String(element.className || "").slice(0, 100),
          left: Math.round(rect.left * 10) / 10,
          right: Math.round(rect.right * 10) / 10,
          width: Math.round(rect.width * 10) / 10
        };
      }).filter(item => item.right > width + 0.5 || item.left < -0.5).sort((a, b) => b.right - a.right).slice(0, 12);
      return {
        innerWidth: width,
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        offenders
      };
    });
    console.log("Stage campaign horizontal overflow", JSON.stringify({ viewport, ...overflowDiagnostics }));
    await page.screenshot({
      path: new URL("stage-campaign-" + viewport.width + "x" + viewport.height + ".png", outputDirectory).pathname,
      fullPage: true
    });
    assert.ok(overflowDiagnostics.scrollWidth <= overflowDiagnostics.innerWidth + 1, "stage editor must not overflow horizontally");

    await page.locator(".sc-editor-details > summary").click();
    await page.locator(".sc-editor-details[open]").waitFor({ state: "visible" });
    const rosterEditor = page.locator(".stage-roster-embedded");
    await rosterEditor.waitFor({ state: "visible" });
    assert.equal(assetLibraryRequests, 1, "the embedded editor must reuse the parent asset library instead of issuing a duplicate request");
    await page.getByText(actualPlants[0].name, { exact: true }).first().waitFor({ state: "visible" });
    assert.equal(await rosterEditor.locator(".stage-roster-list .stage-roster-asset").count(), 4,
      "stage roster rows must render all four assigned plants from the parent library");
    assert.ok(await rosterEditor.locator(".stage-roster-list .stage-roster-asset .studio-atlas-first-frame").count() >= 3,
      "stage roster rows must render all three atlas-backed plant thumbnails");
    await page.waitForFunction(() => {
      const thumbnails = [...document.querySelectorAll(".stage-roster-list .stage-roster-asset .studio-atlas-first-frame")];
      return thumbnails.length >= 3 && thumbnails.every(canvas => {
        if (canvas.width < 1 || canvas.height < 1) return false;
        const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
        if (!pixels) return false;
        for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 0) return true;
        return false;
      });
    }, null, { timeout: 10000 });
    await page.locator(".stage-roster-kind-tabs button").nth(1).click();
    await page.getByText(actualMonster.name, { exact: true }).first().waitFor({ state: "visible" });
    await page.locator(".stage-roster-kind-tabs button").first().click();
    await page.getByText(actualFarmer.name, { exact: true }).first().waitFor({ state: "visible" });
    await page.locator(".stage-roster-farmer-library .stage-roster-asset-grid").waitFor({ state: "visible" });
    await page.locator(".stage-roster-picker:not(.stage-roster-farmer-library) .stage-roster-asset-grid").waitFor({ state: "visible" });
    const embeddedPalette = await rosterEditor.evaluate(shell => {
      const read = selector => {
        const element = shell.querySelector(selector);
        if (!element) throw new Error("Missing embedded palette surface: " + selector);
        const style = getComputedStyle(element);
        return { background: style.backgroundColor, image: style.backgroundImage, color: style.color };
      };
      return {
        toolbar: read(".stage-roster-toolbar"),
        picker: read(".stage-roster-picker"),
        list: read(".stage-roster-list"),
        tabs: read(".stage-roster-kind-tabs"),
        farmerLibrary: read(".stage-roster-farmer-library"),
        farmerCard: read(".stage-roster-farmer-library .stage-roster-asset-card"),
        farmerImage: read(".stage-roster-farmer-library .stage-roster-image")
      };
    });
    for (const surface of ["toolbar", "picker", "list", "tabs"]) {
      assert.match(embeddedPalette[surface].image, /rgb\(43, 36, 24\)/, surface + " must retain the dark bronze Studio editor surface");
    }
    assert.equal(embeddedPalette.toolbar.color, "rgb(245, 232, 201)", "embedded editor text must retain the Studio parchment color");
    assert.match(embeddedPalette.farmerLibrary.image, /rgb\(43, 36, 24\)/, "farmer library must retain the dark Studio editor surface");
    assert.equal(embeddedPalette.farmerCard.background, "rgb(23, 23, 15)", "farmer cards must retain the dark Studio surface");
    assert.match(embeddedPalette.farmerImage.image, /rgb\(73, 64, 42\)/, "farmer artwork must retain the olive thumbnail frame");
    assert.equal(await rosterEditor.locator(".stage-roster-farmer-library .stage-roster-asset-card.is-selected").count(), 1, "the assigned farmer must be visibly selected in its library");
    const disabledRosterButton = await rosterEditor.locator("button:disabled").first().evaluate(element => { const style = getComputedStyle(element); return { opacity: style.opacity, background: style.backgroundColor, color: style.color }; });
    assert.equal(disabledRosterButton.opacity, "1", "disabled embedded controls must not fade the Studio palette into grey");
    assert.equal(disabledRosterButton.background, "rgb(40, 35, 23)", "disabled embedded controls must use the dark Studio surface");
    assert.equal(disabledRosterButton.color, "rgb(185, 169, 129)", "disabled embedded controls must retain readable muted parchment text");
    const farmerPanelBackground = await page.locator(".sc-farmer-placeholder").evaluate(element => getComputedStyle(element).backgroundImage);
    assert.notEqual(farmerPanelBackground, "none", "farmer roster panel must retain its designed wood-and-farm surface");
    assert.deepEqual(pageErrors, [], "stage editor must not produce runtime errors");
    await page.locator(".sc-editor-details > summary").click();
    await page.locator(".sc-editor-details[open]").waitFor({ state: "hidden" });
    await page.locator(".sc-stage").first().locator(".sc-stage-toggle").click();
    assert.equal(await page.locator(".sc-stage-panel").count(), 0, "selected stage can collapse cleanly");
    await page.close();
  }
} finally {
  await browser.close();
}
