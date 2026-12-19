// Only the local Docker daemon and the ReconcileAI Compose db are eligible.
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,openSync,closeSync,readSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const daemon=process.platform==='win32'?'npipe:////./pipe/docker_engine':'unix:///var/run/docker.sock';
const directory=resolve('.local/recovery');
function docker(args,streams=['ignore','pipe','inherit']) {
  const r=spawnSync('docker',['--host',daemon,...args],{stdio:streams,encoding:'utf8'});
  if (r.status!==0) throw Error('Local Compose recovery command failed');
  return r.stdout?.trim();
}
function digest(file) {
  const hash=createHash('sha256'),buffer=Buffer.alloc(65536);
  const fd=openSync(file,'r');
  try {
    for(let n;(n=readSync(fd,buffer,0,buffer.length,null))>0;) hash.update(buffer.subarray(0,n));
  } finally { closeSync(fd); }
  return hash.digest('hex');
}
export function validate(file,expected) {
  if(statSync(file).size<5 || !/^[a-f0-9]{64}$/.test(expected) || digest(file)!==expected)
    throw Error('Backup checksum mismatch');
}
export function recovery(action,id,run=docker) {
  if (!['backup','restore'].includes(action) || !/^[a-f0-9]{32}$/.test(id)) throw Error('Expected backup ID');
  const project=process.env.COMPOSE_PROJECT_NAME || 'reconcileai-v2';
  if(!['reconcileai-v2','reconcileai-ci','reconcileai'].includes(project)) throw Error('Unexpected Compose project');
  const file=resolve(directory,id+'.dump');
  const target='recovery_'+id;
  if(action==='restore') validate(file,readFileSync(file+'.sha256','utf8').trim());
  const db=run(['ps','-q','--filter','label=com.docker.compose.project='+project,'--filter','label=com.docker.compose.service=db']);
  if(!/^[a-f0-9]{12}$/.test(db)) throw Error('Expected exactly one local demo database');
  const exec=(...args)=>run(['exec',db,...args]);
  if(action==='backup'){
    mkdirSync(directory,{recursive:true,mode:0o700});
    const fd=openSync(file,'wx',0o600);
    try { run(['exec',db,'pg_dump','-U','reconcile','-d','reconcile','-Fc','--no-owner'],['ignore',fd,'inherit']); }
    finally {closeSync(fd);}
    const checksum=digest(file);
    validate(file,checksum);
    writeFileSync(file+'.sha256',checksum,{flag:'wx',mode:0o600});
    return id;
  }
  // Never restore into an existing database. A failed restore is retained for inspection.
  exec('createdb','-U','reconcile',target);
  const fd=openSync(file,'r');
  try {
    run(['exec','-i',db,'pg_restore','-U','reconcile','-d',target,'--single-transaction','--exit-on-error','--no-owner','--no-acl'],[fd,'ignore','inherit']);
  } finally {closeSync(fd);}
  const result=exec('psql','-XAt','-U','reconcile','-d',target,'-v','ON_ERROR_STOP=1','-c',`
    SELECT count(*) FROM reconciliation r WHERE
    (SELECT count(*) FROM result_group g WHERE g.org=r.org AND g.run_id=r.id)<>r.total
    OR (SELECT count(*) FROM result_group g WHERE g.org=r.org AND g.run_id=r.id AND classification='MATCHED')<>r.matched
    OR NOT EXISTS (SELECT 1 FROM delivery d WHERE d.org=r.org AND d.run_id=r.id)
    OR (SELECT sum(expected) FROM result_group g WHERE g.org=r.org AND g.run_id=r.id) IS DISTINCT FROM r.expected
    OR (SELECT sum(received) FROM result_group g WHERE g.org=r.org AND g.run_id=r.id) IS DISTINCT FROM r.received`);
  if(result!=='0') throw Error('Restored ledger invariants failed');
  return target;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [action,id,...extra]=process.argv.slice(2);
  if(extra.length || (action==='backup' && id)) throw Error('Use backup or restore BACKUP_ID');
  console.log(recovery(action,action==='backup'?randomUUID().replaceAll('-',''):id));
}
