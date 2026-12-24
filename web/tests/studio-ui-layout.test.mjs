import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/studio/studio.css", import.meta.url), "utf8");
const editor = readFileSync(new URL("../app/fx-studio/ProjectileTrajectoryEditor.jsx", import.meta.url), "utf8");
const profile = readFileSync(new URL("../game/studio/plantProfiles.mjs", import.meta.url), "utf8");

test("Studio asset library uses natural height and keeps only its list independently scrollable", () => {
  assert.match(page, /className="studio-panel studio-library-panel"/);
  assert.match(css, /\.studio-library-panel\{height:auto;max-height:none/);
  assert.match(css, /\.studio-library-panel>\.studio-list\{flex:1;min-height:0;max-height:none;overflow-y:auto/);
  assert.doesNotMatch(css, /\.studio-list\{[^}]*max-height:320px/);
});

test("Studio projectile rotation accepts signed degrees and persists negative values", () => {
  assert.match(editor, /دوران القذيفة \(درجة\)<input[^>]*min="-360" max="360"/);
  assert.match(editor, /clamp\(rotation,-360,360\)/);
  assert.match(profile, /projectileRotation: \[-360, 360\]/);
});


test("Studio animation preview defaults to all frames and supports selecting one row", () => {
  assert.match(page, /\[animationRow,setAnimationRow\]=useState\(0\)/);
  assert.match(page, /const totalFrames=animationRow===0\?rows\*columns:columns/);
  assert.match(page, /const previewFrameCount=animationRow===0\?rows\*columns:columns/);
  assert.match(page, /const previewRowIndex=animationRow===0\?Math\.floor\(safePreviewFrame\/columns\):safeAnimationRow-1/);
  assert.match(page, /صف الحركة \(0 = كل الصفوف\)<input type="number" min="0"/);
  assert.match(page, /القيمة 0 تعرض جميع إطارات Sprite Sheet بالتتابع/);
  assert.match(page, /function cancelEdit\(\)\{setAnimationRow\(0\);setAnimationPlaying\(false\);/);
});


test("Studio keeps edits local and directs synchronization through Release Center", () => {
  assert.match(page, /data-asset-type=\{a\.type\} data-asset-status=\{a\.status\}/);
  assert.match(page, /data-testid="studio-prepare-test"/);
  assert.doesNotMatch(page, /data-testid="studio-publish"/);
  assert.doesNotMatch(css, /studio-publish-button/);
  assert.doesNotMatch(page, /syncSourceAssets|api\/studio\/source-sync/);\n  assert.match(page, /تُحفظ التعديلات محلياً/);\n  assert.match(page, /مركز الإصدار مزامنة المسودات/);
  assert.match(page, /ترقيتها للاعبين تتمان من مركز الإصدار فقط/);
  assert.doesNotMatch(page, /النشر ينشئ طلب PR إلى فرع الإنتاج/);
  assert.match(page, /اختبار الوحش داخل اللعبة/);
  assert.match(css, /\.studio-list \.studio-asset-row>\.studio-asset-actions\{display:flex!important;visibility:visible!important/);
});

test("Studio plant editor follows the name, code, plant image, plant attributes, then projectile workflow", () => {
  const formStart = page.indexOf("<form onSubmit={submit}");
  const formEnd = page.indexOf("</form>", formStart);
  const form = page.slice(formStart, formEnd);
  const order = [
    "اسم العنصر",
    "المعرّف البرمجي",
    '(type==="plant"||type==="monster")&&<label className="studio-drop" data-testid="studio-character-sprite-upload"',
    "عدد الإطارات",
    'سلوك {type==="monster"?"الوحش":"النبتة"} في المعركة',
    'حجم {type==="monster"?"الوحش":"النبتة"} (%)',
    'صورة قذيفة {type==="monster"?"الوحش":"النبتة"}',
    "عدد إطارات القذيفة",
    'إعدادات قذيفة {type==="monster"?"الوحش":"النبتة"}'
  ].map((label) => form.indexOf(label));
  assert.ok(order.every((index) => index >= 0), "all plant and projectile sections should be present");
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "plant form sections should appear in the requested order");
  assert.match(page, /\{type!=="plant"&&type!=="monster"&&<label className="studio-drop">/);
  assert.match(page, /type==="monster"\?"اختر Sprite Sheet الوحش للرفع"/);
});


test("Studio plant and projectile forms show replaceable image previews and stable cursors", () => {
  assert.match(page, /studio-upload-preview/);
  assert.match(page, /currentProjectilePreviewUrl&&<img className="studio-upload-preview studio-projectile-upload-preview"/);
  assert.match(page, /اضغط هنا لاختيار صورة بديلة/);
  assert.match(css, /\.studio-drop,\.studio-drop \*\{cursor:default\}/);
  assert.match(css, /\.studio-drop input\[type="file"\]\{cursor:pointer\}/);
});

test("Studio defaults projectile frame count to one and plant attack range to 500", () => {
  assert.match(page, /\[projectileFrameCount,setProjectileFrameCount\]=useState\(1\)/);
  assert.ok(page.includes("عدد الإطارات داخل صورة القذيفة (1–24). الافتراضي 1"));
  assert.match(page, /\[range,setRange\]=useState\(500\)/);
  assert.match(profile, /range = 500,/);
});

test("Studio no longer mounts the Cutout Rig editor", () => {
  assert.doesNotMatch(page, /RigEditor|rigProfile:JSON\.stringify/);
});
