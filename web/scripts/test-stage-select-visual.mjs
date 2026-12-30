import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const outputDirectory = new URL("../artifacts/stage-select/", import.meta.url);
await mkdir(outputDirectory, { recursive: true });

function artwork(kind, index) {
  const palettes = kind === "plant"
    ? [["#a7d84b", "#326b37"], ["#f3d75a", "#547c32"], ["#78c9a1", "#24624e"]]
    : [["#b77a57", "#603d39"], ["#a9a0d8", "#45406e"], ["#d29b53", "#68452d"]];
  const colors = palettes[index % palettes.length];
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="180" viewBox="0 0 120 180"><rect width="120" height="180" rx="22" fill="' +
    colors[1] + '"/><circle cx="60" cy="58" r="36" fill="' + colors[0] +
    '"/><path d="M60 92 C20 105 28 142 60 150 C92 142 100 105 60 92Z" fill="' +
    colors[0] + '"/><path d="M60 150V169" stroke="#f4e9bf" stroke-width="8" stroke-linecap="round"/><circle cx="47" cy="57" r="5" fill="#263b24"/><circle cx="73" cy="57" r="5" fill="#263b24"/></svg>';
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

const plants = Array.from({ length: 10 }, (_, index) => ({
  id: "visual-plant-" + (index + 1),
  name: ["Sunroot Defender", "Mooncap Guardian", "Bramble Shield", "Amber Bloom", "Stoneleaf", "Wildberry", "Moss Lantern", "Thorn Keeper", "Glowroot", "Fern Archer"][index],
  nameAr: ["درع الجذور", "حارس الفطر", "ترس الأشواك", "زهرة العنبر", "ورقة الحجر", "التوت البري", "فانوس الطحلب", "حارس الشوك", "الجذر المتوهج", "رامية السرخس"][index],
  path: artwork("plant", index),
  combat: { energyCost: 40 + index * 10 },
  rows: 1,
  columns: 1,
  frameCount: 1
}));

const monsters = Array.from({ length: 4 }, (_, index) => ({
  id: "visual-monster-" + (index + 1),
  name: ["Cave Brute", "Moss Stalker", "Ash Howler", "Root Crusher"][index],
  nameAr: ["عملاق الكهف", "متسلل الطحلب", "عواء الرماد", "حاطم الجذور"][index],
  path: artwork("monster", index),
  rows: 1,
  columns: 1,
  frameCount: 1
}));

const stageSettings = {
  stages: {
    "1": {
      plants: plants.map((plant) => ({ id: plant.id, visible: true, enabled: true, unlocked: true })),
      monsters: monsters.map((monster, index) => ({ id: monster.id, wave: index + 1, enabled: true }))
    }
  },
  monsterAssets: monsters
};

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    for (const locale of ["ar", "en"]) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      await page.addInitScript((language) => {
        if (window.location.origin !== "null") {
          window.localStorage.setItem("farmVsMonsters.language", language);
        }
      }, locale);

      await page.route("**/assets/ui/choose-plants/layout.json", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ version: 1, regions: {}, background: "" }) }));
      await page.route("**/assets/ui/choose-plants/layout.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ version: 1, regions: {}, background: "" }) }));
    await page.route("**/assets/studio-plant-catalog.json", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ plants }) }));
      await page.route("**/assets/studio-monster-catalog.json", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ monsters }) }));
      await page.route(/\/api\/studio\/assets\?catalog=testing(?:&|$)/, (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets: [] }) }));
      await page.route("**/api/studio/stage-encounters", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stageSettings) }));
      await page.route("**/api/studio/session", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true }) }));

      await page.goto("http://127.0.0.1:3000/stage/1/select?stage=1&studioPlaytest=1", { waitUntil: "domcontentloaded" });
      await page.locator(".stage-loadout-card").first().waitFor({ state: "visible" });
      await page.locator(".stage-loadout-enemy-card").first().waitFor({ state: "visible" });
      await page.locator(".stage-loadout-backdrop-image").waitFor({ state: "visible" });
      assert.ok(await page.locator(".stage-loadout-backdrop").evaluate((node) => node.getBoundingClientRect().width >= window.innerWidth - 1), "home backdrop must cover the complete viewport width");
      assert.doesNotMatch(await page.locator(".stage-loadout-backdrop-image").evaluate((image) => getComputedStyle(image).filter), /blur\(/, "home background must remain sharp");
      const blurredSurfaces = await page.locator(".stage-loadout-shell, .stage-loadout-shell *, .language-toggle").evaluateAll((nodes) => nodes.filter((node) => /blur\(/i.test(`${getComputedStyle(node).backdropFilter || ""} ${getComputedStyle(node).webkitBackdropFilter || ""}`)).map((node) => `${node.tagName.toLowerCase()}.${String(node.className || "").toString().replace(/\s+/g, ".")}`));
      assert.deepEqual(blurredSurfaces, [], "no selection screen surface may blur the farm background");
      assert.equal(await page.locator(".stage-loadout-backdrop").evaluate((node) => getComputedStyle(node).zIndex), "0", "background must render above the shell background layer");
      assert.equal(await page.locator(".stage-loadout-backdrop-image").evaluate((image) => image.complete && image.naturalWidth > 0), true, "home-screen background image must load successfully");
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.waitForFunction((expected) => document.documentElement.dir === expected, locale === "ar" ? "rtl" : "ltr");

      assert.equal(await page.locator(".stage-loadout-card").count(), 10, "all mock plant cards must render");
      assert.equal(await page.locator(".stage-loadout-enemy-card").count(), 4, "all stage enemy cards must render");
      const canonicalCards = await page.locator(".stage-loadout-tray-card, .stage-loadout-card, .stage-loadout-enemy-card").evaluateAll((nodes) => nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        const counter = node.querySelector(".stage-loadout-card-cost, .stage-loadout-currency-counter");
        return { width: Math.round(rect.width), height: Math.round(rect.height), counterImage: counter ? getComputedStyle(counter).backgroundImage : "", kind: node.className };
      }));
      assert.equal(canonicalCards.length, 20, "six loadout slots, ten collection plants and four monsters must be checked");
      const expectedCardSize = viewport.width <= 700 ? { width: 82, height: 100 } : { width: 94, height: 124 };
      assert.ok(canonicalCards.every((card) => card.width === expectedCardSize.width && card.height === expectedCardSize.height), "all plant and monster cards and empty slots must use the responsive framed dimensions: " + JSON.stringify(canonicalCards));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, "the selector must not introduce horizontal page scrolling");
      const pricedCards = await page.locator(".stage-loadout-tray-card.has-plant .stage-loadout-currency-counter, .stage-loadout-card .stage-loadout-card-cost, .stage-loadout-enemy-card .stage-loadout-currency-counter").evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundImage));
      assert.equal(pricedCards.length, 10, "only plant cards show the mushroom cost frame; monsters have no planting cost");
      assert.ok(pricedCards.every((background) => background.includes("wooden-label-plaque.png")), "all cards must use the hand-painted wooden cost plaque: " + JSON.stringify(pricedCards));
      assert.equal(await page.locator(".stage-loadout-enemy-panel").evaluate((node) => Boolean(node.closest(".stage-loadout-panel"))), true, "stage monsters must be grouped inside the main selection panel");

      assert.equal(await page.locator("html").getAttribute("dir"), locale === "ar" ? "rtl" : "ltr");

      assert.match(await page.locator(".stage-loadout-status strong").innerText(), /0\s*\/\s*6/, "new loadout starts empty and shows the six-packet capacity");
      assert.equal(await page.locator(".stage-loadout-tray-card").count(), 6, "six canonical half-size slots are shown when at least six plants are available");
      assert.equal(await page.locator(".stage-loadout-tray-card.is-empty").count(), 6, "all empty slots explain that plants are added from the collection");
      assert.match(await page.locator(".stage-loadout-catalog-heading > span").innerText(), /10/, "collection count shows the remaining selectable plants");
      await page.screenshot({ path: new URL("stage-select-" + viewport.width + "x" + viewport.height + "-" + locale + ".png", outputDirectory).pathname, fullPage: false });
      await page.locator(".stage-loadout-enemy-panel").scrollIntoViewIfNeeded();
      await page.screenshot({ path: new URL("stage-select-monsters-" + viewport.width + "x" + viewport.height + "-" + locale + ".png", outputDirectory).pathname, fullPage: false });
      await page.evaluate(() => window.scrollTo(0, 0));

      await page.locator(".stage-loadout-card").first().click();
      assert.match(await page.locator(".stage-loadout-status strong").innerText(), /1\s*\/\s*6/, "adding from the collection fills one loadout slot");
      assert.equal(await page.locator(".stage-loadout-card").count(), 10, "selected plants remain visible in the collection");
      assert.equal(await page.locator(".stage-loadout-card.is-selected").count(), 1, "the selected collection card shows its selected state");
      assert.equal(await page.locator(".stage-loadout-tray-card.has-plant").count(), 1, "selected plant appears in the loadout as a half-size card");
      const selectedCounterBackground = await page.locator(".stage-loadout-tray-card.has-plant .stage-loadout-currency-counter").evaluate((node) => getComputedStyle(node).backgroundImage);
      assert.ok(selectedCounterBackground.includes("wooden-label-plaque.png"), "selected loadout card retains the hand-painted wooden cost plaque");
      assert.match(await page.locator(".stage-loadout-catalog-heading > span").innerText(), /10/, "collection count remains the full unlocked roster");
      const selectedSlot = await page.locator(".stage-loadout-tray-card.has-plant").first().boundingBox();
      const emptySlot = await page.locator(".stage-loadout-tray-card.is-empty").first().boundingBox();
      assert.ok(selectedSlot.x < emptySlot.x, "the first selected plant occupies the first slot from the left in RTL and LTR");
      await page.locator(".stage-loadout-card.is-selected").first().click();
      assert.match(await page.locator(".stage-loadout-status strong").innerText(), /0\s*\/\s*6/, "removing from the loadout returns the plant to the collection");
      assert.equal(await page.locator(".stage-loadout-card").count(), 10, "removed plant returns to the collection");

      for (let index = 0; index < 6; index += 1) {
        await page.locator(".stage-loadout-card:not(.is-selected):not(:disabled)").first().click();
      }
      assert.match(await page.locator(".stage-loadout-status strong").innerText(), /6\s*\/\s*6/, "loadout cannot exceed six plants");
      assert.equal(await page.locator(".stage-loadout-card").count(), 10, "all collection plants remain visible when the six-slot limit is reached");
      assert.equal(await page.locator(".stage-loadout-card.is-selected").count(), 6, "six selected collection cards show their selected state");
      assert.equal(await page.locator(".stage-loadout-card:not(.is-selected)").first().isDisabled(), true, "unselected plants are disabled when the six-slot limit is reached");
      assert.equal(await page.locator(".stage-loadout-card.is-selected").first().isDisabled(), false, "selected plants remain clickable so they can be deselected");
      const fullLoadoutUnselectedStyle = await page.locator(".stage-loadout-card:not(.is-selected)").first().evaluate((node) => ({ opacity: getComputedStyle(node).opacity, filter: getComputedStyle(node).filter }));
      assert.deepEqual(fullLoadoutUnselectedStyle, { opacity: "1", filter: "none" }, "unselected cards stay fully visible when the loadout is full");
      await page.screenshot({ path: new URL("stage-select-full-loadout-" + viewport.width + "x" + viewport.height + "-" + locale + ".png", outputDirectory).pathname, fullPage: false });
      await page.locator(".stage-loadout-card.is-selected").first().click();
      assert.match(await page.locator(".stage-loadout-status strong").innerText(), /5\s*\/\s*6/, "removing a plant frees one slot");
      await page.mouse.move(5, 5);

      const geometry = await page.evaluate(() => {
        const rect = (element) => {
          const value = element.getBoundingClientRect();
          return { top: value.top, right: value.right, bottom: value.bottom, left: value.left };
        };
        const outside = (child, parent) => {
          const a = rect(child);
          const b = rect(parent);
          return a.top < b.top - 1 || a.left < b.left - 1 || a.right > b.right + 1 || a.bottom > b.bottom + 1;
        };
        const plantGrid = document.querySelector(".stage-loadout-grid");
        const enemyGrid = document.querySelector(".stage-loadout-enemy-grid");
        return {
          viewport: { width: window.innerWidth, height: window.innerHeight },
          document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
          shell: rect(document.querySelector("main.stage-loadout-shell")),
          clippedPlants: [...plantGrid.querySelectorAll(".stage-loadout-card")].filter((item) => outside(item, plantGrid)).map((item) => ({ name: item.innerText, rect: rect(item) })),
          clippedMonsters: [...enemyGrid.querySelectorAll(".stage-loadout-enemy-card")].filter((item) => outside(item, enemyGrid)).map((item) => ({ name: item.innerText, rect: rect(item) })),
          plantGrid: rect(plantGrid),
          enemyGrid: rect(enemyGrid),
          plantPanel: rect(document.querySelector(".stage-loadout-plant-panel")),
          enemyPanel: rect(document.querySelector(".stage-loadout-enemy-panel")),
          plantRows: new Set([...plantGrid.querySelectorAll(".stage-loadout-card")].map((item) => Math.round(item.getBoundingClientRect().top))).size,
          firstPlantStyle: (() => {
            const item = plantGrid.querySelector(".stage-loadout-card");
            const style = getComputedStyle(item);
            return { backgroundImage: style.backgroundImage, backgroundColor: style.backgroundColor, color: style.color, opacity: style.opacity, height: style.height, className: item.className };
          })()
        };
      });
      const fileName = "stage-select-" + viewport.width + "x" + viewport.height + "-" + locale + ".png";
      const interactionFileName = fileName.replace(".png", "-interaction.png");
      await page.screenshot({ path: new URL(interactionFileName, outputDirectory).pathname, fullPage: false });
      console.log("Captured " + interactionFileName + " " + JSON.stringify(geometry));
      assert.ok(geometry.document.width <= viewport.width, "horizontal page overflow: " + JSON.stringify(geometry));
      assert.ok(geometry.document.height <= viewport.height + 800, "page vertical overflow exceeds the four-row mobile collection scroll allowance: " + JSON.stringify(geometry));
      assert.equal(geometry.clippedPlants.length, 0, "plant cards clipped by catalog panel: " + JSON.stringify(geometry));
      assert.equal(geometry.clippedMonsters.length, 0, "monster cards clipped by enemy panel: " + JSON.stringify(geometry));
      assert.ok(geometry.plantPanel.right - geometry.plantPanel.left <= 1280, "plant panel retains excessive empty width: " + JSON.stringify(geometry));
      assert.ok(geometry.enemyPanel.right - geometry.enemyPanel.left <= 520, "monster panel retains excessive empty width: " + JSON.stringify(geometry));
      assert.equal(geometry.plantRows, viewport.width <= 700 ? 4 : 2, "all ten collection cards remain visible in two desktop rows or four mobile rows: " + JSON.stringify(geometry));
      assert.ok(geometry.shell.top >= 0 && geometry.shell.bottom <= geometry.document.height + 1, "screen shell exceeds the document bounds: " + JSON.stringify(geometry));
      if (viewport.height >= 1000) assert.ok(geometry.enemyPanel.bottom <= viewport.height + 1, "half-size monster preview should fit in the 1080px desktop viewport: " + JSON.stringify(geometry));
      await page.close();
    }
  }

  // A stage with only four unlocked plants must expose four slots, not a misleading six.
  {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const limitedPlants = plants.slice(0, 4);
    const limitedSettings = {
      stages: { "1": {
        plants: limitedPlants.map((plant) => ({ id: plant.id, visible: true, enabled: true, unlocked: true })),
        monsters: monsters.map((monster, index) => ({ id: monster.id, wave: index + 1, enabled: true }))
      }},
      monsterAssets: monsters
    };
    await page.addInitScript(() => { if (window.location.origin !== "null") window.localStorage.setItem("farmVsMonsters.language", "ar"); });
    await page.route("**/assets/studio-plant-catalog.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ plants: limitedPlants }) }));
    await page.route("**/assets/studio-monster-catalog.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ monsters }) }));
    await page.route(/\/api\/studio\/assets\?catalog=testing(?:&|$)/, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets: [] }) }));
    await page.route("**/api/studio/stage-encounters", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(limitedSettings) }));
    await page.route("**/api/studio/session", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true }) }));
    await page.goto("http://127.0.0.1:3000/stage/1/select?stage=1&studioPlaytest=1", { waitUntil: "domcontentloaded" });
    await page.locator(".stage-loadout-card").first().waitFor({ state: "visible" });
    assert.match(await page.locator(".stage-loadout-status strong").innerText(), /0\s*\/\s*4/, "four unlocked plants must produce a four-slot counter");
    assert.equal(await page.locator(".stage-loadout-tray-card").count(), 4, "only four half-size placeholders should be rendered");
    await page.screenshot({ path: new URL("stage-select-four-plants-1920x1080-ar.png", outputDirectory).pathname, fullPage: false });
    for (let index = 0; index < 4; index += 1) {
      await page.locator(".stage-loadout-card:not(.is-selected):not(:disabled)").first().click();
    }
    assert.match(await page.locator(".stage-loadout-status strong").innerText(), /4\s*\/\s*4/, "four available plants fill the complete stage loadout");
    assert.equal(await page.locator(".stage-loadout-card").count(), 4, "all four selected plants remain visible in the collection");
    assert.equal(await page.locator(".stage-loadout-card.is-selected").count(), 4, "all four selected plants are marked in the collection");
    await page.close();
  // The new Studio editor must manipulate the real selection screen while keeping its gameplay controls live.
  {
    const editorPage = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
    await editorPage.route("**/api/studio/session", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true }) }));
    await editorPage.setExtraHTTPHeaders({ "x-real-ip": "127.0.0.1" });
    await editorPage.route("**/api/studio/plant-selection", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ headSha: "visual-base-sha", layout: null, previewBackground: null }) }));
    await editorPage.route("**/assets/ui/choose-plants/layout.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ version: 1, regions: {}, background: "" }) }));
    await editorPage.route("**/assets/studio-plant-catalog.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ plants }) }));
    await editorPage.route("**/assets/studio-monster-catalog.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ monsters }) }));
    await editorPage.route((url) => url.pathname === "/api/studio/assets" && url.searchParams.get("catalog") === "testing", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets: [] }) }));
    await editorPage.route("**/api/studio/stage-encounters", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stageSettings) }));
    await editorPage.goto("http://127.0.0.1:3000/studio/plant-selection", { waitUntil: "domcontentloaded" });
    await editorPage.locator(".ps-editor").waitFor({ state: "visible" });
    const liveSelection = editorPage.frameLocator(".ps-frame-wrap iframe");
    await liveSelection.locator(".stage-loadout-card").first().waitFor({ state: "visible" });
    await editorPage.locator(".ps-region").first().waitFor({ state: "visible" });
    assert.equal(await editorPage.locator(".ps-region").count(), 5, "the editor exposes the five real selection screen layout regions");
    const titleRegion = editorPage.locator(".ps-region").filter({ hasText: "العنوان" });
    const titleBox = await titleRegion.locator(".ps-region-label").boundingBox();
    assert.ok(titleBox, "the title drag handle must be visible beside the real screen title");
    await editorPage.mouse.move(titleBox.x + titleBox.width / 2, titleBox.y + titleBox.height / 2);
    await editorPage.mouse.down();
    await editorPage.mouse.move(titleBox.x + titleBox.width / 2 + 35, titleBox.y + titleBox.height / 2 + 20, { steps: 5 });
    await editorPage.mouse.up();
    const titleTransform = await liveSelection.locator('h1[data-studio-layout-region="title"]').evaluate((node) => node.style.transform);
    assert.ok(titleTransform.includes("translate("), "dragging the title region updates the actual selection screen preview");
    await editorPage.getByRole("button", { name: "حفظ المسودة محلياً" }).click();
    const savedDraft = await editorPage.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("farm-vs-monsters-studio", 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction("drafts", "readonly").objectStore("drafts").get("plant-selection");
        read.onsuccess = () => { resolve(read.result?.payload || null); db.close(); };
        read.onerror = () => { reject(read.error); db.close(); };
      };
    }));
    assert.ok(savedDraft?.regions?.title?.x, "the moved title position is stored in the dedicated local plant-selection draft");
    await liveSelection.locator(".stage-loadout-card").first().click();
    assert.ok((await liveSelection.locator(".stage-loadout-status strong").innerText()).split(" ").join("").includes("1/6"), "the live iframe keeps plant selection interactive while its layout is edited");
    await editorPage.screenshot({ path: new URL("plant-selection-studio-editor.png", outputDirectory).pathname, fullPage: false });
    await editorPage.close();
  }
  }
} finally {
  await browser.close();
}
