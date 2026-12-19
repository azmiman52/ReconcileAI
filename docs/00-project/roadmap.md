# Delivery roadmap

Each row describes planned scope. Review its [exit evidence](milestones.md) before moving on. [TASKS.md](../../TASKS.md) tracks work in progress.

| Phase | Deliverable | Product requirements |
| --- | --- | --- |
| 0 | PRD, rules, user stories, design, contracts, prototype and QA plan | All six requirements |
| 1 | Local identity, organization membership, access controls, schema migrations and CI configuration | PRD-001 |
| 2 | CSV pair validation, immutable source rows, grouping and deterministic matching | PRD-002, PRD-003 |
| 3 | Dashboard, discrepancy queue, source detail, review workflow, export and audit | PRD-003, PRD-005, PRD-006 |
| 4 | Evidence retrieval, fee explanations, citations and abstention | PRD-004 |
| 5 | Reviewer decisions on recommendations, AI evaluation and end-to-end MVP validation | PRD-004 to PRD-006 |
| 6 | Asynchronous workers, scheduled imports and notifications where justified | Post-MVP |
| 7 | Observability, load, failure recovery and reproducible benchmarks | Post-MVP |
| 8 | Reproducible infrastructure and deployment rehearsal | Post-MVP |
| 9 | Sanitized case study, demo and portfolio release | Post-MVP |
| 10 | Validate merchant demand before adding live provider integrations or billing | Future discovery |

## Sequencing decisions

Build the deterministic workflow before AI so that a model outage cannot alter matching or block a human review. Record audit events with each mutating feature, even before the audit screen exists. Start with a local evidence fixture so that testing requires no paid inference.

Real financial data, cloud deployment, public release, billing and external notifications each require a separate go-ahead. Use synthetic data and local substitutes while those decisions are open.

## v3 local scope

| Phase | Scope | Acceptance |
|---|---|---|
| 11 | Chargebacks and versioned organization priorities | Debit exactly once, preserve duplicate ambiguity, no automatic resolution |
| 12 | Case investigation and follow-up | Bound answers to current investigation and membership, cite or decline |
| 13 | Offline OCR and evidence | Verify image-derived IDR rows before staging, keep original case facts immutable |
| 14 | Run reporting | Classification counts and signed totals cover the whole run |
| 15 | Recurring snapshots | Coalesce missed intervals, check role again, allow cancellation |
| 16 | Deployment automation | Version artifacts, gate publishing, validate release references |
| 17 | Observability | Correlate telemetry, route alerts and define incident checks |
| 18 | Security | Scan dependencies, images and secrets before release |
| 19 | Reliability | Measure isolated workload, test recovery and scale controls |
| 20 | QA | Verify Java, web, offline AI, contracts and browser workflows |
| 21 | Portfolio | Prepare a reproducible walkthrough and release evidence. Public promotion is separate |
| 22 | Commercial discovery | Prepare an interview and evaluation plan. No recruitment, live payments or billing without owner approval |

See [v3 acceptance](../01-product/v3.md) and [verification](../07-qa/test-results/v3.md).
