# Phase 1: FX Studio Architecture Audit

## Scope and evidence

This audit describes the repository at `main` commit `6b3ebf9b22b0054a8794b5a14d7bfcea8729475b`. It is a read-only architecture review; it does not implement later-phase features, modify assets, or approve/publish any asset. “Confirmed” means the behavior or contract is present in the current source or a checked-in fixture. Recommendations are explicitly identified as proposals.

The repo has two distinct authoring/import routes relevant to generated assets:

1. `/fx-studio` is the current shared character workspace for plants and monsters.
2. `/studio/plant-package-import` and `/studio/cutout-import` validate separate, versioned ZIP formats and create local Studio drafts.

The original FX editor is embedded in the current workspace; the gameplay remains in the existing Phaser 3.90 battle runtime. There is no need for a parallel Studio or game runtime.

## Architecture and data flow

```text
Studio login (/api/studio/session)
  └─ signed HttpOnly session cookie
      ├─ /fx-studio (React workspace)
      │   ├─ /api/studio/assets (read asset records and image previews)
      │   ├─ /fx-kit/fx_studio.html (existing editor in a same-origin iframe)
      │   ├─ /studio/fx-kit/FxStudioFrame.jsx (same-origin postMessage bridge)
      │   ├─ /api/studio/assets PATCH (FX profile / projectile / effects edits)
      │   └─ /fx-studio/rig (existing skeletal-rig editor)
      ├─ /studio/plant-package-import
      │   └─ /api/studio/plant-package-import
      └─ /studio/cutout-import
          └─ /api/studio/cutout-import

Authorized local draft registry + immutable image files
  └─ scripts/sync-studio-source-assets.mjs
       ├─ validates selected tested assets and dependency closure
       ├─ builds catalog records and copies immutable asset files
       └─ commits/pushes to studio/assets
            └─ reviewed release workflow publishes to production

BattleScene (single Phaser runtime)
  ├─ plant combat profiles → plant projectile simulation → canonical status resolver
  ├─ monster behavior events → injected BattleScene executors → monster projectile simulation
  ├─ effectLibrary → EffectDirector (cosmetic VFX)
  └─ monsterStatusEffects → gameplay modifiers/damage + status visuals
```

### FX Studio and editors

| Verified path | Responsibility |
|---|---|
| [`web/app/fx-studio/page.js`](../web/app/fx-studio/page.js) | `/fx-studio` entry, reads an optional asset ID from the query string. |
| [`web/app/fx-studio/FxStudioWorkspace.jsx`](../web/app/fx-studio/FxStudioWorkspace.jsx) | Auth/session check, asset list and selection, character upload, frame-grid preview, and editor composition. |
| [`web/app/studio/fx-kit/FxStudioFrame.jsx`](../web/app/studio/fx-kit/FxStudioFrame.jsx) | Same-origin bridge to the existing FX Kit page; loads the selected asset and posts profile changes back to the server. |
| [`web/public/fx-kit/fx_studio.html`](../web/public/fx-kit/fx_studio.html) | Existing visual authoring surface and preview. It is not a second live game runtime. |
| [`web/app/fx-studio/FxProjectileLibrary.jsx`](../web/app/fx-studio/FxProjectileLibrary.jsx) | Separate projectile asset selection/upload, normalized launch anchor, scale, and character-profile association. |
| [`web/app/studio/EffectPicker.jsx`](../web/app/studio/EffectPicker.jsx) | Existing shared effect picker used by the FX workspace. |
| [`web/app/fx-studio/rig/page.js`](../web/app/fx-studio/rig/page.js), [`SkeletalRigStudio.jsx`](../web/app/fx-studio/rig/SkeletalRigStudio.jsx), [`PartCutter.jsx`](../web/app/fx-studio/rig/PartCutter.jsx) | Existing rig editing route, editor, and part-cutting component. |
| [`web/game/fxkit/battleAdapter.mjs`](../web/game/fxkit/battleAdapter.mjs) | Converts a subset of FX Kit settings into the native battle effect/animation/projectile contracts. |

`FxStudioFrame` loads the asset record and image from `/api/studio/assets`, builds an atlas from the character frames and optional projectile image, and transfers the data to the iframe with origin-checked `postMessage`. Changes are serialized through a single save queue and sent as authenticated `PATCH /api/studio/assets` requests. The editor displays a local-draft save state; that message is not a production-publication confirmation.

The original editor/runtime modules are available under [`web/game/fxkit/`](../web/game/fxkit/), but the live battle adapter maps authored settings into the game's existing `EffectDirector` and `BattleScene`. The standalone FX Kit simulation must not be started as a second battle loop.

### Import, registry, and persistence

| Verified path | Responsibility |
|---|---|
| [`web/app/api/studio/assets/route.js`](../web/app/api/studio/assets/route.js) | Authenticated Studio asset API: list/read, upload, update, lifecycle, reference validation, and production read/publish boundaries. |
| [`web/game/studio/signedSession.mjs`](../web/game/studio/signedSession.mjs), [`web/app/api/studio/session/route.js`](../web/app/api/studio/session/route.js) | HMAC-signed, expiring Studio session and the login/session endpoint. The cookie is HttpOnly, SameSite strict, and Secure in production. |
| [`web/game/studio/storageDriver.mjs`](../web/game/studio/storageDriver.mjs) | Selects local storage outside production and GitHub-backed reads in production; local Studio writes are disabled in production. |
| [`web/game/studio/localRegistryStore.mjs`](../web/game/studio/localRegistryStore.mjs), [`localJsonStore.mjs`](../web/game/studio/localJsonStore.mjs) | Versioned local registry snapshot, content-hash concurrency check, atomic JSON write, and serialized local state lock. |
| [`web/game/data/studioAssetRegistry.json`](../web/game/data/studioAssetRegistry.json) | Checked-in asset registry; records include asset type/path, draft lifecycle, profiles, revision, and historical versions. |
| [`web/game/studio/assetVersions.mjs`](../web/game/studio/assetVersions.mjs) | Asset snapshot, revision, restore, and clone behavior. |
| [`web/scripts/sync-studio-source-assets.mjs`](../web/scripts/sync-studio-source-assets.mjs) | Uses a temporary Git worktree to sync tested assets and dependency closure, immutable files, catalogs, and stage config to `studio/assets`; checks revision/path conflicts and pushes that source branch. |
| [`web/app/api/studio/stage-encounters/route.js`](../web/app/api/studio/stage-encounters/route.js), [`stageEncounterGitHubStore.mjs`](../web/game/studio/stageEncounterGitHubStore.mjs) | Stage configuration differs from asset editing: an authorized production Studio request can read/write the configured source branch using a server-side GitHub token and SHA checks. Anonymous production reads use the bundled published configuration. |
| [`web/app/api/studio/stage-release/route.js`](../web/app/api/studio/stage-release/route.js) | Requires local Studio write mode and explicit test/report confirmations, syncs the source, then dispatches the release workflow. |

The asset registry and package-import API use local files for drafts. Package routes also reject production imports. Production asset API reads use GitHub-backed data; its asset mutations are explicitly denied where the local-only write helpers are used. The existing sync script is the established local-draft-to-source-branch workflow. Do not treat an API success for a local draft as proof that the draft was remotely synchronized or published. Deployment filesystem durability for these local drafts depends on the deployment environment and is not guaranteed by the application code.

The separate stage-encounter flow writes authorized stage edits to the GitHub Studio source branch (not production `main`) using the server-held token and expected SHA. Publication remains a separate reviewed workflow. This is not the storage mechanism used by the FX Studio asset profile editor.

The signed session is based on a shared Studio administrator token and HMAC secret, not a per-user asset namespace. The current registry is shared among authorized Studio sessions; user-level draft isolation is not implemented by this model.

### Plant package format and profile contract

Confirmed in [`web/game/studio/plantPackageZip.server.mjs`](../web/game/studio/plantPackageZip.server.mjs), [`plantPackageImporter.mjs`](../web/game/studio/plantPackageImporter.mjs), and [`plantProfiles.mjs`](../web/game/studio/plantProfiles.mjs):

- ZIP size is at most 20 MiB, with at most 16 files and 8 MiB per compressed/uncompressed entry. Entries may be at the archive root or inside one directory.
- The required files are `manifest.json`, `preview.png`, and `plant-def.json`. Unexpected or duplicate files are rejected. Absolute paths, traversal segments, encrypted/unsupported compression, invalid local headers, and size mismatches are rejected.
- `manifest.json` requires `packageVersion: 1`, `schemaVersion: 1`, `assetType: "plant"`, a matching `assetId`, and the exact `files.preview` / `files.definition` values.
- `preview.png` must be a transparent 512×512 PNG. The definition has `assetType: "plant"`, a lowercase slug ID matching the manifest, name, grid (`rows`, `columns`, `frameCount`), optional animation profile, and combat configuration.
- Frame count is bounded at 24 and the grid must have sufficient capacity without a completely empty row. The importer currently defaults an omitted grid to 3×3/9 frames.
- Combat mode is one of `projectile`, `blocker`, `melee`, `contact`, or `energy`. A projectile plant must reference a non-archived `plantProjectile` already present in the registry. Combat settings are normalized and range-checked by `createStudioPlantCombatProfile`.
- The basic sprite animation profile consists of `idle`, `move`, and `attack` clips with start/end frames, FPS, loop behavior, and optional per-frame durations. It is not a general arbitrary-state animation package.
- A projectile plant's gameplay `statusEffectId` is resolved through the canonical monster status-effect ID resolver. Projectile artwork is a separate asset, not executable package content.

### Monster cutout package format and rig contract

Confirmed in [`web/game/studio/cutoutPackageZip.server.mjs`](../web/game/studio/cutoutPackageZip.server.mjs), [`cutoutPackageImporter.mjs`](../web/game/studio/cutoutPackageImporter.mjs), and [`pvzRig.mjs`](../web/game/studio/pvzRig.mjs):

- ZIP size is at most 20 MiB, with at most 32 entries and 8 MiB per entry. Required files are `manifest.json`, `preview.png`, `monster-def.json`, `pvz-rig.json`, and `pvz-effects.json`. Extra/duplicate files, traversal/absolute paths, encryption, unsupported compression, malformed headers, or size mismatches are rejected.
- `manifest.json` and `monster-def.json` must agree on monster type and external ID. The manifest requires package/schema version 1 and a Phaser engine declaration compatible with the supported range (Phaser 3.90.0 through the end of the Phaser 3 major line). Patch releases and later 3.x minor releases are accepted; pre-3.90 and Phaser 4 are rejected. Its file map must exactly name the four package files other than the manifest.
- The 512×512 preview is a transparent PNG. The definition declares a `preview.png` source crop with native-centered fit, integer source width/height and offsets that must fit within 512×512; the rig source dimensions must match that crop.
- Rig version 1 uses `rigType: "cutout-procedural"` and pixel coordinates. It has a root pivot, no more than 64 parts, at most 512 tracks, and supported part types `sprite-part`, `wheel`, and `helical-cone`. Sprite parts carry polygon masks and optional cut-from-body behavior; wheel geometry includes radii and tilt; helical-cone geometry carries axis, knots, profile, and window.
- Tracks target declared part IDs and support `x`, `y`, `rot`, `sx`, `sy`, and `turnsPerCycle`. Curves are declarative data (`const`, `sin`, `bounce`, `pulse`, `sum`, `keyframes`) and keyframe easing is limited to the validated set. The importer evaluates these descriptors as data; it does not execute package JavaScript.
- Definition animation entries may be `rig` or `needs-review`; each `rig` entry must have a matching rig animation. Every rig animation is structurally validated, even if marked for review. A reviewed rig-backed `walk` animation is mandatory. Sprite sheets must be explicitly empty.
- `pvz-effects.json` is currently checked only for an object-valued `effects` property. The importer does not normalize or transfer those values into the Studio asset; `cutout-import` preserves an existing canonical `monsterStatusEffects` profile or supplies the canonical defaults. Do not claim imported package effect settings are supported.

### Actual committed M003 fixture

The importer test reads the real repository fixture under [`files from claude/`](../files%20from%20claude/), including `M003.zip`, its unpacked JSON files, and `preview.png`. [`web/tests/cutout-package-importer.test.mjs`](../web/tests/cutout-package-importer.test.mjs) confirms:

- The ZIP identity is `M003`; its rig includes two wheels.
- Only `walk` is available and reviewed. `idle`, `attack`, `hit`, `death`, and `spawn` are in `needsReview`.
- The reviewed walk profile has a 666.67 ms loop and 34 px stride.
- The drill's `turnsPerCycle` constant is 6; the generated adapter descriptor has drill rate 6, two wheel descriptors, and expected cut-body flags for leg/head.
- The rig supports data-driven parent transforms, polygon masks, wheel tilt, and helical drill geometry, and the importer rejects cyclic hierarchies and malformed tracks.

At battle time, `BattleScene` builds runtime definitions only from `reviewedAnimations`. `resolveCutoutAnimationState` prefers the requested state but has explicit fallback lists; e.g. M003 attack/hit/death/spawn requests resolve to its available `walk` state. Therefore these actions can still occur through the battle state logic, but M003 does **not** contain distinct reviewed attack, death, hit, idle, or spawn animation content. Do not describe those states as imported or supported animations.

### Projectiles, attacks, and events

| Verified path | Responsibility |
|---|---|
| [`web/game/studio/plantProfiles.mjs`](../web/game/studio/plantProfiles.mjs) | Plant combat modes and bounded projectile parameters, trajectory, offsets, collision radius, animation-independent status ID. |
| [`web/game/studio/monsterProfiles.mjs`](../web/game/studio/monsterProfiles.mjs) | Monster archetype multipliers and normalized monster projectile configuration. |
| [`web/game/studio/monsterEventRuntime.mjs`](../web/game/studio/monsterEventRuntime.mjs) | Data-only monster behavior normalization, attack definitions, event IDs, step types, time-ordered event planning/player, and limits. |
| [`web/game/studio/monsterBattleEvents.mjs`](../web/game/studio/monsterBattleEvents.mjs) | Shared host adapter used by BattleScene and the Studio arena; uses tick-driven updates rather than `setTimeout`. |
| [`web/game/scenes/BattleScene.js`](../web/game/scenes/BattleScene.js) | Actual target choice/range checks, plant and monster attack execution, projectile movement/collision/impact, status damage, effects, and cleanup. |
| [`web/game/studio/projectileTrajectory.mjs`](../web/game/studio/projectileTrajectory.mjs) | Shared trajectory calculations for straight, arc, sine, Bezier, and configured path data. |

Monster event IDs include spawn/idle/walk/run/jump/land/attack/projectile-impact/hurt/hurt-heavy/death/explosion and selected status events. The four step kinds are `motion`, `fx`, `sound`, and `projectile`. Attacks carry an ID, melee/projectile kind, enabled state, independent `cooldownMs`, damage multiplier, and normalized projectile settings. A projectile event step references an enabled projectile attack by ID.

Plant combat settings are stored on `asset.combat`; FX loadout projectile art/anchor/effects are stored as an asset reference inside `asset.fxProfile.profile.projectileAttachment`. These are related but distinct records. `BattleScene` simulates projectiles, tracks target offsets/collision radius/trajectory, applies damage/status on impact, and emits monster impact events. Projectile image references are also part of dependency discovery and sync closure. No built-in plant-to-projectile mapping is added by [`web/game/data/projectileDesigns.mjs`](../web/game/data/projectileDesigns.mjs).

### VFX and combat Status Effects are different systems

| System | Confirmed modules | Semantics |
|---|---|---|
| Cosmetic VFX / audio | [`web/game/vfx/effects/effectLibrary.mjs`](../web/game/vfx/effects/effectLibrary.mjs), [`effectPreview.mjs`](../web/game/vfx/effects/effectPreview.mjs), [`EffectDirector.mjs`](../web/game/vfx/effects/EffectDirector.mjs), [`effectAssignments.mjs`](../web/game/vfx/effects/effectAssignments.mjs), [`effectAnchors.mjs`](../web/game/vfx/effects/effectAnchors.mjs) | Named IDs, visual/audio triggers, declarative layers, preview, normalized anchor and target-type validation. Library comments explicitly state this system does not change combat damage or movement. |
| Gameplay status effects | [`web/game/studio/monsterStatusEffects.mjs`](../web/game/studio/monsterStatusEffects.mjs), [`web/game/scenes/BattleScene.js`](../web/game/scenes/BattleScene.js), [`web/game/vfx/effects/PVZStatusEffects.mjs`](../web/game/vfx/effects/PVZStatusEffects.mjs) | Canonical effect profile resolves duration, stacking, immediate/DOT damage, armor handling, movement/attack modifiers, and state. BattleScene owns gameplay consequences. PVZ code is used for appearance and zeroes its legacy gameplay modifiers before rendering. |

The 23 canonical gameplay effect IDs are `electric`, `chill`, `freeze`, `burn`, `poison`, `fume`, `butter`, `sap`, `hypno`, `shrink`, `knock`, `splash`, `explode`, `squash`, `mine`, `chomp`, `blow`, `magnet`, `spikes`, `stun`, `laser`, `plasma`, and `tangle`. A separate explicit alias map maps visual IDs such as `electric-shock`, `smoke-puff`, and `explosion` to those canonical IDs. Preserve both the canonical IDs and aliases. The effect library also has its own cosmetic IDs/triggers; do not merge those IDs or let cosmetic VFX settings own combat outcomes.

`EffectDirector` and BattleScene use delayed Phaser calls, emitters, tweens, overlays, and auras; scene shutdown/death cleanup must be checked for every new visual type. `effectPreview` is an approximation, not the battle renderer. `VFXEventBus` is a VFX-only event bus and is not the monster behavior event player.

## Confirmed security and import boundaries

- Studio APIs verify the signed session. Asset upload and both package import routes require authentication; package import and draft writes are local/development-only. GitHub credentials are read from server environment variables, not supplied by the browser.
- Normal asset uploads allow declared MIME categories and 8 MiB maximum, then check file signatures in [`web/game/studio/assetTypes.mjs`](../web/game/studio/assetTypes.mjs). Package ZIPs have their separate 20 MiB archive and entry limits.
- Import routes extract and validate package JSON and image bytes before taking the registry mutation lock. They write immutable image paths and the registry atomically, roll back files on a failed registry write, and create revision snapshots when replacing an asset.
- The import formats contain JSON and image files only. No package JavaScript is loaded or evaluated. Future Claude import must preserve this property: define an allow-listed, versioned JSON schema; reject unsupported fields/values and unsafe references before mutation; treat images as bytes; and never import executable code, dynamic module names, or event callbacks.
- The asset API validates effect IDs/anchors/projectile attachments, status profiles, state animations, behavior event data, IDs, paths, and lifecycle changes. It also tracks dependencies and supports explicit restore/archive/delete paths. New package references must flow through these existing checks and dependency/lifecycle mechanisms.
- The signed session is shared-admin access rather than per-user authorization. Do not advertise user-isolated drafts until the auth model and storage namespace are actually changed and tested.

## Gaps and minimum architecture changes for Phases 2–7

The items below are proposals, not claims about existing features.

1. **Phase 2 — Shared plant/monster authoring:** Extend the existing `/fx-studio` workspace and existing rig editor with shared asset selection, frame/part preview, declarative package validation, and explicit plant/monster-specific profile panels. Reuse existing registry, importer helpers, asset versioning, and authenticated APIs. Do not create a second editor or Phaser runtime. Keep different package schemas and combat profiles versioned rather than forcing them into one ambiguous schema.
2. **Phase 3 — Projectiles and attack wiring:** Make imported attack definitions reference registered projectile assets by ID and validate through the existing behavior/profile normalizers. Preserve one mapping from launch/impact anchors and offsets into `BattleScene`; add real runtime integration tests for range, target movement, cooldowns, damage modifiers, impact, and cleanup.
3. **Phase 4 — Cosmetic VFX authoring:** Extend the effect-library layer contract and existing preview/picker/EffectDirector path. Validate every serialized property against the runtime layer types and test preview-to-battle mapping. Keep VFX cosmetic and independent of combat status configuration.
4. **Phase 5 — Status-effect authoring:** Reuse `monsterStatusEffects.mjs` as the sole canonical mapping/profile owner. Add import/editor validation that preserves canonical IDs and aliases, while BattleScene remains the gameplay authority. Test damage/armor, duration/stacking, visual positioning, preview isolation, and teardown behavior.
5. **Phase 6 — Safe package import and persistence:** Keep ZIP parsing and schema validation server-side. Add route-level integration tests exercising auth, extraction, registry and immutable-file transaction, rollback, restore, and dependency references. For deployable durable drafts, either persist to a supported durable server-side store or use the existing reviewed source-branch flow with a clear pending/saved/synced state; do not silently treat an ephemeral local filesystem draft as durable. Any GitHub mutation must be server-side, session-authorized, restricted to configured non-production source refs, and SHA/version checked.
6. **Phase 7 — Runtime/release validation:** Use existing catalog sync, Studio lifecycle/test records, `BattleScene`, and the existing release workflow. Promote only explicitly reviewed animation states; do not silently fall back and label a different animation as authored support. Keep publishing separate from import and require the established release gates.

## Dependency map

```text
FxStudioWorkspace / existing Rig editor
  ├─ plant package validator ─ plantProfiles ─ plant projectile simulation ─ status ID resolver
  ├─ cutout package validator ─ pvzRig ─ reviewed animation map ─ BattleScene
  ├─ EffectPicker ─ effectAssignments / effectAnchors ─ effectLibrary
  │                                              ├─ effectPreview (approximation)
  │                                              └─ EffectDirector (battle VFX)
  ├─ FxProjectileLibrary ─ typed projectile asset ID ─ fxProfile attachment
  └─ API session ─ assets API ─ shared registry + revisions + dependency references
                         └─ local draft ─ sync-studio-source-assets ─ studio/assets
                                                         └─ reviewed release workflow

monster behavior profile ─ normalizeMonsterBehavior ─ monsterBattleEvents
                                               └─ BattleScene host executors
monsterStatusEffects ─ canonical effect IDs/aliases ─ BattleScene damage/state
                                                    └─ PVZ / EffectDirector visuals
```

## Existing tests and proposed test plan

The repository's test runner is `node --test tests/*.test.mjs` in [`web/package.json`](../web/package.json). Focused existing test files include:

- Plant/cutout formats: [`web/tests/plant-package-importer.test.mjs`](../web/tests/plant-package-importer.test.mjs), [`web/tests/cutout-package-importer.test.mjs`](../web/tests/cutout-package-importer.test.mjs).
- FX bridge, profile conversion, and save queue: [`studio-fx-workspace.test.mjs`](../web/tests/studio-fx-workspace.test.mjs), [`studio-fx-profile-serialization.test.mjs`](../web/tests/studio-fx-profile-serialization.test.mjs), [`studio-fx-save-queue.test.mjs`](../web/tests/studio-fx-save-queue.test.mjs), [`studio-fx-kit-adapter.test.mjs`](../web/tests/studio-fx-kit-adapter.test.mjs).
- Rig runtime: [`studio-phaser-skeletal-rig.test.mjs`](../web/tests/studio-phaser-skeletal-rig.test.mjs), [`studio-rig-editor.test.mjs`](../web/tests/studio-rig-editor.test.mjs), [`studio-rig-editor-model.test.mjs`](../web/tests/studio-rig-editor-model.test.mjs).
- Projectile and status logic: [`studio-projectile-trajectory.test.mjs`](../web/tests/studio-projectile-trajectory.test.mjs), [`studio-projectile-launch-origin.test.mjs`](../web/tests/studio-projectile-launch-origin.test.mjs), [`studio-projectile-muzzle-anchor.test.mjs`](../web/tests/studio-projectile-muzzle-anchor.test.mjs), [`monster-status-effects.test.mjs`](../web/tests/monster-status-effects.test.mjs), [`plant-projectile-status-effect-link.test.mjs`](../web/tests/plant-projectile-status-effect-link.test.mjs).
- VFX: [`effect-library.test.mjs`](../web/tests/effect-library.test.mjs), [`effect-director.test.mjs`](../web/tests/effect-director.test.mjs), [`vfxFoundation.test.mjs`](../web/tests/vfxFoundation.test.mjs).

Recommended phase gates:

| Phase | Behavioral/integration tests to add or extend |
|---|---|
| 2 | Plant and monster package fixtures load into the existing workspace; malformed JSON/schema and invalid image/grid/crop are rejected without registry changes; shared editor operations preserve type-specific profile fields. |
| 3 | Run attacks through BattleScene or a runtime host harness: independent cooldowns, range/target movement, exact once-only offsets, damage multiplier, collision/impact, missing/dead target, duplicate event suppression, and scene/death cleanup. |
| 4 | Validate every authored effect layer against EffectDirector; compare deterministic preview parameters with runtime-adapter output; verify delayed/aura/tween objects stop on scene shutdown and target death. |
| 5 | Test all canonical IDs/aliases against plant projectile payloads and BattleScene; cover duration, stacking, armor, status visual transform, no persistent-state mutation in preview, and cleanup at expiry/death. |
| 6 | Invoke the actual import API with authenticated/unauthorized sessions and real ZIP fixtures; verify durable read after storage reinitialization, revisions/restore/dependencies, rollback after file/registry failure, and safe retry/sync conflict behavior. |
| 7 | Execute the imported package in the actual battle runtime; assert only reviewed animation states are selected, release workflow source/target/check inputs are validated, and publication remains blocked until required checks pass. |

## Risks, compatibility, and migration notes

- Package versions are explicitly version 1. Add a new schema version or an explicit migration before changing the current format; do not reinterpret existing version-1 JSON.
- Preserve `asset.id`, `externalId`, immutable asset paths, registry revision history, dependency IDs, effect IDs/aliases, profile versions, and all existing catalog fields. Replacing an asset must continue to preserve/restore prior revisions and referenced assets.
- M003's current package is intentionally walk-only for reviewed rig animation. Marking additional states as reviewed requires actual authored tracks and runtime verification, not just adding state names to the manifest.
- Sprite-sheet animation profiles, character state-animation assets, procedural cutout rigs, and skeletal rig profiles are separate existing mechanisms. A new editor must not overwrite one with another or assume the same coordinate system.
- FX Kit's legacy preview schema is adapted to native runtime fields; not every original editor control necessarily maps one-to-one. Validate the adapter, not only the editor preview.
- The effect-library preview is approximate. Cosmetic VFX and combat statuses intentionally have separate IDs, timing, ownership, and effect paths.
- Local asset/package drafts use repository files and are not an account-isolated durable cloud store. The stage encounter API has a separate GitHub-backed source-branch persistence path; do not conflate the two.
- The historic [`Documentation/STANDARD_RIG_RUNTIME.md`](STANDARD_RIG_RUNTIME.md) describes a smaller five-effect controller, while current `monsterStatusEffects.mjs` defines 23 canonical effects. Treat source and current tests as authoritative; update stale docs only when the corresponding later-phase feature is changed.

## Verification performed for this audit

This deliverable is documentation-only. The source contracts, package fixture definitions, existing test file contents/names, import routes, and runtime adapters were inspected. No tests, lint, build, browser visual verification, or release workflow were run, and this document does not claim that they passed.
