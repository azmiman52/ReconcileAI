# ReconcileAI v2 demo

Use the [local instructions](../06-devops/local-setup.md) for the Java API, Keycloak, PostgreSQL and web app. Before starting Java, run the [offline inference setup](../05-ai/offline-rag.md) in a separate terminal. Set `$env:RECONCILE_AI_ENABLED="true"` in the Java shell. No API token or paid model is required. Without this switch, investigations use the rules engine or the optional v1 classifier.

1. Create separate administrator, analyst and reviewer accounts as described in the [original demo](demo.md). The administrator can activate a synthetic fee agreement for December 2026 with a rate of 150 basis points. A new revision replaces the previous one for all subsequent investigations. It is not a schedule of future rates. Historical citations stay on the case.
2. As analyst, choose [orders](../../packages/test-data/v2/orders.csv) and [settlements](../../packages/test-data/v2/settlements.csv). Submit a queued import with zero delay. Refresh jobs, then refresh runs. The scheduler processes the pair in the background after checking the submitting user's role again.
3. Look for seven distinct order references, two automatic matches and five open cases. FX1 converts USD 10.25 at 16,000 IDR per dollar. SPLIT combines two explicit parts. PARTIAL is still short, and RETURN has a negative refund line. INV1234 and INV1235 are suggestions for manual review. Neither is automatically paired.
4. Investigate FEE1. Calculate 2,000,000 − 1,970,000 = 30,000 IDR. The tool retrieves an agreement passage and the local model generates a constrained explanation. Check the exact source records and agreement version. A reviewer can cite the current clause or record a manual decision with source records only.
5. Inspect the event history and notification feed. A local mail sink is available in the [automation profile](../06-devops/v2-platform.md). No outbound recipients are configured.

## Limits

Only synthetic inputs are supported. No external provider, payment or subscription is involved. For Excel use one worksheet, literal text identifiers and no formulas. A text PDF must contain the same comma-separated rows as the CSV. Scanned images and arbitrary statement layouts are outside this importer. The supplied FX rate must convert exactly to whole IDR. Multiple ordinary sale rows still require review.

Run summaries and CSV exports always refer to the full run. Filters narrow the result rows across pages. The AI service is constrained to a single percentage and trusted agreement structure. Other rates use deterministic validation. This application has no automatic financial approval path.
