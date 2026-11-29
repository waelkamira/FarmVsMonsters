import test from "node:test";
import assert from "node:assert/strict";
import { getProjectileTrajectoryOffset } from "../game/studio/projectileTrajectory.mjs";
import { DEFAULT_PROJECTILE_IMPACT_ANCHOR, validateProjectileImpactAnchor, resolveProjectileImpactPoint } from "../game/studio/projectileImpactAnchor.mjs";

test("custom trajectory always begins at the muzzle regardless of first control point coordinates", () => {
  assert.deepEqual(
    getProjectileTrajectoryOffset({ type: "custom", progress: 0, points: [
      { progress: 0, x: 36, y: -52 },
      { progress: 0.5, x: 80, y: 24 },
      { progress: 1, x: 0, y: 0 }
    ] }),
    { x: 0, y: 0 }
  );
});


test("projectile impact anchor validates normalized coordinates and resolves against target bounds", () => {
  assert.deepEqual(validateProjectileImpactAnchor({ x: 0.75, y: 0.25 }), { ok: true, anchor: { x: 0.75, y: 0.25 } });
  assert.equal(validateProjectileImpactAnchor({ x: 1.1, y: 0.25 }).ok, false);
  assert.deepEqual(resolveProjectileImpactPoint({ x: 100, y: 50, width: 200, height: 100 }, { x: 0.75, y: 0.25 }), { x: 250, y: 75 });
  assert.deepEqual(DEFAULT_PROJECTILE_IMPACT_ANCHOR, { x: 0.5, y: 0.2 });
  assert.deepEqual(resolveProjectileImpactPoint({ x: 20, y: 10, width: 100, height: 160 }), { x: 70, y: 34 });
});
