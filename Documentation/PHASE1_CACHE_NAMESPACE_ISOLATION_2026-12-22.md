# Phase 1 — Phaser cache namespace isolation

## 2026-12-22 — Audio release must not fall through to the texture cache

A regression test exposed a cache-namespace bug in `PhaserAssetManager.releaseGroup()`.
When an owned audio entry had already disappeared from the audio cache, the old
conditional could fall through to `textures.remove(key)`. Phaser audio and
texture caches are independent namespaces, so a same-named texture could be
removed even though the group owned only an audio entry.

The release path now branches on resource type first. Audio resources are
checked and removed only through the audio cache; image, SVG, and spritesheet
resources are handled only through the texture cache.

Regression coverage was added to
`web/tests/asset-manager.test.mjs`: it keeps a texture with the same key,
loads an audio resource, removes that audio entry externally, releases the
group, and asserts the texture remains present.

## Verification

The GitHub Actions workflow triggered by the test commit may run against the
intermediate commit before the production fix. The final fix commit triggers a
separate workflow; its test, lint, and production-build results must be checked
before this change is considered verified. No local Node.js execution was
available during this change.
