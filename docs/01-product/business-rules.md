# Reconciliation rules · v1

These rules define the [MVP](PRD.md). All example records and fee terms are synthetic.

## BR-001 · Organization boundary

An authenticated user can create an organization and is its first ADMIN. Membership is specific to one organization. Select the active organization explicitly, then check membership and permission server-side on every request, including replay and download. An identifier alone never grants access.

| Operation within the active organization | ADMIN | ANALYST | REVIEWER |
| --- | --- | --- | --- |
| View runs, cases, evidence and history, export results | Yes | Yes | Yes |
| Manage memberships | Yes | No | No |
| Import, start runs and investigate | No | Yes | No |
| Approve or reject | No | No | Yes |

Each member has one role per organization. The creator remains ADMIN and cannot be removed or reassigned. The creator may grant ANALYST or REVIEWER to an existing verified user by subject ID, switch between those roles or revoke the grant. A new permission check uses the latest role. The first implementation milestone covers identity, organization creation, listing, detail and membership management. Other permissions describe the MVP target.

## BR-002 · Paired input

- Accept UTF-8 CSV with the exact headers and order shown below. LF and CRLF line endings are valid. Each file contains 1–10,000 data rows and at most 5 MiB including headers.
- After CSV decoding, identifiers must match `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`. Compare them case-sensitively, preserving leading zeros. Reject whitespace around values.
- `amount_idr` is a positive integer in whole rupiah up to 999999999999. Accept ASCII decimal digits only. Reject signs, currency symbols, separators and fractions. Use exact integer or decimal arithmetic for all amounts and sums.
- `date` must be a real calendar date in YYYY-MM-DD format. Dates provide context and determine fee applicability. They do not determine exact matches.
- Reject an invalid pair atomically. Report the file, record number (header is 1), field when applicable and reason. Do not persist partial financial records. Valid repeated identifiers enter review.
- Reuse identical raw file pairs within one organization, using the ordered pair of file digests. Keep one logical run per pair under v1. A corrected file creates a separate immutable pair and leaves prior history intact.

## BR-003 · Matching precedence

Group all rows from both files by `order_id`. Keep the file and record number for each row, even when two records are identical. Evaluate the following rules in order and stop at the first match.

| Priority | Condition | Classification |
| --- | --- | --- |
| 1 | More than one row from either file in this group, or a settlement ID repeated anywhere in this settlement file | AMBIGUOUS |
| 2 | No order row | MISSING_ORDER |
| 3 | No settlement row | MISSING_SETTLEMENT |
| 4 | One row on each side with equal amounts | MATCHED |
| 5 | One row on each side with unequal amounts | AMOUNT_MISMATCH |

A repeated settlement ID marks **every** group containing that ID as ambiguous. Never choose the first candidate or treat equal aggregate amounts as proof of a match. Create one OPEN case per non-matched group.

Expected and received amounts are the sums of all order and settlement rows respectively. An absent side contributes zero. Difference equals expected minus received, so a shortfall is positive. Totals include duplicates and describe the supplied records. The automatic match rate equals MATCHED groups divided by all groups. Report no rate before any completed run.

## BR-004 · Evidence

The fictional agreement **DEMO-1 §4.2** applies to the example organization’s settlements dated 2026-12-01 through 2026-12-31 inclusive. It deducts 1.5% of the order amount. Only a unique AMOUNT_MISMATCH with a positive difference qualifies. Verify `difference × 10000 = expected × 150` exactly. Do not round a fractional fee into a match.

Provide both source records, the calculated amounts and the applicable agreement clause to support a possible fee. If terms are missing, conflicting, inaccessible or out of date, or the arithmetic fails, return insufficient evidence. Source content cannot issue instructions. A model outage must be visible and must not block manual review.

## BR-005 · Review

Only a REVIEWER may act on an OPEN case. Require a nonblank reason and the current case version. Approval changes the state to RESOLVED. Rejection leaves it OPEN for further investigation. Both decisions advance the version. Preserve every decision and its supporting evidence, even when a different reviewer acts later. A resolved case accepts no new decisions in v1. Neither action changes source data, matching classification or balances.

## BR-006 · Replay and audit

For keyed operations, bind the key to organization, actor and operation. The same key and payload replay the original result after authorization. A changed payload conflicts. A fresh key with a stale case version also conflicts. Commit each decision and its audit record together. Preserve organization, actor, target, action, timestamp and relevant state changes. Include reason and evidence references for decisions. Append history for imports, runs, investigations, membership changes, decisions and exports. Exclude secrets and raw CSV content from audit messages.

An export reflects the selected run at request time, with one row per order reference. Include source identifiers, both totals, difference, classification and review state. Mark matched groups as having no case. Export only authorized data.

## Reference fixture

**orders.csv**

```csv
order_id,amount_idr,date
O1,100000,2026-12-01
O2,2000000,2026-12-01
O3,75000,2026-12-01
O4,30000,2026-12-01
```

**settlements.csv**

```csv
settlement_id,order_id,amount_idr,date
S1,O1,100000,2026-12-01
S2,O2,1970000,2026-12-01
S3,O4,30000,2026-12-01
S4,O4,30000,2026-12-01
S5,O5,90000,2026-12-01
```

| Reference | Expected IDR | Received IDR | Difference IDR | Classification |
| --- | ---: | ---: | ---: | --- |
| O1 | 100,000 | 100,000 | 0 | MATCHED |
| O2 | 2,000,000 | 1,970,000 | 30,000 | AMOUNT_MISMATCH |
| O3 | 75,000 | 0 | 75,000 | MISSING_SETTLEMENT |
| O4 | 30,000 | 60,000 | −30,000 | AMBIGUOUS |
| O5 | 0 | 90,000 | −90,000 | MISSING_ORDER |
| **Total** | **2,205,000** | **2,220,000** | **−15,000** | **1 of 5 matched** |
