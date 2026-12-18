# Local diagnostics

The [telemetry overlay](v2-platform.md) provisions local API metrics, redacted logs, traces and a Grafana dashboard. Use the checks there to verify runtime behavior.

Inspect database readiness, identity discovery, migration output and HTTP statuses. A 401 requires checking issuer, audience and expiry. For a 403 check role. For a 404 verify organization selection with the owner. Never copy a token into a ticket. Count membership changes via membership_audit. Future counters include invalid pairs, run time, unresolved cases, blocked AI claims and replay failures. Establish alert thresholds from measurements before rollout.
