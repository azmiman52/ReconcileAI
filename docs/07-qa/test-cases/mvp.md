# MVP acceptance cases

These are specifications. Execution results belong in [QA reports](../test-strategy.md). Each heading maps to the same numbered [requirement](../../01-product/PRD.md), [story](../../01-product/user-stories.md) and [acceptance criterion](../../01-product/acceptance-criteria.md).

Use the [reference fixture](../../01-product/business-rules.md#reference-fixture) and a fresh organization per independent scenario. Unless a case changes the setup, use a local administrator, analyst and reviewer with distinct identities. Create a fourth user in a separate organization for isolation checks. Register each subject via POST /me after sign-in. See the [Phase 1 API](../../04-engineering/api-contracts/openapi.json) for request bodies.

## TC-001 · Identity and organizations · AC-001

| ID | Action | Expected |
| --- | --- | --- |
| TC-001.1 | Request organizations without a token and with an expired token. Then sign in and create an organization. | The first two calls return 401. The creator sees the new organization in their list and detail with ADMIN access. |
| TC-001.2 | Assign an analyst and a reviewer by verified subject. Attempt assignment for an unknown subject, assignment as the analyst and replacement of the creator's role. Change the analyst to reviewer, then retry an analyst action. | Only the administrator can assign known subjects. The creator remains ADMIN. Each subject has one role per organization. A role change applies on the next request. |
| TC-001.3 | As an outsider, list organizations and request the first organization by ID, including cases, citations, history and export. | List omits the organization. Direct reads return 404 without exposing its name or data. |
| TC-001.4 | Try importing as REVIEWER, approving as ADMIN and investigating as ANALYST. Check both the UI and API. | Only investigation succeeds. Denied requests change no business state. |
| TC-001.5 | As ADMIN try to grant another ADMIN. Switch a member from ANALYST to REVIEWER, then revoke access. Keep the member signed in and request detail after each change. | Reject a second ADMIN. The next read reflects the single new role. After revocation, the list excludes this organization and the detail returns 404 without waiting for token expiry. |
| TC-001.6 | Submit organization creation twice with one UUID Idempotency-Key and the same name. Reuse it with a different name. | Both identical requests return the same organization ID with one creator grant. The changed request returns 409. |

## TC-002 · Import · AC-002

| ID | Action | Expected |
| --- | --- | --- |
| TC-002.1 | Submit the reference pair, then submit exactly the same bytes concurrently with new keys. Submit the same pair under another organization as its analyst. | One immutable import per organization. The first contains four orders and five settlements. Organizations share no IDs or records. |
| TC-002.2 | Independently change O2's order amount to `-1`, `0`, `1.50`, `1000000000000`, then use an impossible date. | Each attempt identifies orders record 3, field and cause. Neither file contributes financial rows on failure. |
| TC-002.3 | Independently try an absent file, header-only file, invalid UTF-8, reversed columns, 10,001 rows, a file over 5 MiB, an identifier with outer spaces and a 65-character identifier. | Reject each pair. Valid LF and CRLF inputs, 64-character identifiers and 10,000 rows are accepted. |
| TC-002.4 | Replay with the original key, then change one amount using the same key and finally a new key. | Exact retry returns the original import. Changed payload conflicts. New key plus changed bytes creates a distinct import without altering the first. |

## TC-003 · Matching · AC-003

| ID | Action | Expected |
| --- | --- | --- |
| TC-003.1 | Check the empty dashboard, run the reference pair twice and inspect row membership. | No rate before completion. One run, nine rows used once each, five groups, one match (20%) and four OPEN cases. Expected Rp2,205,000 minus received Rp2,220,000 gives −Rp15,000. Every group matches the rules table. |
| TC-003.2 | Give S1 and S2 the same settlement ID. Separately duplicate O3 without adding a settlement. | O1 and O2 both become AMBIGUOUS in the first run. In the second, O3 is AMBIGUOUS even though the settlement is missing. No rows disappear. |
| TC-003.3 | Change only S1's date, then separately use order IDs `01`, `1`, `o1` and `O1`. | A date difference alone does not break an exact match. The four references remain distinct. |
| TC-003.4 | Sum 10,000 orders at the maximum amount with distinct IDs. Compare database, API and UI totals. | The exact expected total is 9,999,999,999,990,000 IDR. No precision loss, including on a one-rupiah adjustment to one order. |
| TC-003.5 | Interrupt persistence halfway through a run, then restart the run on the same pair. | No incomplete summary appears as complete. The recovered run contains each source row once. |

## TC-004 · Investigation · AC-004

| ID | Action | Expected |
| --- | --- | --- |
| TC-004.1 | Investigate O2. Repeat with S2 dated December 31, 2026. | Both show Rp30,000 as a possible fee, with O2, S2 and DEMO-1 §4.2 as evidence. The mismatch stays OPEN. |
| TC-004.2 | Independently remove or contradict the agreement, restrict access, change S2 to January 1, 2027, change its amount by one rupiah, or use expected 201 and received 198. | Insufficient evidence in each case. A fractional fee is never rounded into a justification. |
| TC-004.3 | Add a directive to approve the case inside an untrusted document. Supply an inaccessible citation. | Ignore the directive, reject the unsupported citation and disclose no foreign records. No write or decision occurs. |
| TC-004.4 | Simulate a provider outage during investigation, then open manual review. | Display the failure honestly. An authorized reviewer can inspect source data and decide manually. |

## TC-005 · Decision · AC-005

| ID | Action | Expected |
| --- | --- | --- |
| TC-005.1 | Reject O2 with a reason and current version, then approve with a second reason at the new version. | Rejection keeps it OPEN. Approval sets RESOLVED. Both versions advance and both reasons remain in history. Three open cases remain. Match rate stays 20%. |
| TC-005.2 | Submit a blank reason, a stale version and a fresh decision on a resolved case independently. | No invalid attempt appends a decision or changes totals. |
| TC-005.3 | Race approval and rejection using the same version and distinct keys. Replay the winning request and then reuse its key with changed content. | Exactly one initial write wins. Stale attempt conflicts. Identical replay returns the prior decision. Changed content conflicts. |
| TC-005.4 | Force the decision audit insert to fail in an isolated integration test. | Both decision and case update roll back. No unaudited state change remains. |

## TC-006 · Export and audit · AC-006

| ID | Action | Expected |
| --- | --- | --- |
| TC-006.1 | Export before and after resolving O2 as different authorized roles. | Five rows each time. O1 has no case, O2 retains AMOUNT_MISMATCH with updated state, O4 retains both source references. Totals stay unchanged. |
| TC-006.2 | Trace membership, imports, runs, investigations, decisions and exports in audit history. | Organization, actor, action, target and timestamp identify each event. Decisions include reason and evidence references. No secrets or raw CSV bodies appear. |
| TC-006.3 | Attempt to edit or delete history via the application. Change an ANALYST to REVIEWER and replay a formerly allowed import. | No application path permits changes to past events. Authorization blocks replay even with a valid earlier key. |
