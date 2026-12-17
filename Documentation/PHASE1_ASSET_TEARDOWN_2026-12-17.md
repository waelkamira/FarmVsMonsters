# Phase 1 asset-manager teardown during loading — 2026-12-17

## Scope

Added `web/tests/asset-manager-destroy-during-load.test.mjs` to cover scene teardown while a Phaser audio batch is already in flight.

## Regression covered

The test starts a two-file audio batch, destroys the manager before Phaser emits `complete`, then simulates Phaser finishing the queued files. It verifies that:

- the pending `loadGroup()` rejects because the manager was destroyed;
- successfully completed files are rolled back from the audio cache;
- no active group or local resource reference is retained;
- the manager detaches its scene reference after the shared load queue settles.

This is a lifecycle test only; it does not change gameplay, audio settings, or manifests.

## Previous validation

GitHub Actions run 49714298911 for commit d0c3f628e3d8a09ef823554c50c5f8cbde4003b7 completed successfully. Its validate job passed dependency installation, Phase 1 gameplay tests, ESLint, and production build. That run validates the audio partial-group rollback test at d0c3f62, not this new teardown regression.

## Current validation

The teardown regression is committed separately and requires its own GitHub Actions run. No local Node/npm, lint, or Next.js build result is claimed in this environment. Chrome scene-transition and audio playback checks remain outstanding.
