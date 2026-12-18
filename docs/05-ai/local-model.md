# Clause retrieval v1

The [worker](../../services/ai-service/retriever.py) fits a binary multinomial Naive Bayes model on startup from 20 synthetic paragraphs. It scores each candidate by word frequency with Laplace smoothing and equal priors. The API sends only the three approved passages. No browser token, raw CSV, transaction ID or source amount crosses this boundary.

All demo organizations have the same fictional DEMO-1 terms. Java checks role, organization, unique mismatch, settlement date and exact integer equation first. Only an eligible case requests retrieval. Java pins the full ordered corpus by SHA-256. Changing even a distractor invalidates retrieval until review. This guards against substituted, conflicting and injected text in this fixed example. A new agreement needs an explicit version and review.

The worker returns one candidate, score and model ID. Zero or multiple scores at least 0.8 cause abstention. Java verifies the model version, index and score against the approved clause. A transport failure produces UNAVAILABLE. The case remains open. Java renders the explanation from validated values. No model text becomes an instruction. The classifier has no database connection.

## Evaluation

Run `python services/ai-service/evaluate.py`. The 16 hand-labeled English examples in [evaluate.py](../../services/ai-service/evaluate.py) are distinct from training sentences. They share vocabulary and author. Labels concern topic relevance. A fee waiver concerns fees but cannot support a deduction.

| Method | True positives | True negatives | False positives | False negatives | Elapsed for 16 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Literal processing fee phrase | 2 | 8 | 0 | 6 | 34 µs |
| clause-nb-v1 | 8 | 8 | 0 | 0 | 1,361 µs |

One local in-process measurement, excluding training, HTTP and storage. No provider fees. Runtime and electricity costs were not measured. These examples do not demonstrate accuracy on unseen merchant agreements. A high score is not a calibrated probability of a legitimate charge.

For independent financial validation see EvidenceTest. Two supported boundary dates produced two possible fees with all six expected citations. Ten unsupported variants abstained. Availability was tested separately. LocalRetrieverTest rejects changed content, a foreign model, low scores and wrong citations. See the [QA report](../07-qa/test-results/QA-20261219-002.md) for browser evidence. No generative model was evaluated.
