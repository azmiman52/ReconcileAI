# ReconcileAI v3 · Local walkthrough

Use an isolated PostgreSQL database with the current migrations, the offline model service, Keycloak and the web application. See [local setup](../06-devops/local-setup.md) and [offline inference](../05-ai/offline-rag.md). Enable RECONCILE_AI_ENABLED on the Java API for the real model path. Open http://localhost:18761 with separate synthetic admin and analyst profiles. Grant analyst membership from Organizations.

1. Start with the [orders](../../packages/test-data/v2/orders.csv) and [settlements](../../packages/test-data/v2/settlements.csv) fixtures. Append the following order and two settlement rows to local copies.

```csv
CB1,100000,IDR,1,2026-12-01
```

```csv
S10,CB1,100000,IDR,1,SALE,2026-12-01
S11,CB1,20000,IDR,1,CHARGEBACK,2026-12-02
```

2. Import, start and inspect CB1. Compare Rp100,000 expected with Rp80,000 received. Investigate and expand **Ask about this case**. Ask “How much is the difference?” and “Which agreement applies?” The chargeback has no supporting fee agreement.
3. Open **Run insights**. At the default threshold only the chargeback has priority. As administrator set Rp30,000. Five of six open cases now have priority. No case has been approved.
4. As analyst, schedule a report. Refresh insights after the worker runs. Open the latest snapshot, then cancel the schedule. Check the audit log. The previous report remains available.
5. Try **Review a scanned page** from the analyst import section. On a Windows machine with a local OCR language, run `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File tools/scan.ps1 -Image .local/orders.png -Output .local/orders.json` with a synthetic page. Load the JSON, correct the header and each field, then confirm. This stages a single original-format IDR CSV. No payment image leaves the machine. The draft retains the page number. The API stores CSV row references, not the image.

Run `node tests/integration/v3.cjs` from the root with Playwright available to reproduce the synthetic flow. The [public v2 demo](https://azmiman52.github.io/ReconcileAI/) is a separate, precomputed experience.

For a guided session, run `node tests/integration/v3.cjs --preview` with the same local services, BROWSER_CHANNEL and Playwright module path. It creates fresh synthetic users, exercises one run and leaves the isolated analyst window open. Close the window to end the session. No user password is printed or saved by the test.

## Screens from the synthetic run

![Chargeback follow-up with citations and a declined unrelated question](v3-case.png)

![Organization priority and report snapshot](v3-report.png)
