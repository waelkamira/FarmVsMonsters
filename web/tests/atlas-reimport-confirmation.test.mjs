import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const panel = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");
const folder = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const dialog = readFileSync(new URL("../app/fx-studio/AtlasReimportConflictDialog.jsx", import.meta.url), "utf8");

test("single Atlas import opens the decision dialog only for an API conflict and retries with the selected choice", () => {
  assert.match(panel, /if \(isAtlasReimportConflict\(error\)\) \{\s*setPendingConflict\(error\)/);
  assert.match(panel, /<AtlasReimportConflictDialog[\s\S]*?conflict=\{pendingConflict\}/);
  assert.match(panel, /onResolve=\{\(resolution\) => performAtlasImport\(resolution\)\}/);
  assert.ok(panel.includes("setMessage(displayMessage(error"));
  assert.ok(panel.includes("تعذر استيراد Atlas."));
});

test("folder import handles one conflict at a time for the matching candidate", () => {
  assert.match(folder, /if \(isAtlasReimportConflict\(error\)\) \{\s*waitingForDecision = true/);
  assert.match(folder, /conflict=\{candidate\.pendingConflict\}/);
  assert.match(folder, /onResolveConflict=\{resolveCandidateConflict\}/);
  assert.match(folder, /void importValidCandidates\(index, resolution\)/);
  assert.match(folder, /void importValidCandidates\(index \+ 1\)/);
});

test("resuming a folder import rechecks the candidate review flag before every upload", () => {
  assert.ok(folder.includes("if (candidate.reviewed !== true) {"));
  assert.ok(folder.includes("أعد اختبارها وراجعها قبل الاستيراد"));
});

test("the decision dialog explains conflicts, revision creation, and offers both explicit choices", () => {
  assert.match(dialog, /if \(!conflict\) return null/);
  assert.match(dialog, /سيُنشأ إصدار جديد قبل تطبيق بيانات الاستيراد/);
  assert.match(dialog, /onResolve\("keep"\)/);
  assert.match(dialog, /onResolve\("apply"\)/);
  assert.match(dialog, /describeConflict\(item\)/);
});
