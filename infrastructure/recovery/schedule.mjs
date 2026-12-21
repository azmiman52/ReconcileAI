import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {recovery} from './recover.mjs';

// Bound disk growth per invocation. Do not delete previous backups or retry a failed dump.
export async function schedule(args, backup = recovery, wait = delay, report = console.log) {
  const [minutes, copies] = args.map(Number);
  if (args.length !== 2 || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440 ||
      !Number.isInteger(copies) || copies < 1 || copies > 31) {
    throw Error('Expected interval in minutes (1–1440) and number of copies (1–31)');
  }
  for (let i = 0; i < copies; i++) {
    if (i) await wait(minutes * 60000);
    const id = await backup('backup', randomUUID().replaceAll('-', ''));
    report(new Date().toISOString(), id);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await schedule(process.argv.slice(2));
}
