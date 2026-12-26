<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->


# Cumulative change policy for FarmVsMonsters web

This repository is developed cumulatively. A requested change is not complete if it breaks behavior that already worked.

## Required workflow before editing

1. Start from the latest `main`; record the exact base commit.
2. Read the current implementation, related tests, recent commits/PRs, and existing behavior before changing code.
3. Write down the requested behavior and adjacent behaviors that must remain unchanged.
4. Identify the smallest safe file and behavior scope. Do not refactor neighboring systems as part of a focused fix.
5. Check whether each important existing behavior has a regression test. Add a protection test before changing implementation when coverage is missing.

## Required workflow after editing

1. Run focused regression tests for the changed behavior.
2. Run the complete `npm test` suite from `web/`, then `npm run lint` and `npm run build` when application code changes.
3. Compare failures with the recorded base commit. Existing baseline failures must be identified explicitly; any new or unexplained failure blocks merge.
4. For UI/gameplay changes, use relevant browser/Phaser integration and visual checks. Source-level assertions are not proof of visual correctness.
5. Review the final diff for unrelated changes and verify that prior behavior remains protected.
6. Report exactly which commands and visual checks ran. Never claim a test or visual check passed if it was not run.

## Merge safety

- Do not merge while required checks are pending, failing, skipped without explanation, or newly regressed.
- Do not hide failures by weakening, deleting, or broadly loosening existing tests.
- A newly passing test is not sufficient; the existing regression suite must also pass or be compared against a documented baseline.
- Keep changes small, isolated, and reversible. If a change requires a shared contract, update its consumers and regression tests in the same change.
- Preserve the single source of truth for stage/HUD data. Do not add a parallel state store to work around a broken integration.

## Battle HUD plant-card group contract

The plant-card container is a real group, not a decorative rectangle:

- The container owns its cards through `parentId`, `groupId`, and `childIds`; those relationships remain consistent after add, remove, load, save, and export.
- Moving the container moves all unlocked child cards and its assigned decorative frame.
- Resizing the container scales child cards and their relative positions; individually resized cards retain their own saved dimensions until the group itself is resized.
- Child card hit targets remain above the container frame and independently selectable/resizable.
- The container remains selectable and draggable in unused space around cards. It must not intercept pointer input on child cards.
- Frame/decorative artwork stays behind functional plant cards.
- Legacy layouts and temporarily unavailable stage-roster reads must not silently erase saved cards. An explicit empty selection remains distinct from an old/unset empty list.
- The editor and live Phaser battle use the same saved membership and layout semantics.

Any change to this contract must update regression tests covering the editor and live battle integration.
