# FX Studio reusable projectile loadouts

The standalone `/fx-studio` workspace now includes a reusable projectile loadout panel.

## Projectile asset library

- 24 starter projectile presets cover explosive and incendiary shells, arrows, spears, stones, rockets, bones, ice shards, poison orbs, boomerangs, bombs, energy bolts, seeds, leaves, crystals, fireballs, bubbles, cannonballs, shuriken, axe heads, feathers, and other fantasy ammunition.
- Selecting a starter creates a small transparent PNG as a separate `plantProjectile` or `monsterProjectile` Studio asset. Uploaded PNG, WebP, or GIF projectile artwork is also stored as a separate typed asset.
- A projectile image is referenced by asset ID; image bytes are never embedded in the character FX profile.

## Character attachment and effects

- A mouse-draggable normalized anchor sets the projectile launch point on the first character frame.
- The attachment stores its projectile asset ID, preset ID, anchor, scale, and selected Effect Library IDs inside the character's FX profile.
- The corresponding character effect IDs are saved with the FX profile in one registry revision. Existing character effects are retained where the four-effect limit permits.
- The selected projectile image is loaded into the FX Studio Phaser preview atlas. The preview uses the character's attack animation, muzzle anchor, projectile trajectory, trail, and impact settings.

## Dependency and lifecycle

The Studio dependency graph records the FX projectile asset reference. A referenced projectile therefore remains protected from destructive lifecycle operations until the character reference is changed.

Projectile and character edits remain drafts. Prepare the character for testing and verify it through the existing Studio lifecycle before publishing. This integration does not silently publish an asset.
