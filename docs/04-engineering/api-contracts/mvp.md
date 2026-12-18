# HTTP boundaries

[OpenAPI 3.1](openapi.json) covers Phase 1. Use a bearer token against /api/v1. POST /me with no body registers the signed-in subject. Create with {"name":"Demo Store"} and a random UUID Idempotency-Key. Reuse that key on a network retry. A repeated normalized name with the same key returns the same organization. A changed payload conflicts. A known subject can receive one role via PUT members, for example {"subject":"user-id","role":"ANALYST"}. DELETE removes that grant. Only the creator holds ADMIN.

Local Keycloak subjects must be URL-safe IDs (ASCII letters, digits, underscore and hyphen). Reject unknown JSON fields. Only issue grants to a subject that has called POST /me.

## Local endpoints under /organizations/{id}

| Method and path | Caller | Input and response |
| --- | --- | --- |
| POST /imports | ANALYST | multipart orders and settlements. Return import ID, row counts and validation report. Invalid files return 422 with file, record, field and reason. |
| POST /runs | ANALYST | importId. Return run ID, status and rule version. |
| GET /runs | Member | Array of completed runs, newest first. |
| GET /runs/{runId}/groups | Member | cursor and limit 1–100. Return totals, stable order by order_id and next cursor. |
| GET /cases/{caseId} | Member | Current version, source rows, decisions, investigation history and scoped evidence excerpts. Groups include a caseId, null for MATCHED. |
| POST /cases/{caseId}/investigations | ANALYST | case version. Return investigation ID, summary and source references or abstention. |
| POST /cases/{caseId}/decisions | REVIEWER | version, action APPROVE or REJECT, reason, evidence refs. Return new version and state. |
| GET /runs/{runId}/export | Member | CSV snapshot with audit event. |
| GET /audit | Member | Cursor by timestamp and event ID. |

Supply a UUID Idempotency-Key on each POST above. A changed payload or stale version returns 409. Authentication failures return 401, role denial 403 and inaccessible resources 404. Validation errors in a bounded file pair return 422. The HTTP server may return 413 for requests exceeding transport limits.

Groups return items, matched, total, open, expectedIdr, receivedIdr, differenceIdr and nextCursor. Pass nextCursor verbatim as cursor, stopping at null. Audit uses the last event UUID to resume descending timestamp and UUID order. Decisions accept version, action, reason (1–1000 characters) and evidenceRefs. An empty selection includes all available references. The engine field on investigation history distinguishes local-rules-v1 from clause-nb-v1. Confidence is a retrieval score only.

Example group O2 before review

```json
{"orderId":"O2","caseId":"19a048c8-4ce8-47fe-abb3-dacae97c24c1","expectedIdr":"2000000","receivedIdr":"1970000","differenceIdr":"30000","classification":"AMOUNT_MISMATCH","state":"OPEN","version":1}
```
