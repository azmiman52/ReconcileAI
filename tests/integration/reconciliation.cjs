const { chromium } = require('playwright');
const { register,click,checkAccess } = require('./workspace.cjs');
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const button=(p,name)=>p.getByRole('button',{name,exact:true});
async function grant(admin,member,role) {
  const subject=await member.locator('.identity code').innerText();
  await admin.getByLabel('Member subject ID').fill(subject);
  await admin.locator('select[name=role]').selectOption(role);
  await click(admin,'Save access');
  await admin.locator('fieldset:not([disabled])').waitFor();
  await checkAccess(member,role);
}
async function snapshot(p, state) {
  const pending=p.waitForEvent('download');
  await click(p,'Export CSV');
  const csv=await readFile(await (await pending).path(),'utf8');
  const lines=csv.trim().split(/\r?\n/);
  assert.equal(lines.length,6);
  assert.ok(lines[2].includes('AMOUNT_MISMATCH') && lines[2].includes(state));
  assert.ok(lines[4].includes('S3|S4'));
}
(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL});
 try {
  const owner=await register(browser);
  await owner.getByLabel('Organization name').fill('Reconciliation Demo');
  await click(owner,'Create organization');
  await owner.getByLabel('Member subject ID').waitFor();
  const analyst=await register(browser), reviewer=await register(browser);
  await grant(owner,analyst,'ANALYST');
  await grant(owner,reviewer,'REVIEWER');
  await click(analyst,'Open reconciliation');
  await analyst.getByText(/No runs yet/).waitFor();
  for(const side of ['orders','settlements'])
    await analyst.locator('input[name='+side+']').setInputFiles('packages/test-data/'+side+'.csv');
  await click(analyst,'Import pair');
  await click(analyst,'Start run');
  await snapshot(analyst,'OPEN');
  await click(analyst,'View O2');
  await click(analyst,'Investigate');
  const offline=process.env.PROBE==='offline';
  await analyst.getByText(offline?/Investigation unavailable/:/Possible fee of/).first().waitFor();
  const expectedEngine=process.env.PROBE==='rag'?/Local model · smollm2/:
    (process.env.PROBE||'rules')==='rules'?/^Local rules$/:/Local clause classifier/;
  await analyst.getByText(expectedEngine).first().waitFor();
  assert.equal(await button(analyst,'Approve').count(),0);
  await click(reviewer,'Open reconciliation');
  await click(reviewer,'View O2');
  assert.equal(await button(reviewer,'Import pair').count(),0);
  await reviewer.getByLabel('Reason').fill('Need fee evidence');
  await click(reviewer,'Reject');
  await reviewer.getByText('Need fee evidence',{exact:true}).waitFor();
  await reviewer.getByLabel('Reason').fill('Verified against the December terms');
  if (!offline) await reviewer.getByLabel('DEMO-1 §4.2').check();
  await click(reviewer,'Approve');
  await reviewer.getByText(/RESOLVED · Version 3/i).waitFor();
  await click(reviewer,'Close case');
  await snapshot(reviewer,'RESOLVED');
  await click(owner,'Open reconciliation');
  await click(owner,'View O2');
  await owner.getByText('Verified against the December terms',{exact:true}).waitFor();
  assert.equal(await button(owner,'Approve').count(),0);
  await click(owner,'Close case');
  await click(owner,'Audit history');
  const log=owner.getByRole('region',{name:'Audit events'});
  await log.getByText('APPROVE',{exact:true}).waitFor();
  const text=await log.innerText();
  for(const action of ['IMPORT','RUN','INVESTIGATE','REJECT','APPROVE','EXPORT','MEMBERSHIP']) assert.ok(text.includes(action),action);
  await click(analyst,'Close case');
  if (process.env.MEASURE==='1') {
    await click(owner,'Back to runs');
    const times=[];
    for(let i=-3;i<30;i++){
      const response=owner.waitForResponse(r=>r.url().includes('/groups') && r.request().method()==='GET');
      const start=performance.now();
      await click(owner,'Refresh runs');
      const group=await (await response).json();
      times.push(performance.now()-start);
      assert.equal(group.matched,1);
      assert.equal(group.open,3);
      assert.equal(group.total,5);
      assert.equal(group.differenceIdr,'-15000');
    }
    const sorted=times.slice(3).sort((a,b)=>a-b);
    console.log('Refresh click to groups response ms n=30',sorted[14].toFixed(1),sorted[28].toFixed(1));
    for(const adjustment of [0,1]){
      let orders="order_id,amount_idr,date\n";
      for(let j=0;j<10000;j++) orders+='O'+j+','+(999999999999-(j===0?adjustment:0))+',2026-12-01\n';
      await analyst.locator('input[name=orders]').setInputFiles({
        name:'orders.csv',mimeType:'text/csv',buffer:Buffer.from(orders)
      });
      await analyst.locator('input[name=settlements]').setInputFiles('packages/test-data/settlements.csv');
      await click(analyst,'Import pair');
      await click(analyst,'Start run');
      const expected=9999999999990000n-BigInt(adjustment);
      await analyst.getByText('Rp'+expected.toLocaleString('en-US'),{exact:true}).waitFor({timeout:60000});
      console.log('PASS dashboard expected IDR '+expected);
    }
  }
  console.log('PASS three authenticated roles, upload, run, evidence, rejection, approval, exports, audit');
 } catch(error) {
  for(const ctx of browser.contexts()) for(const page of ctx.pages())
    console.error(await page.locator('h1,h2,main [role=alert],main [role=status]').allTextContents());
  console.error(error.message.split('\n').slice(0,5).join('\n'));
  process.exitCode=1;
 } finally {await browser.close();}
})();
