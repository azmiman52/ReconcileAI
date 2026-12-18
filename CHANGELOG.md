# Changelog

## Unreleased

### v2.0 local preview

- Added six-currency input with explicit FX rates, text PDF and Excel adapters, partial settlement and refund handling, and suggestions for review.
- Added durable scheduled imports, activity notifications, optional local SMTP, organization-specific agreement revisions and all-page search.
- Integrated MiniLM retrieval, optional pgvector ranking and grammar-constrained SmolLM2 generation. Added Kafka delivery, Redis caching and rate limits.
- Added container, observability, Helm and Terraform profiles with gated rehearsal workflows. See the [verification record](docs/07-qa/test-results/v2.md) before using them.

## Initial version

- Added atomic paired imports, deterministic matching, case review, versioned decisions, export and audit.
- Added optional local clause retrieval with a pinned synthetic agreement and independent checks in Java.
- Added durable reporting delivery, replay tests, boundary tests, a benchmark and a local rollback exercise.

- Defined reconciliation rules, threat boundaries, event contracts and acceptance tests. Added a local case review simulation.
- Added the identity and tenant foundation, organization membership API and local development configuration.
