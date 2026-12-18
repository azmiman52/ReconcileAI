# ReconcileAI · Investigating a settlement shortfall

An order for Rp2,000,000 settled at Rp1,970,000. A spreadsheet can show the Rp30,000 difference. A reviewer also needs to know which agreement applied, which rows support it and who accepted the explanation.

The application imports two CSVs in one transaction. It preserves repeated records and identifies reused settlement IDs before considering amount equality. On the [nine-row fixture](../01-product/business-rules.md#reference-fixture), one of five order references matches. Four need attention. A duplicate settlement makes O4 ambiguous even though one of the rows equals the order.

For O2 the optional Python classifier retrieves a synthetic fee clause. Java checks the settlement date and verifies 30,000 × 10,000 = 2,000,000 × 150 using integer arithmetic. The analyst sees both source references. The reviewer asks for more evidence, then accepts the verified explanation. Three cases remain open. The automatic match rate stays at 20%.

The hardest engineering problem was preserving the decision history across retries. The API rechecks authorization before replaying a saved response. A case version allows one reviewer to win a race. Audit writes share the transaction, so an interrupted decision leaves the previous state intact. A local reporting worker can replay delivery without duplicating its snapshot.

See [QA](../07-qa/test-results/QA-20261219-002.md), [model evaluation](../05-ai/local-model.md), [performance measurements](benchmarks.md) and the [demo](demo.md). Everything was measured locally on synthetic inputs. No merchant impact, production throughput or time savings have been established.
