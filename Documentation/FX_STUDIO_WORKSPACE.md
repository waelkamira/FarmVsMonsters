# FX Studio workspace integration

The supplied original FX Studio editor is available as a standalone workspace at `/fx-studio`. It has its own character upload, selection, editing, testing, and publishing workflow. Character asset details open the standalone workspace with the selected plant or monster. The legacy `/studio/fx-kit` route redirects to the standalone page.

## Included original editor and engine

- The original editor UI, draggable dust/smoke/muzzle markers, movement and attack controls, hit/death controls, projectile controls, preview scene, presets, import/export dialog, and sample preview atlas remain together in `web/public/fx-kit/fx_studio.html`.
- The original Phaser-independent motion and particle modules are ported to `web/game/fxkit/anim.mjs` and `fxcore.mjs`; the original `Unit`, `FXSystem`, and `ProjectileSystem` interfaces are available from `Unit.mjs` and `index.mjs`.
- The original ten-unit sample roster and atlas frame metadata are included in `web/game/fxkit/data/units.json` and `atlas.json`, with browser-loadable copies under `web/public/fx-kit/data/`. The sample atlas pixels remain embedded in the original editor source and are exposed locally through `/api/fx-kit/sample-atlas`.
- The original ten-unit `fx_profiles.json` default profile data is included in both the runtime package and public example data. The engine also supplies archetype defaults when a profile entry is absent. Authored profiles are saved per game asset in Studio.
- The editor obtains Phaser from the app's installed Phaser 3.90 package through `/api/fx-kit/phaser`; it does not download a second Phaser 4.2.1 runtime or depend on a public CDN.

## Selected game-asset workflow

- From a plant or monster asset detail page, open **FX Studio الكامل لهذا الأصل**.
- Studio loads the complete source sprite sheet as an atlas and exposes each cell through frame selection. The timeline editor assigns a duration to the selected frame, applies one duration to all frames, supports looped playback, and stores the frame order plus per-frame durations.
- FX edits and timeline settings are posted back to Studio and saved as `asset.fxProfile` on a new local draft revision. The save indicator confirms the draft write; use the existing Studio repository sync workflow to commit the updated registry to the remote repository.
- FX profiles are included in asset revision snapshots, restore, cloning, game catalog records, and the source-asset sync fingerprint.

## Battle runtime integration

The live battle remains owned by FarmVsMonsters' existing Phaser 3.90 systems. The original kit's standalone Unit/FXSystem/ProjectileSystem loop is not started as a second battle loop. Instead, `battleAdapter.mjs` converts saved FX Studio settings into the native pooled `EffectDirector` layer format. BattleScene consumes authored fire, hit/damaged, death, projectile trail, impact, movement dust, continuous smoke emitters, and custom projectile images. Advanced dust/smoke/trail alpha, growth, color variance, drift, wobble, depth placement, emitter coordinates, muzzle coordinates, and dust anchors are mapped into the native effect system. Original attack pose curves and movement curves are applied to native plant/monster sprites and as root-transform overlays on skeletal actors; authored per-frame timeline durations are applied to native plant and monster idle/attack animation clips. Projectile scale, speed, arc, spin, and no-sprite mode are mapped to the native projectile simulation. This keeps one source of truth for simulation, object pooling, and frame budgeting.

## Remaining work

- Skeletal actors receive FX Kit movement and attack curves as root-transform overlays while their authored bone clips continue to run; per-bone blending of FX Kit curves into the skeletal hierarchy remains a separate enhancement.
- The standalone original `Unit/FXSystem/ProjectileSystem` implementation is preserved for the FX Studio preview and reuse, while live combat intentionally uses the native Phaser runtime rather than running a second independent simulation loop.
- Complete browser verification and a full production build must pass before this draft PR is ready to merge. Vercel has recently returned its free-tier deployment-rate-limit error, so a failed Vercel check is not a successful visual verification.

These boundaries are intentional and must not be described as completed until implemented and tested.
