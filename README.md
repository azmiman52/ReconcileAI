# ReconcileAI

## Version 3.0.0 · Released

[Try the v3 demo](https://azmiman52.github.io/ReconcileAI/) · [Run locally](docs/09-portfolio/v3-demo.md) · [Scope](docs/01-product/v3.md) · [Release checks](TASKS.md) · [Platform](docs/06-devops/v3-platform.md)

A payment can be short because of fees, incomplete installments or reversals. ReconcileAI compares source rows using exact IDR integers, flags discrepancies and leaves the final decision with a reviewer. The local investigation assistant can explain the evidence, suggest a bounded next check and decline unsupported questions.

### Try a chargeback investigation

Open **CB1** in the public demo, select **Investigate** and ask “How much is the difference?” The order was for Rp100,000. A Rp20,000 chargeback left Rp80,000 settled. In **Run insights**, lower the priority threshold to Rp30,000 to see five cases flagged instead of one.

The demo runs entirely in your browser with synthetic records, precomputed fee explanations and rule-based follow-up answers. Reload to reset your changes. It accepts no uploads.

### Run the full application

Follow the [local setup](docs/06-devops/local-setup.md) for authentication, imports, versioned review priorities and persistent report snapshots. For live model inference, [configure the local models](docs/05-ai/offline-rag.md). Analysts can also confirm scanned records using Windows OCR or the [Tesseract draft tool](tools/ocr/README.md).

The [v3.0.0 source](https://github.com/azmiman52/ReconcileAI/tree/v3.0.0) has three public container images. The worker uses the API image. The AI image is optional and requires separate model weights.

```sh
docker pull ghcr.io/azmiman52/reconcileai/api:v3.0.0
docker pull ghcr.io/azmiman52/reconcileai/web:v3.0.0
docker pull ghcr.io/azmiman52/reconcileai/ai:v3.0.0
```

Local rehearsals cover [Kubernetes scaling and frontend rollback](docs/06-devops/cluster-proof.md), [Kafka and Redis outages](tests/resilience/README.md) and [case question evaluation](docs/05-ai/v3.md).

The v3 API uses Spring Boot 4.0.11 on Java 21 with Jackson 2 compatibility for the existing HTTP and event payloads. The containerized AI service uses Python 3.13. See [the local release checks](docs/07-qa/test-results/v3.md) for image scans and test boundaries.

## Version 2 · Earlier release

[Try the v2 workflow](docs/09-portfolio/v2-demo.md) · [Extended formats](docs/01-product/v2.md) · [Local LLM](docs/05-ai/offline-rag.md) · [Infrastructure profiles](docs/06-devops/v2-platform.md) · [Verification](docs/07-qa/test-results/v2.md)

Scheduled imports accept CSV, single-sheet XLSX and text PDFs containing CSV records. The engine preserves supplied exchange rates, handles explicit installments and refunds, and suggests similar order references for manual review. Administrators can version the fee agreement. Only a reviewer can accept a case.

The optional CPU inference service uses MiniLM and SmolLM2. Generation follows a restricted grammar and the Java API checks every citation. Kafka delivery, Redis, pgvector, local SMTP and observability have separate switches. The core application runs without those services.

## Original demo

A local portfolio project for reconciling orders and payment settlements. The example merchant receives Rp1,970,000 against a Rp2,000,000 order. The difference is consistent with a fictional processing fee. A reviewer must verify the explanation before closing the case.

**Start here** · [Product requirements](docs/01-product/PRD.md) · [Try the offline prototype](docs/03-design/prototypes/index.html) · [Local setup](docs/06-devops/local-setup.md) · [Progress](TASKS.md)

[Case study](docs/09-portfolio/case-study.md) · [Local QA results](docs/07-qa/test-results/QA-20261219-002.md) · [Classifier evaluation](docs/05-ai/local-model.md) · [Benchmarks](docs/09-portfolio/benchmarks.md)

Open the HTML file from disk for a simulated review. For the working application use [local setup](docs/06-devops/local-setup.md) and the [demo script](docs/09-portfolio/demo.md). The application imports paired CSVs, matches exact amounts, retrieves the fictional agreement, records reviewer decisions and exports the result. An optional Python classifier retrieves a clause. Java verifies the arithmetic and a human decides.

## Project map

| Area | Entry point |
|---|---|
| Planning | [Overview](docs/00-project/project-overview.md), [roadmap](docs/00-project/roadmap.md), [milestones](docs/00-project/milestones.md) |
| Product | [Rules](docs/01-product/business-rules.md), [stories](docs/01-product/user-stories.md), [acceptance](docs/01-product/acceptance-criteria.md) |
| Architecture | [System](docs/02-architecture/system-design.md), [ERD](docs/02-architecture/database-erd.md), [data flow](docs/02-architecture/data-flow.md), [security](docs/02-architecture/security-design.md) |
| Experience | [Walkthrough](docs/03-design/user-flows.md), [design system](docs/03-design/design-system.md) |
| Engineering | [API](docs/04-engineering/api-contracts/mvp.md), [events](docs/04-engineering/event-contracts/README.md), [database](docs/04-engineering/database/README.md), [standards](docs/04-engineering/coding-standards.md) |
| AI | [Design](docs/05-ai/agent-design.md), [evaluation](docs/05-ai/evaluation-strategy.md), [prompts](docs/05-ai/prompt-management.md), [guardrails](docs/05-ai/guardrails.md) |
| Operations | [Infrastructure](docs/06-devops/infrastructure.md), [monitoring](docs/06-devops/monitoring.md), [deployment](docs/06-devops/deployment-guide.md) |
| QA | [Strategy](docs/07-qa/test-strategy.md), [acceptance tests](docs/07-qa/test-cases/mvp.md), [results](docs/07-qa/test-results/) |
| Releases | [Changes](CHANGELOG.md), [release notes](docs/08-releases/release-notes/), [rollback plans](docs/08-releases/rollback-plans/) |
| Portfolio | [Evidence register](docs/09-portfolio/engineering-achievements.md), [benchmarks](docs/09-portfolio/benchmarks.md) |

Use synthetic examples only. Keep payment instructions and real bank data out of this project. GitHub Pages hosts the demo. The full backend runs locally.
