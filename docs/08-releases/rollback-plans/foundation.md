# Foundation rollback

Stop writes and capture sanitized failure evidence. Stop the project processes. Never drop tenant records or delete volumes as a rollback. For a later release check schema compatibility before running a prior application build. If incompatible, restore the verified backup into a separate database with owner approval and reconcile intervening changes. Recheck issuer, migration state, role grants, denial after revocation and audit history.
