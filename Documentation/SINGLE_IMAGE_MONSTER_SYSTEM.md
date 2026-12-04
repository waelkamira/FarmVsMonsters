# Single-image monster system

The Studio route `/studio/single-image` is the default authoring path for large monster rosters. It deliberately does not create, import, or render skeletal rigs.

## Asset contract

- Base artwork is a single static PNG or WebP image. The asset is saved with a 1×1 grid and one frame.
- Optional status artwork is also one static image per state. Supported slots: burn, freeze, electric shock, poison, stun stars, attack, hit, death, and explosion.
- Status images are uploaded in the same multipart request as the base asset and are committed with the registry update in one file transaction.
- A monster may own one custom projectile image. Projectile settings remain in the existing combat profile and use the existing projectile runtime.
- The profile is stored as `singleImageProfile` on the monster asset and copied into the published monster catalog.

## Motion

Every monster uses the same whole-sprite controller. The profile chooses one of four reusable starting templates (standard, heavy, fast, boss) and tunes intensity and speed. Idle, locomotion, attack, hurt, spawn, and death poses are computed by code; no frame-by-frame movement sheets or part extraction are needed.

When an asset has an FX Studio profile, the battle adapter also consumes its saved `move` and `attack` tuning through the existing FX Kit motion functions. This keeps FX Studio as the authoring source for the monster's movement and attack feel. The single-image page links directly to the selected monster in FX Studio.

The battle adapter bypasses `rigProfile` whenever `singleImageProfile.enabled` is true. Existing non-single-image assets and the separate Rig editor remain backward compatible.

## Storage and release

The standard Studio asset registry remains the source of truth. State-image paths are part of `stateAnimations`, while the motion settings live in `singleImageProfile`. The catalog serializer and source-sync fingerprint include this profile so testing and publishing do not silently drop it.
