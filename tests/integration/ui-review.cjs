// Loopback only. Requires the synthetic interactive demo and the v2 stack with local inference.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {click,register,checkAccess}=require('./workspace.cjs');
const fs=require('node:fs');
async function check(p,key) {
 await p.evaluate(()=>window.scrollTo(0,0)); const errors=[];
 for(const width of [1440,1024,812,768,390,375,320]){
  await p.setViewportSize({width,height:width===812?375:960});
  for (const scale of [100,125]){
   const result=await p.evaluate(scale=>{
    document.documentElement.style.fontSize=scale+'%';
    return [document.documentElement.scrollWidth, ...Array.from(document.querySelectorAll('dialog[open],.card,.board>section,.resultRows,main,.dashboard,.head,.money,.balances,.progress,.sources,.brand')).filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className)];
   },scale);
   if(result[0]>width||result.length>1)errors.push([key,width,scale,...result])
   if(process.env.UI_SCREENSHOTS==="1" && scale===100 && [1440,375].includes(width))await p.screenshot({path:'.local/view-'+key+'-'+width+'.png'});
  }
 }
 assert.deepEqual(errors,[]);console.log("PASS",key);
 await p.evaluate(()=>document.documentElement.style.fontSize='100%');await p.setViewportSize({width:1440,height:960});
}
(async()=>{const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL});try{
const p=await b.newPage({reducedMotion:'reduce'});p.setDefaultTimeout(6500);
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto('http://127.0.0.1:18777/');await p.waitForSelector('h1');
await check(p,'demo');await click(p,'View O2');await click(p,'Investigate');await check(p,'finding');
for(let i=0;i<8;i++){
 await p.keyboard.press('Tab');
 assert.ok(await p.evaluate(()=>!document.hasFocus() || !!document.activeElement.closest('dialog')));
}
await p.keyboard.press('Escape');await p.waitForSelector('dialog',{state:'hidden'});
assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('aria-label')),'View O2');
await click(p,'Use light mode');await click(p,'Activity');await click(p,'View case');await click(p,'Reviewer');
await check(p,'reviewer');await click(p,'Close case');await check(p,'history');
assert.deepEqual(errors,[]);
await p.goto("http://localhost:18761/");await p.getByText('Create account').waitFor();await check(p,'welcome');
const owner=await register(b),a=await register(b),r=await register(b);
for(const page of [owner,a,r]){page.setDefaultTimeout(16000);page.on('pageerror',e=>errors.push(e.message));await page.emulateMedia({reducedMotion:'reduce'});}
await owner.getByLabel('Organization name').fill('Demo Store');await click(owner,'Create organization');
for(const [member,role] of [[a,'ANALYST'],[r,'REVIEWER']]){
 await owner.getByLabel('Member subject ID').fill(await member.locator('.identity code').innerText());
 await owner.locator('select[name=role]').selectOption(role);
 await click(owner,'Save access');await owner.locator('fieldset:not([disabled])').waitFor();
 await checkAccess(member,role);
}
await check(owner,'access');
await click(a,'Open reconciliation');
for(const side of ['orders','settlements']) await a.locator('input[name='+side+']').setInputFiles('packages/test-data/v2/'+side+'.csv');
await click(a,'Schedule import and run');await a.getByText('Recent imports').waitFor();
for(let i=0;i<14;i++){if(await a.getByText(/^DONE/).count())break;await a.waitForTimeout(800);await click(a,'Refresh jobs')}
await a.getByText(/^DONE/).waitFor();await click(a,'Refresh runs');await a.getByText('View FEE1').waitFor();
assert.deepEqual(await a.locator('.legend b').allTextContents(),['2','0','5']);
await check(a,'runs');await click(a,'View FEE1');await a.getByText('Case FEE1').waitFor();
await a.keyboard.press('Escape');await a.waitForSelector('dialog',{state:'hidden'});
// The native dialog closes before its queued close event restores focus.
await a.waitForFunction(()=>document.activeElement?.matches('button') &&
  document.activeElement.textContent==='View FEE1',null,{timeout:1500});
await click(a,'View FEE1');await click(a,'Investigate');await a.getByText(/Local model · smollm2/).waitFor();
await check(a,'realAI');await a.mouse.click(30,150);await a.waitForSelector('dialog',{state:'hidden'});
await click(r,'Open reconciliation');await click(r,'View FEE1');await r.getByLabel("Reason").fill('Synthetic agreement verified');await r.getByLabel('DEMO-1 §4.2').check();await click(r,'Approve');
await r.getByText(/RESOLVED · Version/).waitFor();await click(r,'Close case');
await click(a,'Refresh runs');await a.locator('.resultRows').getByText('Resolved',{exact:true}).waitFor();
assert.deepEqual(await a.locator('.legend b').allTextContents(),['2','1','4']);
const pending=a.waitForEvent('download');await click(a,'Export CSV');
assert.match(fs.readFileSync(await(await pending).path(),'utf8'),/FEE1,.*RESOLVED/);
await click(a,'Notifications');await a.getByText(/^APPROVE ·/).waitFor();
await click(a,'Use light mode');await click(a,'Audit history');await a.getByRole('region',{name:'Audit events'}).getByText('APPROVE',{exact:true}).waitFor();
await check(a,'audit');assert.deepEqual(errors,[]);console.log('PASS FEE1, keyboard, audit, notifications, CSV');
}finally{await b.close()}})()
