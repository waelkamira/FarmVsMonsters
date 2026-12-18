# Phase 1 shared audio across scene teardown — 2026-12-18

## Scope

Added `web/tests/asset-manager-shared-audio-scenes.test.mjs` to cover two scene managers sharing one Phaser Game audio cache.

## Regression covered

The test starts two managers against the same Game and audio cache, requests the same audio group concurrently, and verifies:

- the shared load queue loads the audio exactly once;
- destroying the first manager does not remove audio still referenced by the second scene;
- the second manager retains its active group and resource reference;
- releasing the final reference removes the manager-owned audio cache entry.

This is a lifecycle regression test only. It does not change gameplay, audio settings, asset manifests, or the main branch.

## Validation

The previous teardown-during-load test is present on the development branch. No successful workflow run was returned for its commit when queried during this review. The new shared-scene regression has been committed and requires its own CI run. No local Node/npm, lint, or Next.js build result is claimed in this environment; browser scene-transition and audio playback checks remain outstanding.
