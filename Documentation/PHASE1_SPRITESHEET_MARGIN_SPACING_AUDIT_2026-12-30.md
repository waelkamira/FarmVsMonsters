# Phase 1 — Phaser spritesheet margin and spacing audit

Date: 2026-12-30

## Change

The read-only spritesheet audit now includes Phaser's optional `margin` and `spacing` frame-layout values when calculating the usable grid.

- Missing margin/spacing values default to zero, matching the existing manifests.
- Negative or non-integer layout values are reported as `invalid-frame-layout` and do not produce a misleading frame count.
- The grid count uses the usable image area after outer margins and the frame pitch (frame size plus spacing).
- The generated audit report includes the normalized margin and spacing beside each spritesheet's grid and frame count.

The audit remains diagnostic: it does not rewrite artwork, change Phaser runtime frame configuration, or block asset loading.

## Regression coverage

Added unit cases for a 3×3 sheet with 10px outer margins and 8px spacing, plus invalid negative margin handling. Manifest integration assertions verify that reported layout values match the source frame configuration.

## Validation status

The GitHub Actions workflow triggered by the source/test commits must complete before this change is considered CI-verified. No local full-project test, lint, production build, or Chrome animation playback is claimed.
