# MVP acceptance criteria

Use the [reference fixture and rules](business-rules.md#reference-fixture) unless a check specifies a variation. The numeric suffix connects PRD, US, BR, AC and [QA cases](../07-qa/test-cases/mvp.md). Each check is a target for verification.

## AC-001 · Access

1. After authentication a new user can create an organization, appear as its ADMIN and retrieve it by ID and in their list. The creator cannot lose this role.
2. ADMIN can grant ANALYST or REVIEWER to verified users by subject ID, change their role and revoke access. Unknown subjects, a second ADMIN and non-admin assignment attempts leave membership unchanged. A member has exactly one role in the organization.
3. Missing or invalid credentials grant no access. A nonmember cannot read, change, export or replay another organization’s resources, even with known IDs. Changing membership changes access on the next request.

## AC-002 · Import

1. As ANALYST, submit the valid pair. Expect four order rows and five settlement rows. Repeating the same pair in this organization returns the same import. A second authorized organization has independent records.
2. A wrong header, absent file, empty dataset, invalid date, forbidden identifier, zero, fractional or excessive amount rejects the pair with actionable details. No run starts and neither side persists.
3. Enforce file size and row count independently. Accept exactly 10,000 valid rows within the byte limit. Reject 10,001 rows or any file over 5 MiB. Do not lose leading zeros in IDs.

## AC-003 · Classification

1. A run produces five groups and four OPEN cases. O1 alone matches. Expected totals are Rp2,205,000 and Rp2,220,000 received, for a signed difference of −Rp15,000. Each of the nine rows occurs once.
2. Repeat a settlement ID across O1 and O2. Both groups become AMBIGUOUS. Repeat an order row in a separate test. The affected group becomes AMBIGUOUS even when the amounts agree.
3. Change only the O1 settlement date to the next day. O1 still matches. Change its order reference to lowercase instead. The two references now produce separate missing-side cases.
4. Rerunning the same immutable pair returns the same run with unchanged groups and case history. A failed run must not present a partial summary as complete.

## AC-004 · Investigation

1. For O2, show Rp30,000 as the shortfall and a **possible** fee with citations to O2, S2 and DEMO-1 §4.2. The case remains OPEN. Neither the model nor the assistant has decision permissions.
2. Remove the policy, supply conflicting terms, shift the settlement outside December 2026 or change the difference by one rupiah. Each variation must withhold the fee recommendation. A fractional fee cannot round into eligibility.
3. A forged citation or an instruction embedded in evidence cannot override access or trigger a write. If the provider is offline, indicate the failure and keep manual review available.

## AC-005 · Review

1. Require REVIEWER, a nonblank reason and the current case version. Reject a recommendation on O2. The case remains OPEN and records the reason. Approve with the new version and a reason. It becomes RESOLVED. Three cases remain open and the automatic match rate stays 20%.
2. Two concurrent decisions on the same version produce one accepted decision. An identical keyed replay returns its prior outcome. A changed request using that key conflicts. Failed writes leave no partial case or audit changes.
3. A new action on a resolved case fails. Source amounts and automatic classifications remain unchanged throughout. ADMIN and ANALYST cannot approve or reject.

## AC-006 · Export and accountability

1. Each authorized role can export all five groups with stable identifiers, amounts, difference, classification and review state. O2 remains AMOUNT_MISMATCH after resolution. The totals match AC-003.
2. An authorized reviewer can reconstruct the upload, run, investigation and decision sequence from the organization history. Confirm that rejection and subsequent approval retain their original actors, times, reasons and evidence references.
3. Exports and membership changes appear in audit history. No application role can edit or delete earlier audit records. No export or log includes data from a different organization.
