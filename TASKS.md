# ReconcileAI delivery tracker

## v3.0.0 · Released

[PR #2](https://github.com/azmiman52/ReconcileAI/pull/2) merged at `646710c` after all five checks passed. [Tagged source](https://github.com/azmiman52/ReconcileAI/tree/v3.0.0)

| Environment | Verified result |
|---|---|
| Local | [Application and AI tests](docs/07-qa/test-results/v3.md), [Argo CD sync, autoscaling and web rollback](docs/06-devops/cluster-proof.md) passed. |
| GitHub Actions on main | [Application CI](https://github.com/azmiman52/ReconcileAI/actions/runs/50767773128), [integration](https://github.com/azmiman52/ReconcileAI/actions/runs/50767772980) and [platform and security checks](https://github.com/azmiman52/ReconcileAI/actions/runs/50767773197) passed. |
| Disposable Kubernetes cluster | [Hosted kind rehearsal](https://github.com/azmiman52/ReconcileAI/actions/runs/50768223275) passed installation, sign-in, API checks and Helm configuration rollback using the same images. |
| GHCR | [Published API, web and AI images](https://github.com/azmiman52/ReconcileAI/actions/runs/50767786407). All three public manifests returned HTTP 200 and matched the release digests. |
| GitHub Pages | [Public v3 demo](https://azmiman52.github.io/ReconcileAI/) at `e914468` passed Edge checks at 390 and 1280 px for case questions, priority changes, snapshots, approvals and CSV export. |

Only the browser demo is hosted. Production backend deployment and automatic failover remain outside this release.

| Phase | Delivered | Remaining work |
|---|---|---|
| 11–15 | [Rules and triage](docs/01-product/v3.md), [bounded AI](docs/05-ai/v3.md), [portable OCR](tools/ocr/README.md) and recurring analytics | Native OCR portability, more layouts and independent merchant cases |
| 16–19 | [Recovery and telemetry](docs/06-devops/v3-platform.md), [API recovery](docs/06-devops/api-rollback.md), [broker retries](tests/resilience/README.md) and registry publication | Verify Argo CD deployment with published images |
| 20 | [Local test record](docs/07-qa/test-results/v3.md) and hosted checks above | Test on physical mobile devices |
| 21 | [Synthetic walkthrough](docs/09-portfolio/v3-demo.md) and public v3 demo | Complete |
| 22 | [Pilot plan](docs/00-project/pilot-plan.md) | Owner approval before recruiting or collecting feedback |

## v2 · Released

Main revision 50ea994 and public edition ff03570. Foundation, browser and manifest jobs passed. The live demo passed both smoke widths. Prior v2 planning notes below are historical.

| Owner | Verified locally | Remaining check |
|---|---|---|
| Product and engineering | [Extended inputs, model safeguards and review](docs/01-product/v2.md) | Validate workflow with merchants before live use |
| QA | [PostgreSQL, browser and integration evidence](docs/07-qa/test-results/v2.md) | Run the v2 CI workflow on an authorized branch |
| Platform | [Infrastructure validation](docs/06-devops/v2-platform.md) | Run disposable containers and a separate gated deployment rehearsal |
| Project lead | [Demo walkthrough](docs/09-portfolio/v2-demo.md) | Owner approval for the v2 public release |

## v1 baseline · Historical record

The lead owns this file. Link evidence before promoting a phase. Separate local results from hosted CI and releases.

| Phase | Owner | State | Next check |
|---|---|---|---|
| 0 | Project lead | Reviewed by Coordinator and Business Analyst. [Checks passed](docs/07-qa/test-results/phase-0-1.md#phase-0) | Recheck when the fixture or contract changes |
| 1 | Project lead and web engineer | [Passed locally](docs/07-qa/test-results/phase-0-1.md#phase-1) including two-user browser flow | Hosted CI unverified pending remote authorization |
| 2 | Core engineering | [Paired CSV and matching passed locally](docs/07-qa/test-results/QA-20261219-002.md) | Repeat on parser changes |
| 3 | Full stack | Three-role browser flow passed | Filters cover loaded data only |
| 4 | AI engineering | [Optional local clause classifier verified](docs/05-ai/local-model.md) | Validate on independent policies before expanding |
| 5 | QA | [26 local acceptance cases passed](docs/07-qa/test-results/QA-20261219-002.md) | Hosted CI not run |
| 6 | Data engineering | [PostgreSQL worker recovery and replay tested](docs/04-engineering/event-contracts/local-delivery.md) | External notifications deferred |
| 7 | QA | [Local benchmark and failure recovery](docs/09-portfolio/benchmarks.md) | No production claims |
| 8 | DevOps | [Local packaged API rollback passed](docs/08-releases/rollback-plans/local-mvp.md) | Container runtime and remote release unverified |
| 9 | Project lead | [Case study](docs/09-portfolio/case-study.md) and [demo script](docs/09-portfolio/demo.md) ready | [GitHub Actions](https://github.com/azmiman52/ReconcileAI/actions) |
| 10 | Product owner | [Discovery brief](docs/00-project/discovery.md) ready | Approval before contacting anyone |

The public repository contains synthetic examples. Cloud deployment, paid inference and real data are outside this release.
