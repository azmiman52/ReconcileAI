// Disposable, local-only incident routing exercise. No email can leave this network.
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',timeout:120000}).trim();
const network='rai-mail-'+randomUUID();
const ids=[];
function start(name,...args){
  const id=docker('run','-d','--network',network,'--network-alias',name,...args);
  ids.push(id);
}
async function until(check){
  for(let i=0;i<60;i++){
    try{if(await check())return;}catch(e){if(!(e instanceof TypeError))throw e;}
    await delay(1000);
  }
  throw Error('No confirmation from local service');
}
if(process.argv.includes('--probe')){
  const inbox='http://mailpit:8025',alerts='http://alerts:9093';
  await until(async()=>(await fetch(alerts+'/-/ready')).ok);
  const startsAt=new Date(Date.now()-10000).toISOString();
  for(const state of ['firing','resolved']){
    const endsAt=new Date(Date.now()+(state==='firing'?180000:-1000)).toISOString();
    const response=await fetch(alerts+'/api/v2/alerts',{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify([{labels:{alertname:'SyntheticOutage',job:'test'},startsAt,endsAt}])});
    assert.ok(response.ok);
    await until(async()=>(await (await fetch(inbox+'/api/v1/messages')).json()).messages
      .some(m=>m.Subject==='['+state+'] SyntheticOutage' && m.To[0].Address==='oncall@example.invalid'));
    console.log('PASS synthetic '+state+' notification');
  }
}else{
  assert.match(docker('context','inspect','--format','{{.Endpoints.docker.Host}}'),/^(unix|npipe):\/\//);
  docker('network','create','--internal',network);
  try{
    start('mailpit','axllent/mailpit:v1.24.1');
    start('alerts','-v',resolve('observability/mailpit.yml')+':/config.yml:ro',
      'prom/alertmanager:v0.28.1','--config.file=/config.yml','--cluster.listen-address=');
    console.log(docker('run','--rm','--network',network,'-v',resolve('tests/platform/mailpit.mjs')+':/probe.mjs:ro',
      'node:22-bookworm-slim','node','/probe.mjs','--probe'));
  }finally{
    for(const id of ids.reverse())docker('rm','-f','-v',id);
    docker('network','rm',network);
  }
}
