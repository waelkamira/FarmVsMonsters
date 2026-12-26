<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Web-scope instructions

Read the repository-root [PROJECT_RULES.md](../PROJECT_RULES.md) first. It is the canonical policy for cumulative changes, baseline protection, Git safety, data preservation, testing, performance, localization, error handling, and Studio/gameplay contracts.

Additional requirements for this web application:

- Start from the latest `main` and record its exact SHA; inspect relevant implementation, tests, and current Next.js documentation before editing.
- Keep web changes scoped. Do not change Phaser/gameplay behavior as a side effect of a Studio UI change.
- Run focused tests, the complete `npm test` suite from `web/`, `npm run lint`, and `npm run build` for application code changes.
- Compare failures against the recorded baseline. New or unexplained failures block merge.
- Use browser/Phaser integration and visual checks for UI/gameplay changes where applicable. Source assertions alone do not prove visual behavior.
- Preserve the Next.js-generated instruction blocks above; do not remove or rewrite them.
