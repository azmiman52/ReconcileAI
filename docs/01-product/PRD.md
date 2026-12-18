# ReconcileAI · Product requirements

**Phase 0 · Local MVP · Product baseline v0.1**

An Indonesian merchant’s finance analyst needs to explain why settlement records differ from orders. The starting workflow is a manual comparison of two spreadsheets and a lookup of fee terms. ReconcileAI should identify exact pairs, show what remains unresolved and give a reviewer the evidence for each decision.

## First successful session

1. A signed-in user creates an organization, becomes its administrator and assigns an analyst and a reviewer using their verified user IDs.
2. The analyst imports two synthetic CSV files for the same reporting period, checks validation and starts a reconciliation run.
3. The dashboard shows how many distinct order references matched, how many need attention and which source rows contributed to each result. The signed difference equals expected minus received in whole rupiah.
4. The analyst opens a Rp30,000 shortfall on a Rp2,000,000 order. The application computes the difference and locates the applicable synthetic 1.5% fee agreement. An explanation cites both records and the agreement.
5. A reviewer compares the sources and records a reason for approval or rejection. The analyst exports the updated results and can reconstruct what happened.

## Release requirements

| ID | Capability | Required outcome |
| --- | --- | --- |
| PRD-001 | Identity and organizations | Authenticate users, authorize every operation against active membership and isolate organizations. A creator receives ADMIN only. |
| PRD-002 | Paired import | Validate orders and settlements before committing a pair. Report actionable row errors and make retries safe. |
| PRD-003 | Reconciliation | Auto-match only a unique order and settlement sharing the same reference and amount. Preserve every row and open one case per discrepant group. |
| PRD-004 | Assisted investigation | Present an evidence-backed explanation or explicitly report insufficient evidence. A failed investigation must leave manual review available. |
| PRD-005 | Human decision | Allow only a reviewer to resolve a discrepancy. Preserve the original classification and record decision history. |
| PRD-006 | Reporting and audit | Export every group, including unresolved cases, and show an organization-scoped, append-only history. |

## What counts as success

- On the [reference fixture](business-rules.md#reference-fixture), nine rows yield five groups, one exact match and four open cases. The match rate stays at 20% after a reviewer resolves the fee case.
- Every source row appears exactly once in the run’s group membership. Repeating a request cannot create an extra import, case, run or decision.
- No cross-organization reads or writes succeed in access tests. Every accepted reviewer decision has a named actor, reason and timestamp.
- No AI response changes money, classification or case state. Every displayed factual explanation links to verifiable sources. A missing, conflicting or inaccessible agreement cannot justify a fee.
- Pass [acceptance criteria](acceptance-criteria.md) before calling the MVP complete. Measure throughput and AI accuracy separately on labeled data. A small demo fixture cannot establish production performance.

## Boundaries

Use local synthetic data, one organization per run, one currency (IDR) and one pair of files. This is a reconciliation workspace. It cannot move funds, post journal entries, amend source files or make autonomous approvals. The 1.5% fee agreement is fictional.

Defer live bank or gateway connections, real customer records, foreign exchange, refunds, split payments, automatic fee or fuzzy matching, OCR, general-purpose chat, subscriptions and public deployment. A deterministic demo may illustrate the review flow but cannot be reported as model evaluation or a working AI implementation.

## Product references

[Business rules](business-rules.md) · [User stories](user-stories.md) · [Acceptance criteria](acceptance-criteria.md)
