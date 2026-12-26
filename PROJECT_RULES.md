# FarmVsMonsters — Project Rules

**Canonical engineering policy.** This file is the single source of truth for cross-project development rules. If a local instruction conflicts with this file, follow this file and update the conflicting instruction rather than maintaining two competing policies. More specific directory instructions may add constraints, but must not weaken these rules.

## 1. Change discipline and baseline

1. Start from the latest `main`; record the exact base commit SHA.
2. Before editing, inspect the current implementation, related tests, recent commits/PRs, data contracts, and observable behavior.
3. Record:
   - requested behavior;
   - existing behavior that must remain unchanged;
   - smallest affected scope and files;
   - adjacent systems and integration points at risk.
4. Add regression protection before changing important behavior when coverage is missing.
5. Prefer small, isolated, reversible changes. Do not bundle unrelated systems in one change.
6. Do not refactor or alter a working neighboring feature merely because it shares a page or component with the requested change.
7. Preserve user-authored data and settings. Unknown fields must not be silently discarded, normalized away, or overwritten.
8. Keep one source of truth for each domain contract. Do not introduce parallel state stores, duplicated configuration, or conflicting fallback values to bypass integration problems.

## 2. Required verification

After changes:
1. Run focused tests for the changed behavior and its regression cases.
2. Run the full test suite.
3. For application changes, run lint and production build.
4. Compare failures against the recorded base commit. Identify pre-existing failures explicitly; any new or unexplained failure blocks merge.
5. For gameplay/UI changes, run relevant browser and Phaser integration checks. Use visual checks when appearance or interaction is part of the requirement. Prefer repeatable Playwright/browser automation with captured screenshots and interaction assertions, plus Phaser integration tests where applicable.
6. Review the final diff for unrelated edits, lost fields, changed defaults, and compatibility regressions.
7. Report exact commands, results, skipped checks, and limitations. Never claim a test, build, or manual visual interaction was performed unless it actually was.
8. Green CI alone does not prove visual or interactive correctness where those are required.
9. If the coding agent has no interactive browser or cannot perform the required visual check, it must not stop the task or claim success. It must run the available automated browser/Phaser checks, attach or link available screenshots/artifacts, and provide the user with a concise manual verification checklist identifying exactly what remains unverified.

## 3. Git and worktree safety

- Preserve all local tracked, untracked, and user-authored work. Inspect repository status and diffs before branch changes, pulls, merges, or commits.
- Prefer an isolated Git worktree for PR validation when the primary worktree may contain unrelated changes.
- Never force-switch branches or overwrite local changes.
- Do not use destructive commands such as `git reset --hard`, `git clean -fd`, or `git stash drop` unless a verified backup or safe local commit exists and the exact affected files have been reviewed.
- If stashing is genuinely necessary, inspect the changes first, use a descriptive `git stash push -m "clear description"`, verify the stash was created, and verify it can be restored. Stash is not a substitute for protecting work; worktrees are preferred where practical.
- Do not pull, merge, or resolve conflicts blindly. Understand each side and preserve both intended changes.
- Do not combine unrelated Atlas, combat runtime, BattleScene, stage, and Studio changes in one commit/PR.

## 4. Data contracts, packages, and compatibility

- Prefer general data-driven systems over ID-specific branches or character-specific patches.
- Do not put executable JavaScript in asset/package data.
- Imports and exports must preserve round-trip data, including supported extension/unknown fields.
- Never silently drop unknown fields. Preserve them or reject the operation with a clear, actionable validation error.
- Re-import must not silently overwrite Studio edits. Detect conflicts and offer an explicit resolution path.
- Keep legacy package compatibility. A unified implementation/feature flag must remain on the legacy path by default until an equivalence gate and regression suite pass.
- Every package, stage configuration, and persisted entity configuration must declare a `schemaVersion`.
- Schema migrations must use explicit, ordered migration functions (for example, `migrateConfig`) from supported older versions to the current version. Migrations must preserve custom/unknown fields, be deterministic, and be covered by fixtures and round-trip tests. Never rewrite source data until migration and validation succeed; retain a recoverable original/version snapshot.
- Imports should be atomic: either the complete validated package is applied, or no partial project mutation remains.
- A corrupt/invalid package must be isolated; it must not disable the game or corrupt other packages. Studio must identify the package, failure reason, and recovery action rather than silently ignoring it.
- The unified/legacy equivalence gate is passed only when automated reference tests for P001, M003, and P003 demonstrate 100% agreement for all applicable authored configuration values and observable outputs: damage values, movement speeds, attack range/count, hit-frame timing, animation/state transitions, and import/export round-trip preservation (including custom fields). Include deterministic combat scenarios and compare normalized outputs; any mismatch blocks enabling the unified path by default. Document fields that are intentionally unsupported by a reference asset rather than silently excluding them.

## 5. Phaser performance and resource lifecycle

- Explicitly manage the lifecycle of Phaser resources, including Textures, audio, animations, and other cached assets, when entities are deleted, packages are replaced, or stages/scenes are unloaded.
- Before destroying a cached resource, account for shared ownership/references. Never destroy a texture or audio asset that is still used by another live entity, scene, or package.
- Deleting an entity or farmer must not silently delete its source files. Before physical deletion, compute all references across entities, stages, packages, and Studio projects. If any reference remains, block deletion or detach only the selected reference. For unreferenced files, require explicit user confirmation and prefer a recoverable trash/archive with restore support over immediate permanent deletion. Shared/original source assets must never be removed implicitly.
- Avoid duplicate cache entries and repeated decoding/loading. Reuse shared resources where appropriate and release them when their final owner is gone.
- Establish measured, configurable asset budgets for atlas dimensions, encoded file size, frame count, decoded memory, and audio size/duration.
- Do not impose a universal 2048x2048 or 4096x4096 cap without checking existing assets, target devices, renderer constraints, and measured performance. Prefer validation with actionable Studio feedback, compression, and atlas splitting where needed.
- Add tests or diagnostics for repeated stage changes, entity deletion, package replacement, and scene teardown to detect stale cache entries and memory growth.
- On entity destruction or scene shutdown, explicitly dispose of owned timers/time events, tweens, event-bus subscriptions, input/physics listeners, and other callbacks. Prefer scene-scoped event registration and lifecycle cleanup; make teardown idempotent and safe when invoked more than once.
- Use object pooling for frequently created/destroyed projectiles, particles, and transient combat effects when profiling shows allocation/GC pressure. Reset pooled objects completely on acquire/release (state, listeners, timers, physics, visibility, and references); do not pool indiscriminately when pooling increases complexity or memory use.
- Drive movement, cooldowns, animation progression, and time-based combat logic from elapsed time (`delta`/time values), not assumptions about a fixed render frame rate. Convert speeds to world-units-per-second and timers to elapsed milliseconds/seconds. Frame-indexed animation events such as `hitFrame` must be scheduled against animation/frame timing or elapsed animation time, not raw render-frame counts. Test equivalent outcomes under different simulated frame rates (for example 30, 60, and 144 FPS) and with variable delta.
- Profile draw calls, texture switches, overdraw, and memory on representative target devices before optimizing. Do not claim a smaller atlas automatically reduces draw calls.

## 6. Localization and player-facing text

- Player-visible strings must use localization keys backed by locale resources, including buttons, tooltips, dialogs, gameplay messages, accessibility labels, and validation shown to players.
- Do not hardcode player-facing text in components, game runtime, or design/configuration data.
- Arabic may remain the current/default locale, but code and data must not assume Arabic is the only future language.
- Keep developer diagnostics, internal logs, and source comments separate from player-facing copy.
- Missing translation keys should have a defined safe fallback and should be detectable during development/CI.

## 7. Logging and error handling

- Fail safely in production: contain failures, preserve valid state, and keep unrelated gameplay/features available where possible.
- In development, surface actionable diagnostics with enough context to identify the failing operation and source.
- Production logs must be structured and useful while excluding secrets, credentials, personal data, and sensitive user content.
- Do not swallow exceptions or replace failures with misleading success states.
- User-facing errors should be understandable and localized; developer logs should retain technical detail.
- Import/validation failures must leave the project in its previous valid state and provide a clear Studio report.

## 8. Studio data safety, autosave, and history

- Provide autosave, version snapshots, or multi-step Undo/Redo for significant Studio edits.
- Before destructive or broad operations (bulk import, delete, replace, migration), create a recoverable checkpoint or require an explicit confirmation with a clear impact summary.
- Preserve the previous valid state if an operation fails midway.
- Maintain a change history sufficient to identify and restore a prior version of important Studio data.
- Never overwrite user edits silently during reload, re-import, migration, or autosave conflict resolution.
- Clearly distinguish saved, unsaved, saving, and failed states.

## 9. Atlas and asset pipeline

- Validate image, JSON, and audio pairing using exact IDs/relative paths or exact basenames; avoid ambiguous partial matching.
- Preview each plant/monster asset before import and verify transparency/background removal.
- Only import supported audio formats (currently `.ogg` where that is the declared pipeline contract); reject unsupported files clearly.
- Preserve frame offsets/origins, animation ranges, frame rate, combat metadata, and audio timing through import/export.
- Keep asset thumbnails representative (first frame, correct crop/scale, transparent artwork on the intended background); do not show an entire sprite sheet where a single frame is expected. A white thumbnail background is restricted to administrative asset lists/previews inside Studio. It must not leak into player-facing cards, selection screens, or gameplay, which must preserve transparent artwork and the established Farm Green/glassmorphism visual language.
- Re-importing an existing ID requires explicit confirmation and conflict handling.

## 10. Combat and gameplay contracts

- Keep combat behavior data-driven (for example range, facing, movement speed, hit frame/events, and attack count); do not add per-character runtime special cases.
- The entity configuration (Entity Config) is the sole runtime source of truth for attack range, attack count, movement speed, hit-frame/event timing, and other combat parameters. The Atlas import/editor UI is only an authoring interface that validates and writes these values into the entity configuration; BattleScene and all combat runtimes must read the persisted entity configuration, never query or depend on the Atlas page/UI.
- Apply damage at the configured hit frame/event. Do not retarget in the middle of an attack.
- Preserve state priorities such as death taking precedence over hurt, and prevent overlapping/restarting attacks from violating the current combat action.
- Use one consistent grid-distance definition everywhere. A distance of zero empty cells means the entities occupy the same cell; one complete empty cell between them means they are not in zero-distance contact.
- When a target dies or is removed, release its collision/occupancy state so other entities can continue moving and reacquire valid targets. Test this explicitly.
- FX and combat values must remain editable/configurable rather than hidden in hardcoded runtime constants.

## 11. Battle HUD, Studio editor, and live Phaser parity

- Decorative frames/art uploaded by the user belong behind the functional gameplay element they decorate. Functional cards, text, counters, and controls remain in front.
- The plant-card container is a real group with consistent membership/parent relationships across add, remove, load, save, and export.
- Moving the group moves its unlocked child cards and assigned decorative frame. Resizing the group updates child geometry according to the documented group contract; individual card dimensions remain independently editable.
- Child hit targets must remain independently selectable/resizable above the group frame. The group remains selectable/draggable in unused container space without intercepting child input.
- Legacy layouts and unavailable stage-roster reads must not silently erase saved cards. Explicit empty selection must remain distinct from legacy/unset empty data.
- Studio preview and live Phaser battle must use the same saved data and layout semantics.
- Any change to these contracts requires regression coverage for editor behavior and live battle integration.
- Keep Studio administrative presentation separate from player-facing presentation. White backgrounds for asset thumbnails apply only inside Studio administrative lists/previews; player-facing screens use transparent assets and the established Farm Green visual system.
- In stage/plant/monster selection screens, prevent horizontal scrolling and size the layout to fit the supported viewport. Vertical scrolling is allowed when content exceeds the available viewport; do not hide overflow in a way that makes selectable entities unreachable. Ensure keyboard/controller navigation can reach content beyond the initial viewport where those input modes are supported.

## 12. Stage and content ownership

- Stage configuration is the source of truth for the content assigned to that stage.
- Deleting a stage assignment, farmer, plant, monster, or asset reference is distinct from deleting its underlying source files. File deletion follows the reference scan, explicit confirmation, and recoverable-trash policy in Section 5.
- Plants, monsters, and farmer assignment must be represented by explicit validated stage data, not duplicated ad hoc state.
- A stage may have exactly one assigned farmer when the farmer system is enabled; farmer asset deletion must handle its associated files and references safely.
- Failed stage-grid/config loading must not persist fallback calibration or fabricated settings as if they were valid user data.

## 13. Documentation and instruction maintenance

- This file is the canonical cross-project rules document. Tool-specific instruction files should point here and contain only concise tool/workflow guidance or genuinely local constraints.
- Do not copy the full policy into multiple files. Avoid drift by linking to this document. Tool entry-point files such as `CLAUDE.md` and `.github/copilot-instructions.md` should be concise pointers to this canonical document, not alternate constitutions. Add separate domain-specific reference files only when their detailed specifications are substantial; they must link back to this file and must not redefine or contradict cross-project rules.
- Review these rules approximately every three months and after significant incidents; add lessons learned from real regressions.
- A documentation change alone is not compliance. Convert applicable rules into regression tests, CI checks, validation, runtime diagnostics, and review checklists.
- When a rule cannot yet be automated, state the manual verification required and record whether it was performed.

## 14. Definition of done

A change is done only when the requested behavior is implemented, existing behavior is protected, relevant checks are complete or transparently marked as outstanding, data is preserved, and the final report accurately describes the evidence. Do not merge while required checks are pending, newly failing, or unexplained.
