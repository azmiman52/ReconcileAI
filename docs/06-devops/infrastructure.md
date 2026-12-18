# Local infrastructure

For application images, Kafka, Redis, AI, telemetry and the local Kubernetes rehearsal see [v2 infrastructure](v2-platform.md).

Compose project reconcileai runs PostgreSQL 17 and Keycloak 26.8.3. Ports on loopback are 18760 API, 18761 UI, 18762 identity and 18763 database. The UI and API run on the host. Use distinct volumes for identity and application data. The local realm allows synthetic self-registration. Check identity discovery, database readiness and Flyway history before debugging UI failures. API 401 without a token is expected. No shared broker, storage or employer network dependency.
