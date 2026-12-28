# Phase 1 — Spritesheet oversized-frame diagnostics (2026-12-28)

## Finding
The frame-grid audit previously emitted both `frame-exceeds-image` and `partial-frame-grid` when a configured frame was larger than the source image. The second warning was derivative noise: no complete frame can fit at all, so remainder analysis is not useful.

## Change
- Keep `frame-exceeds-image` as the sole geometry issue when either image dimension is smaller than its configured frame dimension.
- Run divisibility/remainder checks only when at least one full frame fits in both dimensions.
- Preserve the existing diagnostic-only behavior; this does not reject or rewrite assets.

## Regression coverage
Added an oversized 200×200 image with a 360×360 frame and assert that the audit reports zero columns/rows and only `frame-exceeds-image`.

## Validation
The new regression test and full web quality gate must pass in GitHub Actions before this change is considered CI-verified. No browser rendering result is implied by this audit-only change.
