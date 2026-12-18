# HTTP boundaries

[OpenAPI 3.1](openapi.json) covers the application routes under /api/v1. Use the bearer token issued by the local realm. POST /me with no body registers the signed-in subject. POST /organizations with {"name":"Demo Store"} and a random UUID Idempotency-Key creates a workspace. A repeated normalized name with the same key returns the same organization. A changed payload conflicts. GET /organizations lists memberships. GET /organizations/{id} returns the selected organization and caller role. The creator is the only ADMIN. Administrators list and grant members via GET and PUT /organizations/{id}/members. The PUT body accepts {"subject":"user-id","role":"ANALYST"}. DELETE /organizations/{id}/members/{subject} removes that grant.

Local Keycloak subjects must be URL-safe IDs (ASCII letters, digits, underscore and hyphen). Reject unknown JSON fields. Only issue grants to a subject that has called POST /me.

## Local endpoints under /organizations/{id}

| Method and path | Caller | Input and response |
| --- | --- | --- |
| POST /imports | ANALYST | Multipart orders and settlements. Return import ID and row counts. Invalid files return 422 with file, record, field and reason. |
| POST /runs | ANALYST | importId. Return run ID, status and rule version. |
| GET /runs | Member | Array of completed runs, newest first. |
| GET /runs/{runId}/groups | Member | Numeric cursor from 0, limit 1–100, optional order ID substring q and boolean openOnly. Filtered pages retain run-wide totals. |
| GET /cases/{caseId} | Member | Current version, source rows, decisions and investigation history. Missing-side cases may have suggested IDs. MATCHED groups have no case. |
| POST /cases/{caseId}/investigations | ANALYST | case version. Return investigation ID, summary and source references or abstention. |
| POST /cases/{caseId}/decisions | REVIEWER | version, action APPROVE or REJECT, reason, evidence refs. Return new version and state. |
| GET /runs/{runId}/export | Member | CSV snapshot with audit event. |
| GET /audit | Member | Optional actor and target substrings, UUID cursor and limit 1–100. |
| GET /agreements | Member | Custom fee revisions, newest first. |
| POST /agreements | ADMIN | Label, basisPoints, starts, ends and current revision. Send revision 0 for the first grant of terms. The next revision is returned. |
| POST /jobs | ANALYST | Multipart orders and settlements. Query parameter delayMinutes defaults to zero and permits up to 10,080. A queued receipt does not establish successful parsing. |
| GET /jobs | Member | Up to 100 jobs by descending due date. Check state, runId and detail for the result. |
| GET /notifications | Member | Up to 50 recent notices with mail status. |

Supply a UUID Idempotency-Key on each POST above. A changed payload or stale version returns 409. Authentication failures return 401, role denial 403 and inaccessible resources 404. Validation errors in a bounded file pair return 422. The HTTP server may return 413 for requests exceeding transport limits.

Groups return items, matched, total, open, expectedIdr, receivedIdr, differenceIdr and nextCursor. Pass nextCursor verbatim as cursor, stopping at null. Reset the cursor when filters change. Substring filters are case-sensitive. Audit uses the last event UUID to resume descending timestamp and UUID order. Decisions accept version, action, reason (1–1000 characters) and evidenceRefs. An empty selection includes source rows only. A clause must be explicitly selected, cited in the case and equal to activeClause. The engine field distinguishes local rules, the clause classifier and the optional retrieval model. Confidence is a retrieval score when available. An enabled rate limiter returns HTTP 429 with Retry-After in seconds.

## Source formats

The two file parts accept UTF-8 CSV, a single-sheet XLSX workbook or a text PDF containing CSV lines. Each file is limited to 5 MiB and 10,000 data records. The original [IDR headers](../../01-product/business-rules.md#reference-fixture) remain valid. For explicit conversion use these column sequences.

- Orders use `order_id,amount,currency,idr_rate,date`.
- Settlements use `settlement_id,order_id,amount,currency,idr_rate,kind,date`.

Use IDR, USD, EUR, GBP, MYR or SGD. Supply the rate as exact IDR per unit. The converted value must be whole rupiah. IDR uses integer amounts and rate 1. SALE, PART and REFUND describe settlements. Refund inputs are positive and become signed negative amounts in reconciliation. Preserve monetary JSON strings when summing or displaying totals.

Example group O2 before review

```json
{"orderId":"O2","caseId":"19a048c8-4ce8-47fe-abb3-dacae97c24c1","expectedIdr":"2000000","receivedIdr":"1970000","differenceIdr":"30000","classification":"AMOUNT_MISMATCH","state":"OPEN","version":1}
```
