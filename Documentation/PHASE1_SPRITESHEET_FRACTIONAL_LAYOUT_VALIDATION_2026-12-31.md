# Phase 1 — Reject fractional spritesheet layout values

Date: 2026-12-31

## Change
Added a regression case proving that fractional Phaser spritesheet margin/spacing values are rejected by the read-only frame-grid audit. The audit requires integer pixel layout values so its calculated columns, rows, and frame count cannot silently describe a fractional-pixel grid.

## Scope
- Test-only change; production asset loading and animation configuration are unchanged.
- No source artwork or manifest entries were modified.
- The new case expects zero calculated frames and the single diagnostic `invalid-frame-layout`.

## Validation
The regression test was committed to the development branch. A fresh Web quality gate is required; no local Node.js, ESLint, production build, or Chrome runtime result is claimed for this change.
