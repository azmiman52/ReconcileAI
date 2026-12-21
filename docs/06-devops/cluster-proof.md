# Disposable web rollout and sync

Use PowerShell 7.4+ with local Docker Desktop Linux containers, kind 0.29.0, kubectl and Helm 3.18.6. This rehearsal isolates the stateless web chart in a fresh kind cluster. It never upgrades a ledger or publishes images. No other cluster should share the kubeconfig. Stop if the name or file is already in use.

Download and review the upstream [Metrics Server v0.8.0](https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.8.0/components.yaml) and [Argo CD Core v3.2.6](https://raw.githubusercontent.com/argoproj/argo-cd/v3.2.6/manifests/core-install.yaml) manifests under the ignored paths below. Argo CD Core requires cluster permissions. Install only in this disposable, single-purpose cluster.

```powershell
$env:KUBECONFIG="$PWD/.local/cluster3-kubeconfig"
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if ((Test-Path $env:KUBECONFIG) -or ('rai-c3proof' -in (kind get clusters))) { throw 'Already exists' }
foreach ($rev in '50ea994','cae61e0') {
    git archive --format=tar $rev apps/web infrastructure/docker/web.Dockerfile |
        docker build -t "reconcile-web:cluster3-$rev" -f infrastructure/docker/web.Dockerfile -
}
kind create cluster --name rai-c3proof --wait 180s
try {
    foreach ($img in 'reconcile-web:cluster3-50ea994','reconcile-web:cluster3-cae61e0','node:22-alpine') {
        docker image save --platform linux/amd64 $img |
            docker exec -i rai-c3proof-control-plane ctr -n k8s.io images import --platform linux/amd64 -
    }
    ./tests/cluster/metrics.ps1 .local/verify-metrics.yaml
    ./tests/cluster/web.ps1 cluster3-50ea994 cluster3-cae61e0
    kubectl create namespace argocd
    kubectl -n argocd apply --server-side -f .local/cluster3-argo.yaml
    kubectl -n argocd rollout status statefulset/argocd-application-controller --timeout=300s
    ./tests/cluster/git.ps1
    ./tests/cluster/sync.ps1 cluster3-cae61e0
} finally {
    kind delete cluster --name rai-c3proof
}
```

The script checks distinct runtime image IDs, HTTP 200 responses and restoration of the exact prior image. For CPU scaling it first requires two ready pods with utilization below target, then demands at least three ready pods during concurrent GET requests. Inspect the reported HPA events and count of failed requests. This is a functional scaling check on synthetic traffic.

The Git source contains only the chart copied into the cluster. The local daemon permits anonymous reads to pods inside this temporary cluster. The restricted project allows a Deployment and Service in one namespace. A single manual sync must land on the exact temporary revision and return healthy status and HTTP 200. No remote registry credentials or external Git repository are used.

## Local evidence

On the resumed Docker Desktop cluster (Kubernetes 1.33.1), the original lightweight Git image lacked the daemon. The replacement uses the same Argo CD 3.2.6 image as the repository server. Core also lacked its signing key. The script initializes that field in the disposable cluster when absent and restarts the controller before sync.

Argo CD reported Succeeded, Synced and Healthy for in-cluster chart revision `f53452fbcec28302fba46cb7c908feab01f3b287`. The web deployment returned HTTP 200 using the existing `verify-cae61e0` image. The commit belongs to the temporary chart repository. This run did not connect to GitHub or GHCR.

Helm upgraded the frontend from `50ea994` (runtime digest prefix `d97846933547`) to `cae61e0` (`0245872a2a9d`) and restored the exact previous image ID on rollback. Each returned HTTP 200. Only the frontend changed versions. API and database migration rollback remain separate checks.

The initial scale check read an empty metrics list before the first sample. After changing the script to wait for the CPU sample, the scale phase resumed against the same release. Two ready replicas at 26% CPU utilization reached five ready replicas at 333% of requested CPU. The HPA recorded SuccessfulRescale for CPU above target. Twenty concurrent readers completed 21,742 successful requests and zero failures in 120 seconds. This measures a local web page under synthetic traffic. No API throughput or scale-down claim follows from it.
