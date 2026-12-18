# Logical model

The [V2 migration](../../services/core-api/src/main/resources/db/migration/V2__reconciliation.sql) stores immutable normalized records as JSON text with indexed order IDs. A group joins them by organization, pair and order ID. The case state and version live on result_group. Append-only ledger_event rows store investigation and decision details. The local report_snapshot doubles as an inbox receipt. The fixed demo agreement ships as a pinned resource.

Phase 1 implements identity, organization, membership and audit only. OIDC subjects are opaque strings within one configured issuer. All downstream identities are scoped by organization. Tenant-owned references use composite foreign keys including org_id. IDs are UUIDs unless stated.

```mermaid
erDiagram
    ACCOUNT ||--o{ MEMBERSHIP : holds
    ORGANIZATION ||--|{ MEMBERSHIP : grants
    ORGANIZATION ||--o{ AUDIT : records
    ORGANIZATION ||--o{ IMPORT_PAIR : accepts
    IMPORT_PAIR ||--|{ SOURCE_ROW : preserves
    IMPORT_PAIR ||--o| RUN : produces
    RUN ||--|{ RESULT_GROUP : classifies
    RESULT_GROUP ||--|{ GROUP_ROW : includes
    SOURCE_ROW ||--o| GROUP_ROW : links
    RESULT_GROUP ||--o| REVIEW_CASE : opens
    REVIEW_CASE ||--o{ INVESTIGATION : cites
    REVIEW_CASE ||--o{ DECISION : records
    ORGANIZATION ||--o{ POLICY_VERSION : owns
    POLICY_VERSION o|--o{ INVESTIGATION : supports
    ORGANIZATION ||--o{ OUTBOX : emits
```

| Entity | Key, fields and invariant |
|---|---|
| ACCOUNT, ORGANIZATION | subject, org UUID and display name. Organizations are private until a grant. |
| MEMBERSHIP | org + subject unique, role, immutable creator ADMIN. Remove grant to revoke. |
| IMPORT_PAIR | unique org + ordered file digests. Preserve parser version and import timestamp. |
| SOURCE_ROW | pair + side + row number, order reference, optional settlement ID, amount bigint and date. Never deduplicate source rows. |
| RUN, RESULT_GROUP | unique pair, rule version. Unique run + order reference, classification, expected, received. |
| GROUP_ROW | unique run + source row. Require every row linked before completing. |
| REVIEW_CASE | unique group, state, version. No case for MATCHED. |
| INVESTIGATION | case, actor, evidence refs, policy version, prompt version, output, timestamp. |
| DECISION | unique case + prior version, actor, reason, immutable source row or investigation references, action and time. |
| AUDIT | event UUID, org, actor, operation, target and time. Capture prior and new role or state. Link decisions to their reasons and evidence via immutable decision ID. Append only. |
| OUTBOX | event UUID, org, versioned payload, delivery state. Consumer inbox unique by event and consumer. |

Index membership by subject and cases by org, state and cursor. Idempotency receipts are unique by org, actor, operation and key, except creation where no organization exists yet. Store a request digest and resource reference in the same transaction.
