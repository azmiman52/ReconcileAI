import test from 'node:test';
import assert from 'node:assert/strict';
import {schedule} from '../../infrastructure/recovery/schedule.mjs';

test('bounded schedule waits after each successful backup and uses distinct IDs', async () => {
  const calls = [], ids = new Set();
  await schedule(['60','3'], async (action,id) => {
    calls.push(action);
    assert.match(id,/^[0-9a-f]{32}$/);
    return id;
  }, ms => calls.push(ms), (_,id) => ids.add(id));
  assert.deepEqual(calls,['backup',3600000,'backup',3600000,'backup']);
  assert.equal(ids.size,3);
});

test('invalid schedule cannot start a backup', async () => {
  for (const args of [[],['0','2'],['1441','1'],['1','32'],['1','1.5'],['1','1','1']]) {
    await assert.rejects(schedule(args,assert.fail), /Expected interval/);
  }
});

test('backup failure stops the schedule without a success record', async () => {
  await assert.rejects(schedule(['1','2'], () => { throw Error('dump failed'); },
    assert.fail, assert.fail), /dump failed/);
});
