import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/studio/page.js", import.meta.url), "utf8");
const picker = readFileSync(new URL("../app/studio/ProjectileLibraryPicker.jsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/studio/studio.css", import.meta.url), "utf8");

test("main Studio projectile library uses image-backed choices without changing projectile selection semantics", () => {
  assert.match(page, /<ProjectileLibraryPicker\s+items=\{assets\.filter/);
  assert.match(page, /value=\{projectileAssetId\}/);
  assert.match(page, /setProjectileFrameCount\(Math\.min\(24,Math\.max\(1,selected\?\.frameCount\|\|1\)\)\)/);
  assert.match(page, /setProjectileRows\(selected\?\.rows\|\|1\)/);
  assert.match(page, /setProjectileColumns\(selected\?\.columns\|\|1\)/);
  assert.doesNotMatch(page, /استخدام قذيفة محفوظة في المكتبة[\s\S]{0,800}<select/);
  assert.match(picker, /StudioAssetThumbnail/);
  assert.match(picker, /item\.previewUrl \|\| item\.path/);
  assert.match(picker, /role="listbox"/);
  assert.match(picker, /aria-selected=\{item\.id === value\}/);
  assert.match(styles, /studio-projectile-picker-thumb/);
  assert.match(styles, /direction:ltr/);
});
