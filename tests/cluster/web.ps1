# PowerShell 7, disposable kind only. Both versions must already be loaded.
param([Parameter(Mandatory)][string]$Previous,[Parameter(Mandatory)][string]$Candidate)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if ((kubectl config current-context) -ne 'kind-rai-c3proof') { throw 'Expected isolated proof cluster' }
if ($Previous -eq $Candidate) { throw 'Use distinct tags' }
$ns='web-proof'
function Assert-WebImage($tag) {
    kubectl -n $ns rollout status deployment/web --timeout=180s | Out-Host
    $pod=(kubectl -n $ns get pods -l app=web -o json | ConvertFrom-Json).items |
        Where-Object { !$_.metadata.deletionTimestamp -and $_.status.containerStatuses[0].ready } | Select-Object -First 1
    if (!$pod -or $pod.spec.containers[0].image -ne "reconcile-web:$tag") { throw "Unexpected image at $tag" }
    kubectl -n $ns exec $pod.metadata.name -- node -e "fetch('http://127.0.0.1:18761/').then(r=>process.exit(r.status===200?0:1))"
    $id=$pod.status.containerStatuses[0].imageID
    if (!$id) { throw 'Runtime image ID missing' }
    Write-Host "Web 200 $tag $id"
    return $id
}
kubectl create namespace $ns
$chart='infrastructure/helm/reconcileai'
$subset='services.api=null,services.db=null,services.identity=null'
helm install probe $chart -n $ns --set $subset --set-string "tag=$Previous" --wait
$before=Assert-WebImage $Previous
helm upgrade probe $chart -n $ns --set $subset --set-string "tag=$Candidate" --wait
if ((Assert-WebImage $Candidate) -eq $before) { throw 'Versions resolved to the same image' }
helm rollback probe 1 -n $ns --wait
if ((Assert-WebImage $Previous) -ne $before) { throw 'Previous image was not restored' }
helm upgrade probe $chart -n $ns --set "$subset,autoscale=true" --set-string "tag=$Candidate" --wait
$null=Assert-WebImage $Candidate
function Wait-Scale($minimum) {
    for($i=0;$i -lt 35;$i++) {
        $hpa=(kubectl -n $ns get hpa web -o json | ConvertFrom-Json)
        $cpu=$hpa.status.currentMetrics | Where-Object { $_.resource.name -eq 'cpu' } |
            ForEach-Object { $_.resource.current.averageUtilization }
        $ready=(kubectl -n $ns get deployment web -o json | ConvertFrom-Json).status.readyReplicas
        Write-Host "CPU $cpu% Ready $ready Desired $($hpa.status.desiredReplicas)"
        if ($null -ne $cpu -and $ready -ge $minimum -and $hpa.status.desiredReplicas -ge $minimum) {
            if ($minimum -gt 2 -or ($ready -eq 2 -and $cpu -lt 70)) { return }
        }
        Start-Sleep -Seconds 5
    }
    throw "No ready scale of $minimum with CPU metrics"
}
Wait-Scale 2
$load=@'
const stop=Date.now()+120000;
let ok=0,bad=0;
async function read(){
  while(Date.now()<stop){
    try {
      const r=await fetch("http://web:18761/",{signal:AbortSignal.timeout(5000)});
      await r.arrayBuffer();
      if(r.status===200)ok++;else bad++;
    } catch {bad++}
  }
}
Promise.all(Array.from({length:20},read)).then(()=>{console.log({ok,bad});if(!ok)process.exitCode=1});
'@
kubectl -n $ns run readers --image=node:22-alpine --image-pull-policy=Never --restart=Never --command -- node -e $load
Wait-Scale 3
kubectl -n $ns get events --field-selector involvedObject.kind=HorizontalPodAutoscaler
kubectl -n $ns wait pod/readers --for=jsonpath='{.status.phase}'=Succeeded --timeout=180s
kubectl -n $ns logs readers
