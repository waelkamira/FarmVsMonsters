# Phase 1 — Spritesheet frame-grid audit (2026-12-27)

- Added a pure diagnostic helper that reports frame columns/rows and identifies invalid frame sizes, missing dimensions, frames larger than the image, and non-divisible image dimensions.
- Integrated the diagnostics into the generated asset audit report as `spritesheetFrameIssues`. This is informational: it does not rewrite assets, change frame configuration, or block the build.
- Added unit coverage for complete grids, partial grids, missing dimensions, and non-spritesheet entries; the manifest integration test now verifies the diagnostics field.
- Validation must be confirmed by the Web quality gate. No local Node.js, lint, production build, or Chrome rendering result is claimed in this change.
