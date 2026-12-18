# Five-minute demo

Use [local setup](../06-devops/local-setup.md). For the classifier demo start the Python worker and enable retrieval before launching the API. Use three separate browser profiles. Never show tokens, private accounts or real transactions.

1. Sign up three fictional users. In the administrator profile create **Demo Store**. Copy each other profile's subject ID into Team members. Grant one Analyst and one Reviewer. Refresh the other profiles.
2. In the analyst profile open reconciliation. Select [orders](../../packages/test-data/orders.csv) and [settlements](../../packages/test-data/settlements.csv). Import and start the run twice. The same pair should open one run.
3. Show the 20% automatic match rate. O4 has two settlement rows. O5 has no order. The signed overall difference is −Rp15,000. Open O2 and compare both source records.
4. Investigate O2. Read the evidence and compare the [agreement](../../packages/test-data/DEMO-1.md). The shortfall is consistent with a fee. In the reviewer profile reject once with a reason, inspect version 2, then approve with the clause selected. Approval leaves three cases open and keeps the original match rate.
5. Export the CSV and show the history. O2 still has its original classification. Refresh the admin view to show the approval and both decision reasons. For an outage rehearsal stop the classifier and investigate an open fee case in a fresh organization. Manual review remains available.

The classifier ranks synthetic paragraphs. It cannot resolve a discrepancy, edit transactions or send money. Filters apply to loaded audit events and the current results page.
