# Local platform controls · phases 16–19

Use only synthetic data. The commands below describe owner-authorized rehearsals. The default application has no registry, Kubernetes, AI or monitoring dependency.

## 16 · Release and rollback

1. Run `node --test tests/platform/platform.test.mjs` from the repo root with Node 22 and Helm 3.18.6 available. The tests render local and registry profiles, reject incomplete releases, compare A→B→A, inspect telemetry wiring and exercise a simulated recovery. The tests never contact a cluster.
2. The [candidate workflow](../../.github/workflows/registry.yml) requires manual dispatch on main, the publish checkbox and a successful integration and security workflow. Configure a protected registry environment with required reviewers before use. The workflow scans both image archives before logging into GHCR. A partial push has no approved release artifact. Never promote a mutable tag.
3. Review the artifact against its source revision, registry digests and scan results. Via an approved PR replace [release.json](../../infrastructure/helm/reconcileai/release.json) with the reviewed file. The initial file intentionally fails registry rendering. Verify with `helm template reconcileai infrastructure/helm/reconcileai -f infrastructure/helm/reconcileai/release.json --set registryMode=true`. Registry mode pins the API and web images only.
4. For a separately approved disposable Argo CD environment, prepare a dedicated reconcileai namespace, reconcile-db secret, reconcile-realm ConfigMap and registry pull access. Restrict the Argo project to this repository and namespace. The [Application](../../infrastructure/gitops/application.yaml) tracks main and requires manual sync. Review the manifest diff, never prune storage and never sync an unapproved revision. This developer chart uses local Keycloak settings.
5. Stop promotion for an unhealthy endpoint, successful anonymous access, missing records or migration incompatibility. Freeze writes and capture a backup. For compatible releases revert the reviewed manifest in Git, verify both image digests, manually sync and verify web response, identity discovery, anonymous 401, membership and audit history. For incompatible data formats recover separately first. The [kind rehearsal](../../.github/workflows/rehearsal.yml) switches a configuration annotation then rolls back to revision 1 on a fresh cluster with unchanged images. It cannot validate database downgrades.

## 17 · Monitoring and incident response

Use the [Compose telemetry profile](v2-platform.md). The API agent sends OTLP to the collector. It removes log message bodies, filters attributes and normalizes span errors. Loki serves logs and Tempo stores local traces with a 12-hour retention target. Grafana on loopback port 18767 links the traces data source to logs by service and time. Confirm requests and trace IDs from a synthetic import, then inspect the matching service window in Logs. Do not export raw evidence or tokens.

Prometheus sends missing-target, failed-scrape, repeated-server-error and elevated mean latency alerts to [local Alertmanager](http://127.0.0.1:18768). The dashboard receiver intentionally has no outbound delivery. Check the API health and database first, inspect traces for the affected route, and check the reporting queue before any authorized retry. Record when the alert fired and cleared. Verify one fresh synthetic run, one snapshot and no duplicate decisions before resuming. A missing monitoring stack itself requires independent supervision.

## 18 · Security gate

[Dependabot](../../.github/dependabot.yml) checks supported package manifests weekly. [Platform CI](../../.github/workflows/platform.yml) runs a dependency and secret scan on main and PRs, checks routing and exercises Prometheus timing and recovery rules. Vulnerabilities of high or critical severity block the gated release. Review results privately, patch and rerun. Require these checks in branch protection before treating them as merge gates. No real credentials belong in examples, image layers or workflow artifacts.

## 19 · Scaling and recovery

### Verified native cold copy · 19 December 2026

From the repository root on Windows x64 with PowerShell 7 and the existing `.local/node_modules/@embedded-postgres/windows-x64` package (17.12.0-beta.19), run `./tests/platform/native-dr.ps1`. The script refuses occupied loopback ports, creates a fresh ignored `.local/v3-dr-*` directory and uses a temporary random password. It leaves stopped synthetic data directories, logs and result.txt for inspection. Do not reuse this procedure for live databases.

Local run `v3-dr-479c585adc64461ca59e9f18c3eaab53` passed. PostgreSQL 17 on 127.0.0.1:18770 committed a single random sentinel with expected Rp2,000,000 and received Rp1,970,000. After a fast shutdown, the script copied the data directory to an offline snapshot and then into a fresh restore location. The restored server on 127.0.0.1:18771 returned the same token, amounts and Rp30,000 difference. Both ports were free after shutdown. Two copies, startup and verification took 11,767 ms in this single run. This proves recovery of that synthetic record on the same binary and machine. It establishes no service recovery objective.

The first attempt exposed a Windows child process holding the redirected launch pipe open. The test now waits for pg_ctl directly. The embedded distribution lacks pg_dump. The logical restore and application-level comparisons below remain separate checks.

Recovery uses the local project `reconcileai-v2` by default, matching [Compose setup](v2-platform.md). For the unprefixed baseline explicitly set `COMPOSE_PROJECT_NAME=reconcileai`. CI uses `reconcileai-ci` on a disposable runner and removes only that project's containers and volumes on exit. The local recovery commands never stop a stack. Run them with the same project name for the backup and restore.

Set Helm autoscale=true only with a metrics server, sufficient headroom and a tested database connection budget. API and web scale independently between two and five pods at 70% requested CPU with a five-minute scale-down window. Each disruption budget preserves one replica for voluntary disruptions. PostgreSQL and identity remain single-instance. Verify scheduler contention, repeated event handling, session continuity and tail latency under load. No HA or throughput guarantee follows from these manifests.

From the repository root, use `node infrastructure/recovery/recover.mjs backup` with the named local Compose database. Keep the printed backup ID and protect the archive and checksum under .local/recovery. Only restore your own trusted snapshots. A checksum detects corruption but does not authenticate provenance. Run `node infrastructure/recovery/recover.mjs restore BACKUP_ID` to create a separate database and validate aggregate counts, totals and outbox presence. A second restore of that ID refuses to overwrite an existing target. A failed restore leaves the target isolated for inspection.

Compare ledger, case, source and audit counts at the same write boundary before considering cutover. Disable scheduled imports, reporting and notification delivery in a recovery environment until queued work has been reconciled against existing receipts. Identity volumes, configurations, secrets and external systems require independent protection. Backups here are local and on demand. Record measured recovery duration and the newest verified snapshot timestamp before setting recovery objectives. No automatic cutover, database deletion or point-in-time recovery is provided.
