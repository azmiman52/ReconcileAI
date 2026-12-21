import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeSync,writeFileSync,unlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {recovery} from '../../infrastructure/recovery/recover.mjs';
test('local telemetry routes, redaction and alert endpoints agree',()=>{
  const read=path=>readFileSync(path,'utf8');
  const compose=read('infrastructure/docker/telemetry.yml');
  const collector=read('observability/collector.yml');
  const grafana=read('observability/grafana/provisioning/datasources/sources.yml');
  for(const service of ['logs','traces','alerts']) assert.ok(compose.includes('  '+service+':'));
  for(const address of ['traces:4317','logs:3100/otlp','set(body, "Application event")','set(status.message, "")'])
    assert.ok(collector.includes(address));
  for(const address of ['traces:3200','logs:3100']) assert.ok(grafana.includes(address));
  assert.match(read('observability/prometheus/prometheus.yml'),/alerts:9093/);
  assert.match(compose,/127\.0\.0\.1:18768:9093/);
  assert.doesNotMatch(read('observability/alertmanager.yml'),/_configs:/);
});
const chart='infrastructure/helm/reconcileai';
const exe='.local/platform/windows-amd64/helm.exe';
const helm=existsSync(exe)?exe:'helm';
const run=(cmd,args,input)=>spawnSync(cmd,args,{input,encoding:'utf8'});
function candidate(char) {
  const r=run(process.execPath,['infrastructure/gitops/release.mjs',char.repeat(40),'sha256:'+char.repeat(64),'sha256:'+'c'.repeat(64)]);
  assert.equal(r.status,0,r.stderr);
  return JSON.parse(r.stdout);
}
const render=(v)=>run(helm,['template','reconcileai',chart,'-f','-'],JSON.stringify(v));
test('GitOps values must be the inert first release or a complete reviewed digest pair',()=>{
  const values=JSON.parse(readFileSync(chart+'/release.json','utf8'));
  if(values.revision==='unreleased'){
    assert.deepEqual(values,{revision:'unreleased',digests:{}});
    assert.notEqual(render({...values,registryMode:true}).status,0);
    return;
  }
  const {api,web}=values.digests;
  const result=run(process.execPath,['infrastructure/gitops/release.mjs',values.revision,api,web]);
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(values,JSON.parse(result.stdout));
  const plan=render({...values,registryMode:true});
  assert.equal(plan.status,0,plan.stderr);
  for(const [key,digest] of Object.entries(values.digests)) assert.ok(plan.stdout.includes('/'+key+'@'+digest));
});
test('local profile remains offline and single replica',()=>{
  const r=render({});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout.match(/imagePullPolicy: Never/g)?.length,2);
  assert.doesNotMatch(r.stdout,/HorizontalPodAutoscaler|ghcr.io/);
});
test('registry refuses unpublished or mutable images',()=>{
  for(const v of [{},{revision:'a'.repeat(40),digests:{api:'latest',web:'latest'}}])
    assert.notEqual(render({...v,registryMode:true}).status,0);
  const bad=run(process.execPath,['infrastructure/gitops/release.mjs','main','latest','latest']);
  assert.notEqual(bad.status,0);
});
test('render A to B to A and check scaling only applies to API and web',()=>{
  function plan(c) {
    const r=render({...candidate(c),registryMode:true,autoscale:true});
    assert.equal(r.status,0,r.stderr);
    assert.match(r.stdout,/ghcr.io\/azmiman52\/reconcileai\/api@sha256:/);
    assert.equal(r.stdout.match(/kind: HorizontalPodAutoscaler/g)?.length,2);
    assert.equal(r.stdout.match(/kind: PodDisruptionBudget/g)?.length,2);
    assert.equal(r.stdout.match(/replicas: 1/g)?.length,2);
    return r.stdout;
  }
  const baseline=plan('a');
  assert.notEqual(baseline,plan('b'));
  assert.equal(baseline,plan('a'));
});
test('reject unsafe restore identifiers before invoking Docker',()=>{
  for(const id of ['reconcile','../demo','',null]) assert.throws(()=>recovery('restore',id,()=>assert.fail()),/backup ID/);
});
test('simulate fresh restore, fail closed if creation fails and reject changed archive',()=>{
  const id=randomUUID().replaceAll('-',''),file='.local/recovery/'+id+'.dump';
  let created=false,restores=0;
  const mock=(args,streams)=>{
    if(args[0]==='ps') return '0123456789ab';
    if(args.includes('pg_dump')) return writeSync(streams[1],'PGDMP synthetic');
    if(args.includes('createdb')){
      if(created) throw Error('exists');
      assert.equal(args.at(-1),'recovery_'+id); created=true; return;
    }
    if(args.includes('pg_restore')){
      assert.equal(args[args.indexOf('-d')+1],'recovery_'+id);
      assert.ok(created && args.includes('--single-transaction')); restores++; return;
    }
    assert.ok(args.includes('psql')); return '0';
  };
  try {
    recovery('backup',id,mock);
    assert.equal(recovery('restore',id,mock),'recovery_'+id);
    assert.throws(()=>recovery('restore',id,mock),/exists/);
    assert.equal(restores,1);
    writeFileSync(file,'changed');
    assert.throws(()=>recovery('restore',id,()=>assert.fail()),/checksum/);
  } finally {for(const f of [file,file+'.sha256']) if(existsSync(f)) unlinkSync(f);}
});
