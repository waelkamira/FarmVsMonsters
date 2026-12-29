# Phase 1 — Spritesheet frame-count reporting (2026-12-29)

## Finding
The frame-grid audit exposed columns and rows, but did not state the resulting number of complete, addressable frames. Reviewers had to multiply the values manually, and the generated asset audit did not carry that count alongside each configured spritesheet.

## Change
- Added `frameCount` to the read-only spritesheet inspection result as `columns * rows`.
- Kept partial-grid counts limited to complete frames; oversized or dimensionless images report zero.
- Included columns, rows, and frameCount in every generated `audit.spritesheets` entry.
- Preserved the manifest schema and Phaser loader configuration; this is audit metadata only.

## Regression coverage
- Complete 3×2 sheet reports six frames.
- Partial 2×2 usable grid reports four complete frames while retaining its partial-grid warning.
- Missing dimensions and oversized frames report zero.
- Generated audit entries must satisfy `frameCount === columns * rows`.

## Validation
The branch's Web quality workflow must pass tests, ESLint, and production build before this change is considered CI-verified. No local Node.js execution or Chrome animation playback is claimed.
