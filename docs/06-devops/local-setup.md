# Run ReconcileAI locally

For v2 use the [walkthrough](../09-portfolio/v2-demo.md) after starting the baseline below. The optional [offline AI service](../05-ai/offline-rag.md) shares port 18764 with the v1 classifier. Run one process on this port. The Java management server binds to loopback on port 18765. Check /actuator/health and /actuator/prometheus there. Use an isolated disposable v2 database. An older v1 reader may not understand v2 source records.

Use JDK 21, Maven 3.9+, Node 22.15.1 or newer, npm, and Docker Compose v2. Start from the repository root. Use a new local password in the API shell. Never commit it.

```powershell
$env:RECONCILE_DB_PASSWORD = [Guid]::NewGuid().ToString("N")
docker compose -f infrastructure/docker/compose.yml up -d
# Wait for http://localhost:18762/realms/reconcile/.well-known/openid-configuration
mvn -f services/core-api/pom.xml spring-boot:run
```

Keep the password in a local secret store for later sessions. A persisted database retains its first password. The realm imports only on first startup. Run the web application in another terminal.

```powershell
Set-Location apps/web
npm ci
npm run dev
```

Open http://localhost:18761 using localhost exactly. Register with synthetic details. Create a workspace. In a separate browser profile register a second user, copy their subject to the administrator and grant ANALYST. Refresh the second session after each role change. Verify changing to REVIEWER and revoking access. Never enter a real password or real finance data.

Stop the web and API with Ctrl+C, then run docker compose -f infrastructure/docker/compose.yml stop from root. Volumes are retained. Do not remove databases to solve a credentials problem.

## Optional local clause classifier

With Python 3.11+ run `python services/ai-service/retriever.py` from the root in another terminal. Set `$env:RECONCILE_EVIDENCE_RETRIEVAL='true'` in the API shell before starting Spring Boot. No pip packages, account or key are required. Only the three pinned synthetic passages go to 127.0.0.1 port 18764. Stop the worker with Ctrl+C. With retrieval enabled an outage leaves manual decisions available. The default is a rules-only explanation.

Follow the [three-role demo](../09-portfolio/demo.md). A local scheduled worker polls every five seconds. Set RECONCILE_REPORTING_ENABLED=false to pause delivery at startup.

## Checks

From root run python tests/verify-docs.py and mvn -f services/core-api/pom.xml test. By default the latter migrates H2 in PostgreSQL compatibility mode and simulates the authenticated principal. For a disposable PostgreSQL test database set TEST_DATABASE_URL, TEST_DATABASE_USER and TEST_DATABASE_PASSWORD. Use an isolated database only. Tests insert synthetic accounts. From apps/web run npm test and npm run build. Browser smoke scripts under tests/integration need Playwright and an installed browser. Set BROWSER_CHANNEL to msedge to use local Edge.

With the app running, run `node tests/integration/reconciliation.cjs` from root. Set PROBE to rules (default), model (retrieval enabled), or offline (retrieval enabled with the worker stopped). MEASURE=1 additionally samples dashboard latency and submits two synthetic 10,000-order imports. Use a disposable database. Run `python services/ai-service/evaluate.py` separately for classifier evaluation.
