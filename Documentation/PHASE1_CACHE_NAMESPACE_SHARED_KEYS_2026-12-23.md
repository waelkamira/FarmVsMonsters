# Phase 1 — Shared texture/audio cache keys (2026-12-23)

## Scope

Added regression coverage for Phaser's independent texture and audio cache namespaces.

## Scenario

A single Phaser scene loads an image and an audio entry with the same string key through two asset groups. The test verifies both entries coexist, releasing the artwork group removes only the texture, and releasing the audio group removes only the audio entry. It also checks that no local asset references remain after both releases.

## Change

- Added `texture and audio assets may share a key and release only their own cache namespace` to `web/tests/asset-manager.test.mjs`.
- Production behavior and game rules were not changed.

## Verification

The test was committed to the development branch. A fresh Web quality gate is required; no local Node.js execution or Chrome runtime verification is claimed in this entry.
