# Local settlement review UI

Scope covers the Next.js workspace and the separately checked out demo edition. Both import the same overview, case panel and styles. No API, storage, authorization or matching changes. Keep the two UI revisions together when preparing a release.

## Environment

Windows, Edge, Playwright, Next.js production build, Vite static demo, Keycloak, isolated PostgreSQL and Java API. SmolLM2 and MiniLM ran locally. The browser-only demo replays prepared findings. Only synthetic fixtures and generated local users were used.

## Checks

- In `apps/web`, run `npm test` and `npm run build`. All 12 tests and the production build passed. Tests cover retries, access boundaries, inactive clauses, classifier relevance and unscored or unavailable evidence.
- In the demo edition, run `../../node_modules/.bin/vite.cmd build --outDir ../../../../.local/ui-preview`, serve that output at http://127.0.0.1:18777/ and run `node smoke.cjs http://127.0.0.1:18777/`. Both sample runs passed at 1280 and 390 pixels.
- From the repository root with Playwright available, set BROWSER_CHANNEL to msedge, PROBE to rag and LOAD to 1. Run `node tests/integration/workspace.cjs`, `node tests/integration/reconciliation.cjs` and `node tests/integration/v2.cjs`. Registration, isolation, role changes, revocation, import, investigation, rejection, approval, export, notifications and audit passed.
- Run `node tests/integration/ui-review.cjs` with both previews active. The local walkthrough passed at 320, 375, 390, 768, 812 landscape, 1024 and 1440 pixels with 100% and 125% text. Checked overflow, reduced motion preference, both themes, keyboard focus, Escape and outside dismissal. The scheduled seven-group run retained two auto-matches and went from five open to four after FEE1 approval. Audit, notifications and CSV reflected approval.
- The last v2 local read check measured 35.4 ms median and 61.9 ms p95 over ten waves of five concurrent filtered API requests after warmup. These are synthetic local observations only.

## Test corrections and limits

The first refresh assertion read the previous row during refetch. Wait for the resolved row before asserting totals. Edge can move focus to its own toolbar after the last dialog control. Verify focus stays in the modal whenever the document has focus and returns to the trigger on dismissal.

No hosted CI or deployment. Accessibility checks are targeted. Screen-reader and physical-device testing remain unverified.
