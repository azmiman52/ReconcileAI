# Local platform controls · phases 16–19

Use only synthetic data. The commands below describe owner-authorized rehearsals. The default application has no registry, Kubernetes, AI or monitoring dependency.

## 16 · Release and rollback

1. Run `node --test tests/platform/platform.test.mjs` from the repo root with Node 22 and Helm 3.18.6 available. The tests render local and registry profiles, reject incomplete releases, compare A→B→A, inspect telemetry wiring and exercise a simulated recovery. The tests never contact a cluster.
2. The [candidate workflow](../../.github/workflows/registry.yml) requires manual dispatch on main, the publish checkbox and a successful integration and security workflow. Configure a protected registry environment with required reviewers before use. The workflow scans API, web and AI archives before logging into GHCR. The run summary records all three digests. The chart consumes only API and web digests. A partial push has no approved release artifact. Never promote a mutable tag.
3. Review the artifact against its source revision, registry digests and scan results. Via an approved PR replace [release.json](../../infrastructure/helm/reconcileai/release.json) with the reviewed file. The initial file intentionally fails registry rendering. Verify with `helm template reconcileai infrastructure/helm/reconcileai -f infrastructure/helm/reconcileai/release.json --set registryMode=true`. Registry mode pins the API and web images only.
4. For a separately approved disposable Argo CD environment, prepare a dedicated reconcileai namespace, reconcile-db secret, reconcile-realm ConfigMap and registry pull access. Restrict the Argo project to this repository and namespace. The [Application](../../infrastructure/gitops/application.yaml) tracks main and requires manual sync. Review the manifest diff, never prune storage and never sync an unapproved revision. This developer chart uses local Keycloak settings.
5. Stop promotion for an unhealthy endpoint, successful anonymous access, missing records or migration incompatibility. Freeze writes and capture a backup. For compatible releases revert the reviewed manifest in Git, verify both image digests, manually sync and verify web response, identity discovery, anonymous 401, membership and audit history. For incompatible data formats recover separately first. The [kind rehearsal](../../.github/workflows/rehearsal.yml) switches a configuration annotation then rolls back to revision 1 on a fresh cluster with unchanged images. It cannot validate database downgrades.

## 17 · Monitoring and incident response

For the optional operations rehearsal, include the Compose files in this order from `infrastructure/docker` — compose, app, ai, automation, telemetry, operations. Use the synthetic secrets and local weights described in [the setup](v2-platform.md). Run `docker compose config --quiet` before `docker compose up -d --build --wait`. The final overlay routes firing and resolved notifications exclusively to Mailpit, instruments both JVMs and sends sampled local AI child spans to the collector. The baseline dashboard still has no outbound receiver.

Run `node tests/platform/mailpit.mjs` to exercise notification delivery on an internal-only Docker network. For integration evidence, complete an import and AI investigation, wait for a report, then run `node tests/platform/trace-proof.mjs` with the local Grafana password in the environment. The test checks shared API and worker traces, shared API and AI traces, and a positive AI request count. Scheduled outbox publication starts a separate trace from the original browser import. The isolated test option uses direct loopback ports 19769 and 19770 for Prometheus and Tempo.

Use the [Compose telemetry profile](v2-platform.md). The API agent sends OTLP to the collector. It removes log message bodies, filters attributes and normalizes span errors. Loki serves logs and Tempo stores local traces with a 12-hour retention target. Grafana on loopback port 18767 links the traces data source to logs by service and time. Confirm requests and trace IDs from a synthetic import, then inspect the matching service window in Logs. Do not export raw evidence or tokens.

Prometheus sends missing-target, failed-scrape, repeated-server-error and elevated mean latency alerts to [local Alertmanager](http://127.0.0.1:18768). The dashboard receiver intentionally has no outbound delivery. Check the API health and database first, inspect traces for the affected route, and check the reporting queue before any authorized retry. Record when the alert fired and cleared. Verify one fresh synthetic run, one snapshot and no duplicate decisions before resuming. A missing monitoring stack itself requires independent supervision.

## 18 · Security gate

The web runtime uses the non-root Node 22 distroless image. Next.js runs directly with no npm installation in the final stage. AI dependencies are built as Python 3.13 wheels and used by a non-root Wolfi runtime. The health check waits for an actual decoder choice and an embedding retrieval before marking the model ready. The API runtime uses Java 21 on Alpine and an HTTP check through BusyBox wget. Rebuild after any base or dependency change.

For each locally built candidate, run `docker image save --platform linux/amd64 IMAGE -o ARCHIVE`, then `trivy image --input ARCHIVE --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --timeout 20m` with an up-to-date database and Java index. Inspect the scan log for the expected OS and application package types. A missing index, skipped package type or partial scan is inconclusive. The image files and detailed reports remain under the ignored local workspace. Do not publish them.

[Dependabot](../../.github/dependabot.yml) checks supported package manifests weekly. [Platform CI](../../.github/workflows/platform.yml) runs a dependency and secret scan on main and PRs, checks routing and exercises Prometheus timing and recovery rules. Vulnerabilities of high or critical severity block the gated release. Review results privately, patch and rerun. Require these checks in branch protection before treating them as merge gates. No real credentials belong in examples, image layers or workflow artifacts.

## 19 · Scaling and recovery

### Verified native cold copy · 19 December 2026

From the repository root on Windows x64 with PowerShell 7 and the existing `.local/node_modules/@embedded-postgres/windows-x64` package (17.12.0-beta.19), run `./tests/platform/native-dr.ps1`. The script refuses occupied loopback ports, creates a fresh ignored `.local/v3-dr-*` directory and uses a temporary random password. It leaves stopped synthetic data directories, logs and result.txt for inspection. Do not reuse this procedure for live databases.

Local run `v3-dr-479c585adc64461ca59e9f18c3eaab53` passed. PostgreSQL 17 on 127.0.0.1:18770 committed a single random sentinel with expected Rp2,000,000 and received Rp1,970,000. After a fast shutdown, the script copied the data directory to an offline snapshot and then into a fresh restore location. The restored server on 127.0.0.1:18771 returned the same token, amounts and Rp30,000 difference. Both ports were free after shutdown. Two copies, startup and verification took 11,767 ms in this single run. This proves recovery of that synthetic record on the same binary and machine. It establishes no service recovery objective.

The first attempt exposed a Windows child process holding the redirected launch pipe open. The test now waits for pg_ctl directly. The embedded distribution lacks pg_dump. The logical restore and application-level comparisons below remain separate checks.

Recovery uses the local project `reconcileai-v2` by default, matching [Compose setup](v2-platform.md). For the unprefixed baseline explicitly set `COMPOSE_PROJECT_NAME=reconcileai`. CI uses `reconcileai-ci` on a disposable runner and removes only that project's containers and volumes on exit. The local recovery commands never stop a stack. Run them with the same project name for the backup and restore.

Set Helm autoscale=true only with a metrics server, sufficient headroom and a tested database connection budget. API and web scale independently between two and five pods at 70% requested CPU with a five-minute scale-down window. Each disruption budget preserves one replica for voluntary disruptions. PostgreSQL and identity remain single-instance. Verify scheduler contention, repeated event handling, session continuity and tail latency under load. No HA or throughput guarantee follows from these manifests.

From the repository root, use `node infrastructure/recovery/recover.mjs backup` with the named local Compose database. Keep the printed backup ID and protect the archive and checksum under .local/recovery. Only restore your own trusted snapshots. A checksum detects corruption but does not authenticate provenance. Run `node infrastructure/recovery/recover.mjs restore BACKUP_ID` to create a separate database and validate aggregate counts, totals and outbox presence. A second restore of that ID refuses to overwrite an existing target. A failed restore leaves the target isolated for inspection.

Compare ledger, case, source and audit counts at the same write boundary before considering cutover. Disable scheduled imports, reporting and notification delivery in a recovery environment until queued work has been reconciled against existing receipts. Identity volumes, configurations, secrets and external systems require independent protection. Record measured recovery duration and the newest verified snapshot timestamp before setting recovery objectives.

### Scheduled logical copies

With the local synthetic Compose database running, check available disk space and run one foreground scheduler from the repository root. For example, `node infrastructure/recovery/schedule.mjs 60 3` makes one dump immediately, waits 60 minutes after completion, then repeats until three copies exist. The process accepts 1–1,440 minutes and 1–31 copies. It prints a UTC completion time and ID for each checksummed dump under `.local/recovery`. Failure stops the schedule. It never expires old backups. Use the same project and restore procedure above to inspect an ID. Closing the process ends scheduling.

On Node 22, `node --test tests/recovery/schedule.test.mjs` passed three tests covering timing, distinct IDs, invalid arguments and failure handling. Tests inject the clock and dump operation. No persistent scheduler was installed.

### PostgreSQL 17 physical recovery drill

With Docker running and `postgres:17` cached locally, run `node tests/recovery/rehearse.mjs`. The runner uses a single disposable networkless container and private Unix sockets. It never connects to the application database. The local run on Docker Desktop passed these checks.

1. Verify the physical backup with `pg_verifybackup` and start an asynchronous streaming replica. Confirm replay of a transaction made after backup.
2. Insert a named WAL restore point, commit a third record and wait for WAL archiving and replica catch-up. Stop the original primary before promotion. The promoted replica accepted a fourth write and held Rp4,005,000.
3. Recover another copy from the original base and archive to the named point. It contained exactly IDs 1 and 2 totaling Rp3,970,000. This proves replay past the base and exclusion of later writes. The runner discards all three clusters and their archive on exit.

The drill demonstrates controlled promotion and point-in-time recovery in isolation. It does not configure application failover, multi-host durability, automatic election or continuous WAL archiving on the normal Compose database. A logical dump alone cannot replay WAL.
