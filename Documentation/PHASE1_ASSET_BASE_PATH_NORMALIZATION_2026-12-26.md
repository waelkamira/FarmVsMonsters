# Phase 1 — Normalize asset base paths (2026-12-26)

## Finding
The asset URL resolver correctly preserved absolute, protocol-relative, data, and root-relative URLs, but concatenated relative manifest paths directly to the configured base path. A caller passing `/assets` (without a trailing slash) would produce `/assetsplants/...`.

## Change
- Normalize the configured asset base path once in `PhaserAssetManager` by ensuring exactly the required trailing separator.
- Keep URL scheme resolution and cache identity behavior unchanged.
- Change the URL-resolution regression fixture to use `/assets` without a trailing slash and retain its expected `/assets/plants/seed.png` result.

## Verification
- Added/updated regression coverage in `web/tests/asset-manager-url-resolution.test.mjs`.
- GitHub Actions validation is required for the updated test, lint, and production build. No local Node.js execution or Chrome runtime test is claimed in this change.
