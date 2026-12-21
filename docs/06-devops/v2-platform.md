# Local v2 infrastructure

All commands start at repository root. These profiles use local, synthetic data. No registry login, hosted cluster or external inference provider is required. Container builds download public dependencies and base images. Start only on an authorized local Docker engine with available resources. Avoid running a second native copy on the same ports.

## Compose

Use a dedicated Compose project. Choose new local secrets on the first run. Keep them in a password manager for subsequent sessions. Persistent PostgreSQL volumes retain the original credentials.

```powershell
$env:RECONCILE_DB_PASSWORD = [guid]::NewGuid().ToString("N")
$env:RECONCILE_VECTOR_ADMIN = [guid]::NewGuid().ToString("N")
$env:RECONCILE_VECTOR_PASSWORD = [guid]::NewGuid().ToString("N")
$env:GRAFANA_PASSWORD = [guid]::NewGuid().ToString("N")
$env:TAG = "local"
$dc = @("-p","reconcileai-v2","-f","infrastructure/docker/compose.yml","-f","infrastructure/docker/app.yml")
# Append only the overlays you want before starting
$dc += @("-f","infrastructure/docker/automation.yml")
$dc += @("-f","infrastructure/docker/telemetry.yml")
# Enable after preparing the checked model files described below
# $dc += @("-f","infrastructure/docker/ai.yml")
docker compose @dc config --quiet
docker compose @dc build
docker compose @dc up -d --wait --wait-timeout 240
docker compose @dc ps
```

Never paste rendered configuration into a ticket. Use config --quiet. All published ports bind 127.0.0.1. Browser paths use localhost as the OAuth redirect origin. Open http://localhost:18761 and follow the [demo](../09-portfolio/demo.md). An anonymous GET to http://localhost:18760/api/v1/organizations should return 401. Keycloak discovery is at http://localhost:18762/realms/reconcile/.well-known/openid-configuration. PostgreSQL listens on port 18763. Management and worker ports remain internal.

| Overlay | Added behavior | Check |
|---|---|---|
| app | API and browser images plus existing database and identity services | Three-role CSV and review smoke |
| automation | Single-node KRaft Kafka, separate reporting consumer, Redis and Mailpit | Confirm one snapshot after duplicate submission, throttling and simulated email at http://localhost:18766 |
| ai | Isolated pgvector database and offline Python service | Verify /health from inside the AI container and inspect the evidence label |
| telemetry | Prometheus, collector, Loki, Tempo, Alertmanager and Grafana | Open http://localhost:18767 as admin with the session password. See [v3 controls](v3-platform.md). |

For AI, prepare the verified weights with [download_models.py](../../services/ai-service/download_models.py) in .local/ai-v2/models. That directory mounts read-only. The vector administrator and query role use separate passwords. The initialization script runs once on a fresh volume. The query role has no connection to the accounting database. Check the response body for model readiness. A running process alone does not prove inference.

```powershell
docker compose @dc exec -T ai /usr/bin/python3.13 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:18764/health').read())"
docker compose @dc stop
```

The API uses a private management listener for metrics. Grafana provisions the API dashboard and Metrics, Traces and Logs sources. After submitting the sample, check scrape health and HTTP rates. In Explore select Traces and search the reconcile-api service. Search Logs using `{service_name="reconcile-api"}`. The collector replaces free-text bodies, limits application attributes and retains trace correlation. Logs cover API instrumentation only. Prometheus evaluates local down and server error rules. No external notifications are configured.

Mailpit accepts local test mail only. Do not relay or forward. Keep the broker volume with its matching application database. When changing delivery mode, quiesce new runs and verify pending events, offsets and receipts before switching. Never blindly replay pending work. On startup failure inspect service health, address conflicts, secret consistency and volume ownership. Preserve volumes and use the previous compatible image tag and profiles for rollback.

## Kubernetes and Terraform

The [chart](../../infrastructure/helm/reconcileai/Chart.yaml) runs the four-service baseline with locally loaded images. Kafka, AI and monitoring are optional Compose overlays. Use one dedicated namespace per development stack, the default storage class, loopback port forwards and a disposable local cluster. PostgreSQL and Keycloak claims survive application upgrades. Never target a shared cluster. Before any deployment confirm authorization, active context and schema compatibility.

```sh
helm lint --strict infrastructure/helm/reconcileai
helm template reconcileai infrastructure/helm/reconcileai
terraform -chdir=infrastructure/terraform fmt -check
terraform -chdir=infrastructure/terraform init -backend=false
terraform -chdir=infrastructure/terraform validate
```

For an approved rehearsal use the [workflow](../../.github/workflows/rehearsal.yml) as the exact Linux recipe. Build both images with the same immutable tag, load them into kind-reconcileai, and create namespace reconcileai with Secret reconcile-db containing key password and ConfigMap reconcile-realm containing reconcile-realm.json. Use Helm **or** Terraform to manage the release. Never run both against the same release. For Terraform, set TF_VAR_tag to the loaded image tag, initialize normally, review the plan and apply only with authorization. The module accepts only local development context names. Independently inspect the cluster endpoint, since context names can be changed. Credentials stay outside Helm values and Terraform variables.

Verify pod readiness, OIDC discovery, a 401 for the unauthenticated list and a browser smoke with loopback forwards for web 18761, API 18760 and identity 18762 to 8080. With Helm, inspect history and roll back to the last compatible revision. With Terraform, restore the earlier chart and tag, review the plan and reapply. Run the same checks again. Do not remove storage to undo an upgrade.

## Delivery boundaries

[Integration CI](../../.github/workflows/integration.yml) checks manifests, builds containers, checks observability configurations and runs the baseline browser workflow on a disposable Linux runner. [Manual CD](../../.github/workflows/rehearsal.yml) requires main and an explicit approval input. It reruns integration checks and installs the baseline into a temporary kind cluster on the runner. It exposes no public URL, stores no cloud credentials and does not create a persistent deployment.

On the development machine, Compose configuration checks, workflow static analysis, Helm lint/render and Terraform validate do not require running containers. Actual runtime health, hosted checks and startup/rollback in Kubernetes require separate execution.
