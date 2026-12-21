import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const daemon = process.platform === 'win32' ? 'npipe:////./pipe/docker_engine' : 'unix:///var/run/docker.sock';
const script = readFileSync(new URL('../../infrastructure/recovery/rehearse.sh',import.meta.url),'utf8').replaceAll('\r\n','\n');
const name = 'rai-pg-' + randomUUID();
const run = spawnSync('docker',['--host',daemon,'run','--rm','--pull=never','--network=none',
  '--name',name,'--user','postgres','-i','postgres:17','timeout','180','bash','-seu'],
  {input:script,stdio:['pipe','inherit','inherit']});
if (run.status !== 0) throw run.error || Error('PostgreSQL rehearsal failed');
