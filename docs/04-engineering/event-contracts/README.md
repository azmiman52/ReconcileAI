# Phase 6 event proposal

The [local worker](local-delivery.md) uses PostgreSQL delivery and inbox records. The following broker design remains a proposal.

The matching module publishes [run completion](run-completed.v1.json) via the outbox. Topic reconciliation.run.completed.v1, key orgId/runId, UTC time. matchedCount must not exceed groupCount. No raw references, amounts or identity claims. The reporting worker checks the run under orgId, deduplicates eventId, commits a snapshot together with the inbox receipt and then advances the partition offset. Retry transient failures up to three times with backoff. Quarantine invalid envelopes. Publish a new major version for breaking changes. No Kafka broker is needed in Phase 1.
