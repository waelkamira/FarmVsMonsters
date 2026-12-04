import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const editor=readFileSync(new URL("../app/fx-studio/rig/SkeletalRigStudio.jsx",import.meta.url),"utf8");

test("FX Studio rig editor starts from standard templates and binds cut parts to selected bones",()=>{
  assert.match(editor,/createStandardRigProfile/);
  assert.match(editor,/listStandardRigTemplates/);
  assert.match(editor,/startFromStandardTemplate/);
  assert.match(editor,/صورة هذا الجزء/);
  assert.match(editor,/Rig\.updateBone\(current,selectedBone,\{part:/);
  assert.match(editor,/function exportRigJson/);
  assert.match(editor,/تصدير JSON/);
});
