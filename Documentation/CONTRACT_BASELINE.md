# Contract Baseline (T0.1)

Re-verification of `CONTRACT_ENGINEERING_SPEC.md` v1.2 section 1 against current `main`.
Documentation only. No code was changed.

- **Commit inspected:** `38545cd75286eafb0a1e3eea4251f8e4e918abee` (main, 2026-12-06)
- **Open PR affecting this area:** #510 (T3.5 standalone preview), head `68b000c`, not merged. Not reflected below except where stated.
- **Spec inconsistency recorded, not edited:** T0.1 text says L1–L20; section 1 defines L1–L21. This baseline covers L1–L21.
- **Evidence levels:** `ran` = executed here; `read` = read in code, not executed; `not verified`.

## Commands run (from `web/`)

| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm test -- --test-reporter=dot` | exit 1; 1180 tests, 1178 pass, 2 fail, 0 skipped |
| `npm run capabilities:check` | exit 1 ("capabilities.json is stale") |
| `npm run package:schema:check` | exit 0 |
| `npm run lint` | exit 0; 0 errors, 45 warnings |
| `npm run build` | exit 0 |

The test, lint, build, schema, and capability commands above were rerun on this exact commit for this review. Lint and build completed successfully; the production build emitted existing Turbopack filesystem-tracing warnings.

The prior audit's "12 failing tests" were historical. With dependencies installed on exact `main`, the remaining failures are:
1. `capabilities-registry.test.mjs`: the generated registry differs from `game/studio/capabilities.json`.
2. `package:validate rejects symbolic links in package folders`: Windows denied symlink creation with `EPERM`.

## Fixture outcomes (`npm run package:validate`)

| Fixture | Result | Diagnostics |
|---|---|---|
| `files from claude/P001` (folder) | VALID, exit 0 | warning `UNTRUSTED_FX_SOURCE` (electric-tree-fx.js never executed) |
| `files from claude/M003.zip` | VALID, exit 0 | warning `ANIMATIONS_NEED_REVIEW`: attack, death, hit, idle, spawn |
| M003.zip extracted to a folder | VALID, exit 0 | same warning |
| `files from claude/` (loose M003 files + P001 dir) | INVALID, exit 1 | `INVALID_PACKAGE`: duplicate normalized path `manifest.json` (folder-normalization collision, not a package defect) |
| **P003** | **not found** | No P003 file exists in the working tree, any branch, or Git history (`git log --all`). The audit's P003 result cannot be reproduced. |

## L1–L21

| # | Spec claim | Status | Current evidence | Level |
|---|---|---|---|---|
| L1 | Plant importer accepts exactly three files | **changed** | `plantPackageZip.server.mjs:5-6`: required `manifest.json`, `preview.png`, `plant-def.json`; optional `pvz-rig.json`, `pvz-effects.json`, `P001-orb-projectile.png`, `electric-tree-fx.js`, `parts-overview.png`, `REPORT.md`; max 16 entries. Cutout monster: exactly 5 files (`cutoutPackageZip.server.mjs:3`). | read |
| L2 | Plant validator ignores unknown fields | **confirmed** | Bogus field added to P001 `manifest.json` and `plant-def.json` → still VALID, exit 0. Same for M003. | ran |
| L3 | Plant ID lowercase, matches `manifest.assetId` | **changed** | `plantPackageImporter.mjs:5,13-14`: regex allows hyphens; input is trimmed and lowercased, so `P001` → `p001`. | read |
| L4 | Sheet 1–24 frames; clips idle/move/attack | **confirmed** | `plantPackageImporter.mjs` frame check; `animationProfiles.mjs:57-59` | read |
| L5 | Five plant behaviors | **confirmed** | registry domain `plant.behavior`: 5 entries | ran |
| L6 | Numeric `LIMITS` not exported | **confirmed** | `plantProfiles.mjs:11` `const LIMITS` (no export) | read |
| L7 | Projectile resolved from existing `plantProjectile`, one | **changed** | Package may ship its own projectile (`manifest.files.projectile`, 448×224, 8 frames). CLI validates with empty `existingAssets`, so registry-only projectiles cannot pass the CLI. Projectile ID is hard-coded as `<id>-orb-projectile` (`validate-package.mjs`, `plant-package-import/route.js`). | read |
| L8 | Effect library: 6 triggers, max 4 per asset | **confirmed** | `MAX_EFFECTS_PER_ASSET = 4` (`effectLibrary.mjs:22`); registry `effect.trigger`: 6 | ran/read |
| L9 | Monster event vocabulary | **confirmed** | registry: 17 events, 4 step kinds, 16 motion states | ran |
| L10 | Curve/part lists not exported | **changed** | Now exported: `CUTOUT_CURVE_FUNCTIONS` (6), `CUTOUT_EASING_FUNCTIONS` (5), `CUTOUT_RIG_PART_TYPES` (3) | ran |
| L11 | Cutout rig is monsters only | **changed** | Plants render `pvzRigProfile` via `PVZCutoutRig` (`BattleScene.js:3320-3355`) | read |
| L12 | Plants use sheet or Studio-editor rig, not from package | **changed** | Packages now supply `pvzRigProfile` (`pvzRigPackageAdapter.mjs`) | read |
| L13 | Test mode for monsters only | **changed** | `studioTestId` generic; plant test commands exist (`BattleScene.js:336-340`, `handleStudioPlantTestCommand`) | read |
| L14 | `StudioInteractionScene` separate from BattleScene | **confirmed** | file exists | read |
| L15 | No Playwright/jsdom | **confirmed** on main | `package.json` devDependencies: eslint only. (PR #510 adds esbuild.) | ran |
| L16 | Plant import spread overwrites Studio edits (E-03) | **confirmed** | `plant-package-import/route.js:~65` `{...(existing||{}), ...validatedAssets}`; `mergeRecord` is wired only into `universalImportWorkflow.mjs` | read |
| L17 | No path to clear `needsReview` (E-04) | **changed** | `operation === "approve-cutout-animation"` in `assets/route.js:693` (#504) | read |
| L18 | Duplicate ZIP extractors; macOS files reject package | **changed** | Shared `safeZipReader.server.mjs` (ignores `__MACOSX`, `.DS_Store`, `Thumbs.db`); per-type wrappers remain. `._*` entries not verified. | read |
| L19 | `engineVersion` must equal `"3.90.0"` | **changed** | `phaserSemverCompatibility.mjs`: Phaser 3.x with minor ≥ 90 | read |
| L20 | One-shot clips wrap; cutout scale not proportional | **changed** | `cutoutPackageImporter.mjs:~67`: looping wraps, non-looping clamps; `cutoutRigScale.mjs` exists | read |
| L21 | Plant `hit`/`death`/`spawn` playback | **resolved (partial)** | Real battle: `death` plays only if the asset has Studio-authored `stateAnimations.death` (`destroyPlant`, `BattleScene.js:6482`); `hit` is hit-stop only (`flashEatenPlant`); no spawn clip. Test mode can play `hit`/`death` via `playStudioTestPlantState`. Package cannot supply these clips. | read |

## Capability registry (T1.1)

- Location: `web/game/studio/capabilities.json` (spec says `web/contracts/`).
- 198 entries, all `declared`; 0 `validated`/`implemented`/`verified`.
- No `validatedBy`/`implementedBy`/`conformanceTest`/`limits`/`schemaRefs` fields exist.
- The generator hard-fails on any status other than `declared`.
- `package:validate` does not read the registry; no `CAPABILITY_NOT_VERIFIED` exists.

## Findings against spec rules

- **Rule 3 (no character-specific code):** `ElectricTreePlantFX.mjs` is attached to every PVZ-rig plant (`BattleScene.js:3354`); hard-codes ring `{150,132,55,78}`, part id `orb`, texture `p001-electric-spark`. `-orb-projectile` naming in the import route and validator. Plant importer defaults `statusEffectId: "electric"` when a package ships a projectile.
- **Rule 4:** legacy importers accept unknown fields silently (L2). `pvz-effects.json` is stored as `pvzEffectsProfile` but never read by runtime; both fixtures have `effects: {}`.
- **T2.1 ownership:** `recordMerge.mjs` lists `rigProfile`, `cutoutRigProfile`, `pvzRigProfile`, `animationProfile` as Studio-owned; spec T2.1 assigns rig fields to the package and `animationProfile` package-first.

## Task status deltas (v1.2 → current)

| Task | Status |
|---|---|
| T1.1 | Implemented but all `declared`; evidence fields absent (evidence guard proposed separately) |
| T1.2 | Mostly done (shared reader; wrappers remain) |
| T1.3 | Universal only; legacy importers not strict |
| T1.4 | Done; diagnostics lack `file`/`severity` (fix proposed separately) |
| T1.5 | Partial (`web/schemas/`: universal + stage only) |
| T2.1/T2.2 | Universal workflow only; plant route unmerged (E-03) |
| T2.3–T2.6 | Implemented per code |
| T3.1–T3.4 | Implemented per code; not run in a browser here |
| T3.5 | PR #510 open |
| T4.*, T5.* | Not started |
| T6.1 | Not started |

## Open questions requiring owner input

1. P003: supply the file or confirm it never existed.
2. Strict legacy unknown fields (decision 3): P001 `plant-def.json` carries `rig`, `effects`, `spriteSheets`, `animations`, `externalId`, `schemaVersion`, most of which the importer does not appear to read. Which are real format fields?
3. T2.1 ownership table vs `recordMerge.mjs` (above).
4. `pvz-effects.json`: consume generically, or reject non-empty content (`UNSUPPORTED_COMPONENT`)?
5. Decision 6 vs grandfathering: with all entries `declared`, `CAPABILITY_NOT_VERIFIED` would reject M003 and P001.
6. Decision 1 (Playwright): required before any capability can reach `verified` by browser conformance.

## Not verified

No browser or Phaser runtime was executed. PR #510 preview/runtime equivalence, visual correctness, and `._*` ZIP entries were not tested.
