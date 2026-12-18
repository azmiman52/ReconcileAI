# Release boundary

Local execution only. Before a shared rollout require owner authorization, protected secret storage, authentication review, synthetic smoke data, a tested database backup, passing CI and a rollback rehearsal. Deploy a versioned artifact to a separately authorized environment. Verify anonymous denial and cross-tenant isolation before inviting any users. On failure stop promotion and consult the [rollback plan](../08-releases/rollback-plans/foundation.md).
