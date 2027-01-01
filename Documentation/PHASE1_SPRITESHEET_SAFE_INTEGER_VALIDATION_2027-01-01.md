# Phase 1 — Validate safe integer spritesheet geometry

Date: 2027-01-01

## Change

The read-only spritesheet audit now requires image dimensions, frame dimensions, margin, and spacing to be safe integers before performing grid arithmetic. JavaScript integers outside the safe range can lose precision; treating them as valid pixel geometry could produce unreliable row, column, and frame counts.

## Regression coverage

- Reject an unsafe image dimension as `missing-image-dimensions`.
- Reject unsafe spacing as `invalid-frame-layout`.
- Preserve zero calculated rows, columns, and frame count for invalid geometry.

## Scope

This hardening affects diagnostics only. It does not modify artwork, runtime Phaser configuration, animation timing, or gameplay.

## Validation

The new Node.js regression cases are committed. The connected GitHub Actions run must complete before full-project test, lint, and production-build success can be claimed. No Chrome gameplay result is claimed.
