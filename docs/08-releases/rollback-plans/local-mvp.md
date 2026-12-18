# Local API rehearsal · 19 December 2026 WIB

Only disposable local services were used. No shared deployment, database downgrade, hosted CI or external account.

| Artifact | SHA-256 |
|---|---|
| A · Rules baseline | 7FDB2A0D856B455DDAFC13A0D25C7F50AB952655C0CC3D69A86931FFB4B4E904 |
| B · Retrieval candidate | E65467EB19317A401F3CA4177865D88BB90DD0A5A45497C8E22E42001EBF9393 |

1. Package the rules build and retain its jar separately. Apply the additive V2 migration to local PostgreSQL 17.12 and run the three-role browser flow. Confirm the two candidate jars use compatible schema versions before switching.
2. Stop only the project API. Start B with RECONCILE_EVIDENCE_RETRIEVAL=true, retaining the same database. With the Python worker stopped, verify visible outage and manual review. Start the worker and repeat in another organization. Check that the classifier label appears and that the fee clause is selectable. Both paths passed.
3. Run [CheckSnapshot.java](../../../tests/integration/CheckSnapshot.java) using the local PostgreSQL JDBC driver on the classpath and the API database environment variables. This uses read-only queries. Save the high-water sequence, digest and counts. A pre-rollback check showed 31 runs, 31 snapshots, 13 approvals, 13 resolved and zero pending. Two quarantined events came from deliberate corrupt-envelope tests.
4. Stop B and start the retained A jar with retrieval off. Wait for migration checks and HTTP 401 on an anonymous organization list before testing. An initial probe during startup returned no response. After startup the browser flow passed with the rules label, and the anonymous request returned 401.
5. Rerun the snapshot check with argument 111. The same 111 event IDs by sequence produced digest `8c4e1c82b2581ed60ff32ad36b97d5ef41febf83af26ebb076d693933dbae66d` before and after. The additional demonstration brought totals to 32 runs, 32 snapshots, 14 approvals and 14 resolved. No pending delivery. This verifies selected audit columns and aggregate counts, not a full database restore.

For a new rehearsal retain the current baseline first. The old local jar is ignored by Git. If the prior build does not support the current schema, stop and obtain approval for a separate backup restore. Never drop tables to reverse an application rollout.
