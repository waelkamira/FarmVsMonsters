# Phase 1 audio cache rollback regression — 2026-12-16

## Scope

Added `web/tests/asset-manager-audio-rollback.test.mjs` to cover partial audio-group failures in PhaserAssetManager.

## Regression covered

A two-file audio group is loaded where the first file succeeds and the second emits Phaser's `loaderror` event. The test verifies that:

- the successful sibling is removed from the audio cache during rollback;
- the failed file is absent;
- no active group or local resource reference is retained after rejection;
- retrying after the failure condition is removed loads both files;
- releasing the successful retry removes both manager-owned audio cache entries.

This adds coverage for audio rollback and retry without changing runtime gameplay, audio settings, or asset manifests.

## Previous validation

GitHub Actions run 49462083602 validated commit f537c41e883b6ce0de1145a0407dce6c2a5d5bfc successfully (tests, lint, and production build). The following documentation-only commit e3a0090e168988694004b92036737012c2543a8b did not trigger the web workflow because its path filter excludes Documentation/PHASE1_ASSET_LIFECYCLE_2026-12-15.md.

## Current validation

The new regression test is committed on `development/phase-one-consistency-2026-11`. Its GitHub Actions run must complete before this test is considered passing. No local Node, ESLint, or Next.js build result is claimed for this change in the current environment. Browser playback and real Phaser scene-transition checks remain separate integration work.
