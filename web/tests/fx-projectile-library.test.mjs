import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const component = read("../app/fx-studio/FxProjectileLibrary.jsx");
const route = read("../app/api/studio/assets/route.js");
const dependencies = read("../game/studio/assetDependencies.mjs");
const frame = read("../app/studio/fx-kit/FxStudioFrame.jsx");
const editor = read("../public/fx-kit/fx_studio.html");
const workspace = read("../app/fx-studio/FxStudioWorkspace.jsx");

test("FX Studio exposes a reusable 24-item projectile library with image upload", () => {
  const ids = [...component.matchAll(/id:"([a-z0-9-]+)",name:/g)].map((match) => match[1]);
  assert.equal(ids.length, 24);
  for (const id of ["explosive-shell","incendiary-shell","arrow","spear","stone","rocket","bone","ice-shard","poison-orb","boomerang","bomb"]) assert.ok(ids.includes(id), id);
  assert.match(component, /asset\.type==="monster"\?"monsterProjectile":"plantProjectile"/);
  assert.match(component, /image\/png,image\/webp,image\/gif/);
  assert.match(component, /toBlob\(/);
});

test("projectile loadouts persist validated asset references and effect-library IDs", () => {
  assert.match(route, /projectileAttachment/);
  assert.match(route, /getEffect\(effectId\)/);
  assert.match(route, /set-projectile-loadout/);
  assert.match(route, /monsterProjectile/);
  assert.match(dependencies, /fxProfile\?\.profile\?\.projectileAttachment/);
  assert.match(dependencies, /relation: \"fx-projectile\"/);
});

test("FX Studio preview loads the linked projectile into its Phaser atlas and muzzle anchor", () => {
  assert.match(frame, /attachment\?\.assetId/);
  assert.match(frame, /projectileFrame/);
  assert.match(frame, /projectileBitmap/);
  assert.match(frame, /anchor\.x/);
  assert.match(editor, /unit\.cfg\.projectile\?\.scale/);
  assert.match(editor, /next\.projectile\.source = \"sheet\"/);
});

test("FX Studio binds projectile and effect library controls to the selected character", () => {
  assert.match(workspace, /FxProjectileLibrary/);
  assert.match(workspace, /EffectPicker/);
  assert.match(component, /operation:\"set-fx-profile\"/);
  assert.match(component, /operation:\"set-effects\"/);
  assert.match(component, /onPointerMove/);
});
