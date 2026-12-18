# Engineering evidence register

## Verified locally · synthetic inputs

- Built a Spring Boot, PostgreSQL and Next.js reconciliation workflow with scoped access, atomic imports, versioned reviewer decisions and replay-safe reporting. [QA evidence](../07-qa/test-results/QA-20261219-002.md)
- Evaluated an offline Python text classifier on 16 hand-labeled passages and independently verified the evidence, dates and fee arithmetic in Java. [Evaluation and limitations](../05-ai/local-model.md)
- Processed one million generated rows in 50 in-memory batches, measuring parsing and matching separately from database work. [Reproduction and timing](benchmarks.md)

No production outcomes have been measured. Add a claim here only after its underlying experiment can be repeated. Keep every figure tied to the tested revision, configuration and environment.

| Candidate measure | Calculation | Required support |
| --- | --- | --- |
| Exact-match precision | Correct automatic pairs divided by all automatic pairs | Independently labeled cases, including duplicated and ambiguous references, plus count of missed valid pairs |
| Throughput | Source rows grouped and committed divided by elapsed run seconds | Input mix, row count, hardware, database state and timing boundaries |
| Dashboard latency | 95th percentile of request durations | Endpoint, load model, warm-up, errors and measured sample size |
| Replay safety | Excess imports, runs, cases or decisions after retries | Counts before and after duplicate and concurrent submissions |
| AI citation support | Valid citations divided by all citations | [Evaluation labels](../05-ai/evaluation-strategy.md), evidence pointers, model and prompt versions, unsupported claims, cost and abstentions |

Report a zero denominator as unavailable. Keep deterministic fixture checks separate from model evaluation. Report failed runs and limitations alongside successful ones.

## Entry format

- **Claim and scope** — Specific result and personal contribution.
- **Evidence** — Link to a [QA report](../07-qa/test-strategy.md), revision, dataset version and reproduction command.
- **Comparison** — Baseline and revised result under the same conditions, including sample sizes.
- **Limits** — Local, CI, staging or production. State which services were mocked.
- **Publication** — Use only sanitized examples and approved figures. Do not identify customers or imply production use for a local test.
