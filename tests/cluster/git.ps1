# Publish only the chart to a temporary in-cluster, read-only Git daemon.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if ((kubectl config current-context) -ne 'kind-rai-c3proof') { throw 'Expected isolated proof cluster' }
kubectl create namespace git-proof --dry-run=client -o yaml | kubectl apply -f -
kubectl -n git-proof run chart --image=quay.io/argoproj/argocd:v3.2.6 --port=9418 --expose --command -- sh -ec 'until test -f /tmp/chart.git/ready; do sleep 2; done; exec git daemon --verbose --reuseaddr --base-path=/tmp --export-all /tmp/chart.git'
kubectl -n git-proof wait --for=condition=Ready pod/chart --timeout=180s
kubectl -n git-proof exec chart -- mkdir -p /tmp/chart.git
kubectl -n git-proof cp infrastructure/helm/reconcileai chart:/tmp/chart.git/reconcileai
kubectl -n git-proof exec chart -- sh -ec 'cd /tmp/chart.git; git init -b main; git add reconcileai; git -c user.name=proof -c user.email=proof@example.invalid commit -m chart; touch ready'
kubectl -n git-proof exec chart -- git -C /tmp/chart.git rev-parse HEAD
