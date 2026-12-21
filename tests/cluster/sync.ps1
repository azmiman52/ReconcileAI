param([Parameter(Mandatory)][ValidatePattern('^[a-z0-9.-]+$')][string]$Tag)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if ((kubectl config current-context) -ne 'kind-rai-c3proof') { throw 'Expected isolated proof cluster' }
# Core has no API server to initialize the signing key on a fresh cluster.
$keys=kubectl -n argocd get secret argocd-secret -o 'go-template={{range $k,$v := .data}}{{$k}} {{end}}'
if ('server.secretkey' -notin ($keys -split ' ')) {
    $key=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    @{apiVersion='v1';kind='Secret';metadata=@{name='argocd-secret'};data=@{'server.secretkey'=$key}} |
        ConvertTo-Json | kubectl -n argocd apply --server-side --field-manager=local-proof -f -
    kubectl -n argocd rollout restart statefulset/argocd-application-controller
    kubectl -n argocd rollout status statefulset/argocd-application-controller --timeout=240s
}
$revision=kubectl -n git-proof exec chart -- git -C /tmp/chart.git rev-parse HEAD
if ($revision -notmatch '^[a-f0-9]{40}$') { throw 'Missing Git revision' }
$url='git://chart.git-proof.svc.cluster.local/chart.git'
@"
apiVersion: argoproj.io/v1alpha1
kind: AppProject
metadata:
  name: proof
  namespace: argocd
spec:
  sourceRepos: ["$url"]
  destinations:
    - server: https://kubernetes.default.svc
      namespace: git-proof
  namespaceResourceWhitelist:
    - {group: apps, kind: Deployment}
    - {group: "", kind: Service}
---
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: proof
  namespace: argocd
spec:
  project: proof
  source:
    repoURL: $url
    targetRevision: "$revision"
    path: reconcileai
    helm:
      values: |
        tag: "$Tag"
        services:
          api: null
          db: null
          identity: null
  destination:
    server: https://kubernetes.default.svc
    namespace: git-proof
operation:
  sync:
    revision: "$revision"
    prune: false
"@ | kubectl create -f -
for ($i=0;$i -lt 60;$i++){
    $s=(kubectl -n argocd get application proof -o json|ConvertFrom-Json).status
    if($s.operationState.phase -in 'Failed','Error'){throw $s.operationState.message}
    if($s.sync.status -eq 'Synced' -and $s.sync.revision -eq $revision -and $s.health.status -eq 'Healthy' -and $s.operationState.phase -eq 'Succeeded'){
        kubectl -n git-proof rollout status deployment/web --timeout=120s
        kubectl -n git-proof exec deployment/web -- node -e "fetch('http://127.0.0.1:18761/').then(r=>process.exit(r.status===200?0:1))"
        Write-Host "Synced healthy $revision web 200"
        return
    }
    Start-Sleep -Seconds 4
}
throw 'Sync was not healthy before timeout'
