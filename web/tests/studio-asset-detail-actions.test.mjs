import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const detail = readFileSync(new URL("../app/studio/assets/[id]/page.js", import.meta.url), "utf8");
const studio = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");

test("asset details expose lifecycle actions for plants and monsters only", () => {
  assert.match(detail, /href=\{"\/studio\?edit=" \+ encodeURIComponent\(asset\.id\)\}/);
  assert.match(detail, /runAssetAction\("prepare-test"\)/);
  assert.match(detail, /runAssetAction\("request-publish"\)/);
  assert.match(detail, /runAssetAction\("archive"\)/);
  assert.match(detail, /runAssetAction\("restore"\)/);
  assert.doesNotMatch(detail, /asset\.type === "background" \? "اختبار الخلفية في المرحلة"/);
  assert.doesNotMatch(detail, /asset\.type === "background" \? "طلب اعتماد الخلفية"/);
  assert.match(detail, /asset\.type === "plant" \|\| asset\.type === "monster"/);
  assert.match(detail, /إدارة وحوش المراحل/);
  assert.match(detail, /إدارة نباتات المراحل/);
});

test("asset lifecycle actions call the authenticated Studio API and refresh the selected asset", () => {
  assert.match(detail, /fetch\("\/api\/studio\/assets",\s*\{[\s\S]*method: "PATCH"/);
  assert.match(detail, /credentials: "same-origin"/);
  assert.match(detail, /setAssets\(nextAssets\)/);
  assert.match(detail, /setAsset\(nextAsset\)/);
});

test("asset detail edit action opens the existing Studio edit workflow", () => {
  assert.match(studio, /new URLSearchParams\(window\.location\.search\)\.get\("edit"\)/);
  assert.match(studio, /beginReplace\(target,sourceAssets\)/);
  assert.match(studio, /editRequestHandled\.current=true/);
});

test("asset detail stage-management links resolve to the dedicated plant and monster roster pages", () => {
  const monsterRoute = readFileSync(new URL("../app/studio/stages/monsters/page.js", import.meta.url), "utf8");
  const plantRoute = readFileSync(new URL("../app/studio/stages/plants/page.js", import.meta.url), "utf8");
  const rosterManager = readFileSync(new URL("../app/studio/StageRosterManager.jsx", import.meta.url), "utf8");
  assert.match(detail, /asset\.type === "monster" \? "\/studio\/stages\/monsters" : "\/studio\/stages\/plants"/);
  assert.match(monsterRoute, /StageRosterManager kind="monster"/);
  assert.match(plantRoute, /StageRosterManager kind="plant"/);
  assert.match(rosterManager, /\[selectedId,setSelectedId\][\s\S]*\[entryDraft,setEntryDraft\]=useState\(null\)/);
  assert.match(rosterManager, /const stageRecipe=getStageDifficultyRecipe\(stage\)/);
  assert.match(rosterManager, /updateEntries\(\[\.\.\.entries,newEntry\]\)/);
  assert.doesNotMatch(rosterManager, /const existing=entries\.find/);
});

test("Studio declares the requested-edit handler before the session effect invokes it", () => {
  const declaration = studio.indexOf("function openRequestedEdit(sourceAssets)");
  const sessionEffect = studio.indexOf("if(active)openRequestedEdit(loadedAssets)");
  assert.ok(declaration >= 0, "requested-edit handler should exist");
  assert.ok(sessionEffect >= 0, "session effect should invoke the handler after assets load");
  assert.ok(declaration < sessionEffect, "handler must be declared before the effect uses it");
});
