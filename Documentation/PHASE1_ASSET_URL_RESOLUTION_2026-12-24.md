# Phase 1 — Asset manifest URL resolution (2026-12-24)

## Finding

The Phaser asset manager previously prefixed every non-root-relative manifest URL with its configured base path. That corrupted absolute CDN URLs (for example, `https://cdn.example.com/leaf.png`) and protocol-relative URLs (`//cdn.example.com/leaf.png`).

## Change

- Preserve root-relative URLs.
- Preserve absolute URLs with a scheme and protocol-relative URLs.
- Resolve only manifest-relative paths against the configured base path.
- Add a focused regression test covering HTTPS, protocol-relative, and local relative paths.

## Commits

- Production fix: `bcb55c5a98c9621479c66c78a974e2952b8c7a7e`
- Regression test: `d35d136358842029a5094871db6956e49cdeaa71`

## Verification

The GitHub Actions workflow triggered by the branch commits is the required validation path. No local Node.js run or Chrome asset-loading verification is claimed for this change until the workflow and browser check complete.
