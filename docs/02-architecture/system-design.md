# System design · target MVP

The first release serves a merchant team working on one pair at a time. A pair contains at most 20,000 rows. A hash index by order reference and a second index by settlement ID bound matching work to linear expected time and space. Sort keys for stable exports. Aggregate into 64-bit checked integers per file (under 10^16). Serialize monetary values as decimal strings in JSON to avoid loss of precision in browsers.

```mermaid
flowchart LR
 UI[Next.js] -->|Authorization code + PKCE| ID[Keycloak]
 UI -->|Bearer token| API[Spring Boot]
 API -->|issuer and signing keys| ID
 API --> DB[(PostgreSQL)]
 API -->|scoped evidence only| AI[Python investigation worker]
 AI -->|read permitted chunks| V[(pgvector)]
 API -. later outbox .-> K[Kafka]
 K -.-> W[Import and reporting workers]
```

## Deployment boundaries

Phase 1 provisions identity and tenancy. Core modules later handle imports, matching, review, reports and audit in a single transaction boundary. Flyway owns core tables. Python never gets write access to core tables. Store normalized rows and digests in Postgres. Defer object storage until attachments require it. AI starts with a local evidence adapter. No outbound provider is enabled. See [decisions](decisions/0001-core.md), [ERD](database-erd.md), [flow](data-flow.md) and [security](security-design.md).

## Operating limits

Reject oversized submissions before parsing, limit concurrent import workers per tenant and bound DB pools. Track queue age, validation failures, run duration, case conflicts, unsupported recommendations and p95 API latency. Alert on a stuck run, repeated auth failures or an outbox backlog. Log correlation IDs, never rows. First measure with the nine-row fixture and boundary tests. The million-row benchmark needs a separate multi-run harness. Revisit asynchronous execution when a bounded pair exceeds the request budget. Add read caches only after profiling, keyed by organization and immutable run. Avoid caching membership.
