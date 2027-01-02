# Phase 1 — Guard derived spritesheet grid arithmetic (2027-01-02)

## Finding
Validating each supplied dimension as a safe integer is not sufficient: later operations such as `margin * 2`, `frameWidth + spacing`, and `usableWidth + spacing` can exceed JavaScript's safe-integer range. Such rounded intermediate values can produce a misleading frame grid.

## Change
The read-only spritesheet audit now validates every derived dimension and pitch before division or remainder operations. Unsafe derived arithmetic reports `unsafe-frame-arithmetic` and leaves rows, columns, and frameCount at zero.

## Regression coverage
- Safe image dimensions with a derived width-plus-spacing overflow.
- A computed complete-frame count that would exceed the safe-integer range.
- Individually safe margin whose doubled value exceeds the safe-integer range.

## Scope and validation
No source artwork, runtime Phaser frame configuration, animation timing, or gameplay behavior changed. The tests were added to the existing Node test file. A fresh GitHub Actions run is required; no full-project test, lint, production build, or Chrome gameplay result is claimed by this change.
