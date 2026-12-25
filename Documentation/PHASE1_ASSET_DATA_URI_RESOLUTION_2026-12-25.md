# Phase 1 — Preserve data URI assets (2026-12-25)

## Finding

The asset URL resolver preserved root-relative URLs and hierarchical absolute URLs (such as HTTPS), but its scheme check required `://`. Valid non-hierarchical asset URIs such as `data:image/png;base64,...` were therefore incorrectly prefixed with the local asset base path.

## Change

- Preserve any absolute URI scheme using the standard `scheme:` prefix test.
- Keep root-relative and protocol-relative URLs unchanged.
- Continue resolving ordinary manifest-relative paths against the configured base path.
- Extend the URL-resolution regression test with a data URI image.

## Verification

The change was committed to `development/phase-one-consistency-2026-11`. GitHub Actions validation and browser loading verification remain pending; no local Node.js or Chrome test is claimed.
