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

## Importing Atlas characters

- The **Import Atlas** panel on `/fx-studio` accepts a PNG or WebP image and a matching JSON file for plants and monsters. The image and companion JSON must have the same base filename. A separate animation JSON is optional; its base filename must match the image or use the `.animations` / `-animations` suffix.
- **Import Character Folder** pairs files by exact base filename within each relative folder. It previews every matched or orphaned image/JSON entry and validates each independently; valid entries may be imported while invalid ones remain visible. Existing IDs require an explicit per-character confirmation before a new revision is created.
- Supported metadata is TexturePacker JSON Hash/Array, identifiable Phaser Atlas JSON Hash/Array, and explicitly declared Sprite Sheet JSON with `frameWidth` and `frameHeight`. Ambiguous or unknown structures are rejected instead of guessing coordinates. Declared image dimensions and every frame rectangle are checked against the actual image; the Atlas is never resized.
- The custom trimmed format emitted by `extract_atlas_small.py` is also supported through its own schema adapter (`frames`, `frame_width`, `frame_height`, `atlas_width`, `atlas_height`, `fps`, and `states`). Its cropped rectangles are validated against the actual image, and `ox`/`oy` must fit within the logical frame box. Phaser frames use native trim metadata so transparent padding, offsets, and character alignment are retained. The source JSON remains byte-preserved; unrecognized custom fields are surfaced as warnings.
- For this format, `frame_width`/`frame_height` are logical dimensions rather than atlas-grid cells. Each named state keeps its original ordered integer sequence and shared FPS; repeated references are retained. The format does not define per-state loop settings or frame durations, so the runtime uses Phaser's default repeat behavior rather than manufacturing source values.
- Atlas frame rectangles and named animation sequences are retained in the Studio record. The original image, metadata JSON, and optional animation JSON are stored byte-for-byte at immutable Studio paths and are included in readiness, revision, release, dependency, and deletion handling. Re-importing an existing ID requires explicit confirmation and adds a revision without replacing Studio edits.
- The Atlas preview shows the source image, extracted frames, original animation names and ordered frame references, loop/FPS/duration settings, and playback controls. The embedded FX editor also receives the authored frame rectangles rather than generating grid coordinates.
- Atlas assets remain drafts and must use the existing Studio test workflow before they are eligible for a BattleScene playtest. BattleScene loads Atlas JSON with Phaser's Atlas loader and creates runtime animation frames from the saved named sequences; explicit Sprite Sheet JSON uses its declared frame dimensions.
- Custom trimmed monster Atlases may optionally define `combat` with `facing`, `walkSpeed`, `range`, `damage`, and zero-based `hitFrame` (a position in `states.attack.sequence`). `cooldownMs` and `hurtImmunityMs` default to 2400ms and 500ms. The importer validates these fields against the attack sequence and shared FPS, retains the original JSON, and carries the normalized `atlasCombat` data through revisions and monster catalogs. Monsters without this block keep legacy behavior and produce a warning.
- Atlas combat moves in place at `walkSpeed`, locks the nearest living plant ahead in the same lane, applies damage once at `hitFrame / fps`, then waits for the full attack sequence and configured cooldown. Hit reactions before the hit position cancel that attack; reactions after it do not interrupt the animation. Death cleanup continues to use the existing death-animation completion and failsafe timing.

## Battle runtime integration

The live battle remains owned by FarmVsMonsters' existing Phaser 3.90 systems. The original kit's standalone Unit/FXSystem/ProjectileSystem loop is not started as a second battle loop. Instead, `battleAdapter.mjs` converts saved FX Studio settings into the native pooled `EffectDirector` layer format. BattleScene consumes authored fire, hit/damaged, death, projectile trail, impact, movement dust, continuous smoke emitters, and custom projectile images. Advanced dust/smoke/trail alpha, growth, color variance, drift, wobble, depth placement, emitter coordinates, muzzle coordinates, and dust anchors are mapped into the native effect system. Original attack pose curves and movement curves are applied to native plant/monster sprites and as root-transform overlays on skeletal actors; authored per-frame timeline durations are applied to native plant and monster idle/attack animation clips. Projectile scale, speed, arc, spin, and no-sprite mode are mapped to the native projectile simulation. This keeps one source of truth for simulation, object pooling, and frame budgeting.

## Remaining work

- Skeletal actors receive FX Kit movement and attack curves as root-transform overlays while their authored bone clips continue to run; per-bone blending of FX Kit curves into the skeletal hierarchy remains a separate enhancement.
- The standalone original `Unit/FXSystem/ProjectileSystem` implementation is preserved for the FX Studio preview and reuse, while live combat intentionally uses the native Phaser runtime rather than running a second independent simulation loop.
- Complete browser verification and a full production build must pass before this draft PR is ready to merge. Vercel has recently returned its free-tier deployment-rate-limit error, so a failed Vercel check is not a successful visual verification.

These boundaries are intentional and must not be described as completed until implemented and tested.
