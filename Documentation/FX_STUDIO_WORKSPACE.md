# FX Studio workspace integration

The supplied original FX Studio editor is available inside the private Studio at `/studio/fx-kit`. The Studio navigation opens the editor directly, and character asset details open it with the selected plant or monster.

## Included original editor and engine

- The original editor UI, draggable dust/smoke/muzzle markers, movement and attack controls, hit/death controls, projectile controls, preview scene, presets, import/export dialog, and sample preview atlas remain together in `web/public/fx-kit/fx_studio.html`.
- The original Phaser-independent motion and particle modules are ported to `web/game/fxkit/anim.mjs` and `fxcore.mjs`; the original `Unit`, `FXSystem`, and `ProjectileSystem` interfaces are available from `Unit.mjs` and `index.mjs`.
- The original ten-unit sample roster and atlas frame metadata are included in `web/game/fxkit/data/units.json` and `atlas.json`, with browser-loadable copies under `web/public/fx-kit/data/`. The sample atlas pixels remain embedded in the original editor source and are exposed locally through `/api/fx-kit/sample-atlas`.
- The original ten-unit `fx_profiles.json` default profile data is included in both the runtime package and public example data. The engine also supplies archetype defaults when a profile entry is absent. Authored profiles are saved per game asset in Studio.
- The editor obtains Phaser from the app's installed Phaser 3.90 package through `/api/fx-kit/phaser`; it does not download a second Phaser 4.2.1 runtime or depend on a public CDN.

## Selected game-asset workflow

- From a plant or monster asset detail page, open **FX Studio الكامل لهذا الأصل**.
- Studio reads that asset from the authenticated registry, crops its first sprite-sheet frame for the editor preview, and loads it as the active unit.
- FX edits are posted back to Studio and saved as `asset.fxProfile` on a new local draft revision. The save indicator confirms the draft write; use the existing Studio repository sync workflow to commit the updated registry to the remote repository.
- FX profiles are included in asset revision snapshots, restore, cloning, game catalog records, and the source-asset sync fingerprint.

## Battle runtime integration

The live battle remains owned by FarmVsMonsters' existing Phaser 3.90 systems. The original kit's standalone Unit/FXSystem/ProjectileSystem loop is not started as a second battle loop. Instead, `battleAdapter.mjs` converts saved FX Studio settings into the native pooled `EffectDirector` layer format. BattleScene now consumes authored settings for fire, hit/damaged, death, projectile trail, impact, movement dust, continuous smoke emitters, and custom projectile images. Projectile scale, speed, arc, spin, and no-sprite mode are mapped to the native projectile simulation. This keeps one source of truth for simulation, object pooling, and frame budgeting.

## Remaining work

- The selected game asset preview currently uses its first sprite-sheet cell. It does not yet expose every animation frame as a separate FX Studio timeline track.
- Original custom projectile image settings and advanced per-unit data import still need complete mapping to the game's native projectile asset system.
- The supplied `fx_profiles.json` sample file is not yet installed as a separate game data file; the editor retains its import/export controls, and saved profiles are now stored per game asset in the Studio registry.
- Complete browser verification and a full production build must pass before this draft PR is ready to merge. Vercel has recently been returning its free-tier deployment-rate-limit error, so a failed Vercel check is not a successful visual verification.

These boundaries are intentional and must not be described as completed until implemented and tested.
