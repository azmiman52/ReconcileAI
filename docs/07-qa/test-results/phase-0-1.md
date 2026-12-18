# Definition and foundation checks

Local Windows run, 19 December 2026. Unreleased working tree. Synthetic data only. See [setup](../../06-devops/local-setup.md) and [milestones](../../00-project/milestones.md).

## Phase 0

Coordinator and Business Analyst reviewed the requirements, roles, fixture, contracts and review flow. The prototype now rejects blank reasons and clears stale case details when the queue empties.

| Check | Result |
| --- | --- |
| python tests/verify-docs.py | Passed. Internal paths, six requirement chains, API references and DEMO-1 fixture totals agreed. |
| node tests/integration/prototype.cjs | Passed in Edge at 1280 and 390 pixels. The offline review flow uses simulated cases. No model or matching service was involved. |

## Phase 1

| Check | Result |
| --- | --- |
| docker compose -f infrastructure/docker/compose.yml config --quiet | Passed configuration validation. Docker was stopped. Used native loopback services for runtime checks. |
| Maven package in services/core-api | Passed on JDK 24 targeting Java 21. Three tests on H2. The initial mock JWT lacked expiry. Supplying subject and expiry together fixed the fixture. |
| Maven test with TEST_DATABASE_URL, USER and PASSWORD variables as described in setup | The same three tests passed against disposable PostgreSQL 17.12. Flyway applied V1 on an empty schema. Tests simulate JWT authentication and check concurrent creation, invalid input, direct nonmember access, privilege escalation, revocation and audit counts. |
| npm test and npm run build in apps/web | Four mocked UI tests passed. Next.js 16.5.3 production build passed on Node 22.15.1. |
| node tests/integration/workspace.cjs | Passed in Edge with two isolated profiles, Keycloak 26.8.3, the packaged API, PostgreSQL and the built web app. Verified registration and authenticated return, creation, nonmember isolation, Analyst grant, Reviewer change, revocation and sign-out. Initial test counted an empty framework alert. The check now inspects application alert text. |

## Limits

The [CI workflow](../../../.github/workflows/ci.yml) is configured. Hosted execution, container startup, deployment and performance remain unverified. Local accounts and organizations persist in the disposable data directories. The workspace smoke test creates fresh synthetic records each run. The next backend check is repeated import of [DEMO-1](../../../packages/test-data/DEMO-1.md) with unchanged counts.
