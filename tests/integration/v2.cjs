// Synthetic loopback-only exercise. Run with the isolated v2 profile and model.
const { chromium }=require('playwright');
const {register,click,checkAccess}=require('./workspace.cjs');
const assert=require('node:assert/strict');
const adminRole='ANALYST';
const label=(p,s)=>p.getByLabel(s,{exact:true});
const text=(p,s)=>p.getByText(s,{exact:true});
const files=async p=>{
  for(const side of ['orders','settlements'])
    await p.locator('input[name='+side+']').setInputFiles('packages/test-data/'+side+'.csv');
};
(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL});
 let stage='login';
 try{
  const admin=await register(browser), analyst=await register(browser);
  admin.setDefaultTimeout(30000); analyst.setDefaultTimeout(30000);
  await label(admin,'Organization name').fill('Synthetic V2');
  await click(admin,'Create organization');
  await label(admin,'Member subject ID').fill(await analyst.locator('.identity code').innerText());
  await admin.locator('select[name=role]').selectOption(adminRole);
  await click(admin,'Save access');
  await admin.getByText('Make reviewer',{exact:true}).waitFor();
  await checkAccess(analyst,adminRole);
  await click(admin,'Open reconciliation');
  stage='terms';
  await click(admin,'Agreements');
  await label(admin,'Agreement ID').fill('STORE');
  await label(admin,'Start').fill('2026-12-01');
  await label(admin,'End').fill('2026-12-31');
  await click(admin,'Activate new terms');
  await admin.getByText(/Active · STORE v1/).waitFor();
  await click(analyst,'Open reconciliation');
  await files(analyst);
  stage='queued run';
  await click(analyst,'Schedule import and run');
  await analyst.getByText('Recent imports').waitFor();
  for(let i=0;i<15;i++){
    if(await analyst.getByText(/^DONE/).count()) break;
    await analyst.waitForTimeout(1000);
    await click(analyst,'Refresh jobs');
  }
  await analyst.getByText(/^DONE/).waitFor();
  await click(analyst,'Refresh runs');
  await label(analyst,'Order reference').fill('O2');
  const fresh=analyst.waitForResponse(r=>r.url().includes('q=O2') && r.request().method()==='GET');
  await click(analyst,'Search all pages');
  const response=await fresh;
  assert.equal((await response.json()).items.length,1);
  await click(analyst,'View O2');
  stage='grounded explanation';
  await click(analyst,'Investigate');
  await analyst.getByText(/Local model · smollm2/).waitFor();
  await analyst.getByText(/orders:3 · settlements:3 · STORE v1/).waitFor();
  await click(analyst,'Close case');
  await click(analyst,'Notifications');
  await analyst.getByText(/^RUN ·/).waitFor();
  await click(analyst,'Audit history');
  await label(analyst,'Target').fill('STORE');
  await click(analyst,'Search history');
  await analyst.getByRole('region',{name:'Audit events'}).getByText('AGREEMENT',{exact:true}).waitFor();
  console.log('PASS agreement, queued run, server filters, local LLM, citations and notifications');
  if(process.env.LOAD==='1'){
    stage='bounded concurrent dashboard reads';
    const url=new URL(response.url());
    assert.equal(url.origin,'http://localhost:18760');
    const headers={Authorization:await response.request().headerValue('authorization')};
    const times=[];
    for(let wave=0;wave<11;wave++) await Promise.all(Array.from({length:5},async()=>{
      const start=performance.now();
      const r=await analyst.request.get(url.href,{headers,maxRedirects:0});
      assert.equal(r.status(),200);
      const payload=await r.json();
      assert.equal(payload.total,5); assert.equal(payload.items.length,1);
      if(wave) times.push(performance.now()-start);
      await r.dispose();
    }));
    times.sort((a,b)=>a-b);
    console.log('PASS 5 concurrent reads × 10 waves, p50/p95 ms',times[24].toFixed(1),times[47].toFixed(1));
  }
  stage='FX, split payments, refunds and manual hints';
  await click(analyst,'Back to runs');
  await label(analyst,'Order reference').fill('');
  await click(analyst,'Search all pages');
  for (const side of ['orders','settlements'])
    await analyst.locator('input[name='+side+']').setInputFiles('packages/test-data/v2/'+side+'.csv');
  await click(analyst,'Import pair');
  await click(analyst,'Start run');
  await analyst.getByText('Reconciliation status · 7 groups',{exact:true}).waitFor();
  assert.equal(await analyst.locator('.legend b').first().innerText(),'2');
  await analyst.getByRole('row').filter({hasText:'Refund review'}).waitFor();
  await click(analyst,'View INV1234');
  await analyst.getByText(/manual review · INV1235/).waitFor();
  console.log('PASS v2 fixture, FX, installments, refunds and fuzzy suggestions');
 }catch(e){
  console.error('Failed stage',stage,e.name);
  for(const c of browser.contexts()) for(const page of c.pages())
    console.error(await page.locator('h1,h2,main [role=alert],main [role=status]').allTextContents());
  process.exitCode=1;
 }finally{await browser.close();}
})();
