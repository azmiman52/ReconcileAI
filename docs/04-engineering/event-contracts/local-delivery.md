# Local delivery

The API inserts one delivery envelope per completed organization/run in the same transaction as the summary, results and audit event. A Spring scheduler polls batches of 20 every five seconds. The handler locks one pending envelope, checks the schema, tenant, counts and source run, then writes a snapshot and marks delivery complete in one database transaction. The snapshot event ID doubles as the inbox receipt. Retried delivery cannot add another snapshot for that run.

Invalid envelopes enter QUARANTINED. On transaction failure the worker waits ten seconds between attempts, with up to three retries after the initial failure. An interrupted process leaves unfinished rows pending for the next poll. Inspect pending age and quarantined counts before any operational retry. Never edit a completed run to make a message pass. The integration test forces rollback, re-delivery, duplicate delivery and a malformed envelope on synthetic data.

This local implementation needs one consumer. Kafka and independent offset management remain future work per [ADR 0001](../../02-architecture/decisions/0001-core.md). Scheduled uploads and outbound notifications have no authorized source or destination.
