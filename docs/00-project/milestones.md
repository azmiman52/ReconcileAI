# Milestone exit checks

Each milestone has a decision owner. The owner records proof or a concrete open condition in [TASKS.md](../../TASKS.md). These checks describe intended results, not sign-off.

| Phase | Owner | Evidence required |
| --- | --- | --- |
| 0 · Definition | Project lead | Product and coordinator reviews agree on the fixture, role matrix and decision states. API, data model, prototype and [test cases](../07-qa/test-cases/mvp.md) agree on the same outcomes. |
| 1 · Foundation | Engineering | A clean local setup migrates PostgreSQL. A user signs in through the browser, creates an organization and assigns other users. A nonmember cannot retrieve it. Record local tests, CI configuration and actual CI execution separately. |
| 2 · Matching | Backend | Import the canonical pair twice. Observe one immutable import and run, nine source rows, five groups, four cases. Show rejection of partial and invalid files. |
| 3 · Operations | Full stack | An analyst can trace every discrepancy to source rows. A reviewer can record a manual decision. Export and audit show the same result. |
| 4 · Investigation | AI engineering | The fee explanation cites the exact records and applicable clause. Missing evidence causes abstention. A provider failure leaves manual review available. |
| 5 · MVP | QA | Execute all six case groups in the target environment. Supply the report, unresolved defects and labeled evaluation results. Distinguish real inference from simulations. |
| 6 · Automation | Data engineering | Demonstrate interrupted delivery and replay without lost events or duplicated business effects. |
| 7 · Reliability | QA | Publish reproducible local benchmark results internally, including workload, errors and limits. |
| 8 · Infrastructure | DevOps | Demonstrate local deployment and rollback. Record any separately authorized cloud test and teardown independently. |
| 9 · Portfolio | Project lead | Review synthetic demo, architecture notes, reproducibility and claim evidence. Public release requires separate authorization. |
| 10 · Discovery | Product owner | Validate a concrete user need, operating costs and risk before expanding scope. |

Only phase 5 establishes MVP readiness. Passing tests on a prototype, CI configuration or local substitutes does not prove deployment.
