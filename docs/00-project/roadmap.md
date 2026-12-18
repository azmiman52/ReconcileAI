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
