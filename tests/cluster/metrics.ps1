param([Parameter(Mandatory)][string]$Manifest)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if ((kubectl config current-context) -ne 'kind-rai-c3proof') { throw 'Expected isolated proof cluster' }
$node='rai-c3proof-control-plane'
$cert=docker exec $node cat /var/lib/kubelet/pki/kubelet.crt
if ($cert[0] -ne '-----BEGIN CERTIFICATE-----') { throw 'Missing kubelet certificate' }
kubectl -n kube-system create configmap proof-ca --from-literal="ca.crt=$($cert -join [char]10)"
kubectl apply -f $Manifest
$patch=@'
{
  "spec":{"template":{"spec":{
    "volumes":[{"name":"proof-ca","configMap":{"name":"proof-ca"}}],
    "containers":[{"name":"metrics-server",
      "volumeMounts":[{"name":"proof-ca","mountPath":"/proof","readOnly":true}],
      "args":["--cert-dir=/tmp","--secure-port=10250","--kubelet-preferred-address-types=Hostname","--kubelet-use-node-status-port","--metric-resolution=15s","--kubelet-certificate-authority=/proof/ca.crt"]
    }]
  }}}
}
'@
kubectl -n kube-system patch deployment metrics-server --patch $patch
kubectl -n kube-system rollout status deployment/metrics-server --timeout=240s
kubectl wait --for=condition=Available apiservice/v1beta1.metrics.k8s.io --timeout=180s
for ($i=0;$i -lt 12;$i++) {
    try { kubectl top nodes; return }
    catch { if ($i -eq 11) { throw }; Start-Sleep -Seconds 5 }
}
