import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const panel = readFileSync(new URL("../app/fx-studio/AtlasImportPanel.jsx", import.meta.url), "utf8");
const folder = readFileSync(new URL("../app/fx-studio/AtlasFolderImport.jsx", import.meta.url), "utf8");
const dialog = readFileSync(new URL("../app/fx-studio/AtlasReimportConflictDialog.jsx", import.meta.url), "utf8");

test("the single Atlas import entry delegates all conflict handling to the shared folder importer", () => {
  assert.match(panel, /<AtlasFolderImport assets=\{assets\} busy=\{busy\} defaultType="plant" onImported=\{onImported\} \/>/);
  assert.doesNotMatch(panel, /isAtlasReimportConflict|AtlasReimportConflictDialog|performAtlasImport|setPendingConflict/);
  assert.match(folder, /if \(isAtlasReimportConflict\(error\)\) \{\s*waitingForDecision = true/);
  assert.match(folder, /conflict=\{candidate\.pendingConflict\}/);
  assert.match(folder, /onResolveConflict=\{resolveCandidateConflict\}/);
  assert.match(folder, /void importValidCandidates\(index, resolution\)/);
  assert.match(folder, /void importValidCandidates\(index \+ 1\)/);
});

test("folder import handles one conflict at a time for the matching candidate", () => {
  assert.match(folder, /if \(isAtlasReimportConflict\(error\)\) \{\s*waitingForDecision = true/);
  assert.match(folder, /conflict=\{candidate\.pendingConflict\}/);
  assert.match(folder, /onResolveConflict=\{resolveCandidateConflict\}/);
  assert.match(folder, /void importValidCandidates\(index, resolution\)/);
  assert.match(folder, /void importValidCandidates\(index \+ 1\)/);
});

test("the decision dialog explains conflicts, revision creation, and offers both explicit choices", () => {
  assert.match(dialog, /if \(!conflict\) return null/);
  assert.match(dialog, /سيُنشأ إصدار جديد قبل تطبيق بيانات الاستيراد/);
  assert.match(dialog, /onResolve\("keep"\)/);
  assert.match(dialog, /onResolve\("apply"\)/);
  assert.match(dialog, /describeConflict\(item\)/);
});
