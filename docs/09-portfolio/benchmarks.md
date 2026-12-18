# Benchmark protocol

## Local run · 19 December 2026

Windows 11 amd64, 8 logical CPUs, JDK 24.0.1. [MatchingBench.java](../../tests/performance/MatchingBench.java) uses a deterministic sequence with no random seed. Matching.java SHA-256 `6c9f6ab8f960e047ba36e6b3c9c2bf65900bd232e5763a8167e9678c3c2f84b7`.

```powershell
javac -d .local/bench services/core-api/src/main/java/dev/reconcile/Matching.java tests/performance/MatchingBench.java
java -Xmx256m -cp .local/bench dev.reconcile.MatchingBench
```

Five warm-ups then 50 sequential pairs. Each has 10,000 orders and 10,000 settlements. Every ten references contain seven exact matches, one amount mismatch and two ambiguous references sharing one settlement ID. The timed section includes UTF-8 decoding, parsing, grouping, sorting and classification. It excludes input generation, assertions, HTTP and database work.

| Metric | Observed |
|---|---:|
| Source rows / measured seconds | 1,000,000 / 3.42152 |
| Parser and matcher rows/s | 292,268 |
| Pair latency p50 / p95 | 62.58 / 102.72 ms |
| Correct matches / false positives / missed matches | 350,000 / 0 / 0 |
| Incorrect classifications | 0 of 500,000 |

All labeled matches in this narrow workload were correct. It omits missing sides and does not establish general accuracy. The separate API race tests found one import and one run under concurrent retries. No million-row upload or persistence rate was measured.

On the packaged local stack, [browser probe](../../tests/integration/reconciliation.cjs) with PROBE=model and MEASURE=1 timed three warm-ups and 30 sequential refreshes of the five-group fixture. Click through receipt and decoding of the groups response measured **82.2 ms median and 96.5 ms p95**, with all 30 summaries correct. This includes browser automation and excludes final paint. One client, loopback, PostgreSQL V2 indexes. It cannot establish concurrent or production latency.

## Initial targets

Proposed targets only. Generate a labeled million-row synthetic workload across bounded import pairs. Declare machine, revision, seeds, skew, indexes, warm-up and duration. Report rows per second, median and p95 latency, failures and duplicate writes under replay. Track match precision and recall separately. Aspirations are 1,000 rows/s, dashboard p95 below 300 ms, precision above 99% and zero duplicate writes. Link raw reproducible evidence before making any claim.
