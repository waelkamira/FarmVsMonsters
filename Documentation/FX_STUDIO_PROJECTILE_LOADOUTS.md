# Atlas Import reusable projectile workflow

The Atlas Import page (`/studio/atlas-import`) is the primary workflow for importing plants and monsters, attaching reusable projectiles, and configuring their in-game trajectory without leaving the page.

## Projectile asset library

- 24 starter projectile presets cover explosive and incendiary shells, arrows, spears, stones, rockets, bones, ice shards, poison orbs, boomerangs, bombs, energy bolts, seeds, leaves, crystals, fireballs, bubbles, cannonballs, shuriken, axe heads, feathers, and other fantasy ammunition.
- Selecting a starter or uploading artwork creates a separate shared `projectile` Studio asset. Legacy `plantProjectile` and `monsterProjectile` assets remain selectable. Shared projectiles can be attached to either plants or monsters. PNG/WebP sprite sheets support 1–24 frames; GIF is treated as a single static frame.
- A projectile image is referenced by asset ID; image bytes are never embedded in the character FX profile. The shared projectile asset owns its preset, FX projectile settings, and selected Effect Library IDs.

## Character attachment and effects

- A mouse-draggable normalized anchor sets the projectile launch point on the first character frame.
- The character attachment stores its projectile asset ID and normalized launch anchor. The character combat profile stores its own trajectory points, speed, collision radius, size, and rotation settings.
- The shared projectile asset stores its FX projectile settings and effect IDs. The character attachment resolves those settings from the shared asset, so deleting one character does not delete the projectile or its effects. Updating a shared projectile marks other attached characters as drafts for re-testing.
- The selected projectile image is loaded into the Atlas trajectory preview. The preview uses the character's attack animation, muzzle anchor, projectile trajectory, trail, and impact settings.

## Dependency and lifecycle

The Studio dependency graph records the projectile as a shared reference. Deleting a character removes its Atlas images, metadata, and owned audio files, but retains the shared projectile asset and its FX profile. A projectile referenced by any character is protected from deletion.

Projectile and character edits remain drafts. Prepare the character for testing and verify it through the existing Studio lifecycle before publishing. This integration does not silently publish an asset.
