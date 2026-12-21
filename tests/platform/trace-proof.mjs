// Read only. Requires the operations profile, an import and an AI investigation.
// Use the local Grafana proxy with synthetic credentials or explicit loopback test ports.
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

const direct=process.argv.includes('--isolated');
const query=async (source,path)=>{
  const options={redirect:'error',signal:AbortSignal.timeout(8000)};
  let endpoint;
  if(direct){
    endpoint='http://127.0.0.1:'+(source==='traces'?19770:19769);
  }else{
    assert.ok(process.env.GRAFANA_PASSWORD,'Set GRAFANA_PASSWORD for the local Grafana proxy');
    options.headers={Authorization:'Basic '+Buffer.from('admin:'+process.env.GRAFANA_PASSWORD).toString('base64')};
    endpoint='http://127.0.0.1:18767/api/datasources/proxy/uid/'+(source==='traces'?'traces':'metrics');
  }
  const result=await fetch(endpoint+path,options);
  if(!result.ok)throw Error(source+' returned '+result.status);
  return result.json();
};
async function observed(service){
  // Only aggregate evidence. Never print raw spans or identifiers.
  const selector='{ resource.service.name = "reconcile-api" } && { resource.service.name = "'+service+'" }';
  const response=await query('traces','/api/search?limit=10&q='+encodeURIComponent(selector));
  return (response.traces??[]).length;
}
async function metric(expression){
  const result=await query('prometheus','/api/v1/query?query='+encodeURIComponent(expression));
  return Number(result.data.result[0]?.value[1]??0);
}
for(let i=0;;i++){
  const ai=await observed('reconcile-ai');
  const worker=await observed('reconcile-worker');
  const ready=await metric('reconcile_ai_ready');
  const requests=await metric('sum(reconcile_ai_request_seconds_count)');
  if((ai && worker && ready===1 && requests>0)||i===18){
    console.log({ai,worker,ready,requests});
    assert.ok(ai && worker && ready===1 && requests>0,'Missing a shared trace or AI scrape');
    break;
  }
  await delay(5000);
}
