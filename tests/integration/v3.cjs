// Synthetic local stack only. The tests exercise the real API, identity and offline AI.
const {chromium}=require("playwright");
const {register,click,checkAccess}=require("./workspace.cjs");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const file=(name,text)=>({name,mimeType:"text/csv",buffer:Buffer.from(text)});
const csv=side=>fs.readFileSync("packages/test-data/v2/"+side+".csv","utf8").trim()+"\n";
(async()=>{
 const preview=process.argv.includes("--preview");
 const browser=await chromium.launch({headless:!preview,channel:process.env.BROWSER_CHANNEL});
 let stage="sign-in";
 try {
  const admin=await register(browser),a=await register(browser);
  for(const p of [a,admin]) p.setDefaultTimeout(24000);
  await admin.getByLabel("Organization name").fill("Synthetic report review");
  await click(admin,"Create organization");
  await admin.getByLabel("Member subject ID").fill(await a.locator(".identity code").innerText());
  await admin.locator("select[name=role]").selectOption("ANALYST");
  await click(admin,"Save access");
  await admin.getByText("Make reviewer",{exact:true}).waitFor();
  await checkAccess(a,"ANALYST");
  await click(a,"Open reconciliation");
  stage="scan preview";
  await a.getByText("Review a scanned page").click();
  const draft={format:"reconcile-scan-v1",page:2,lines:["order_id,amount_idr,date","TEST42,2000000,2026-12-01"]};
  await a.getByLabel("OCR preview file").setInputFiles(file("draft.json",JSON.stringify(draft)));
  await a.getByLabel("I checked the rows").check();
  await click(a,"Use verified rows");
  assert.equal(await a.locator('input[name=orders]').evaluate(el=>el.files[0].name),"orders-page-2.csv");
  stage="chargeback";
  await a.locator('input[name=orders]').setInputFiles(file("orders.csv",csv("orders")+"CB1,100000,IDR,1,2026-12-01\n"));
  await a.locator('input[name=settlements]').setInputFiles(file("settlements.csv",csv("settlements")+"S10,CB1,100000,IDR,1,SALE,2026-12-01\nS11,CB1,20000,IDR,1,CHARGEBACK,2026-12-02\n"));
  await click(a,"Import pair");await click(a,"Start run");
  await a.getByText("View CB1").waitFor();
  assert.deepEqual(await a.locator(".legend b").allTextContents(),["2","0","6"]);
  await click(a,"View CB1");await click(a,"Investigate");
  await a.getByText(process.env.PROBE==="rules"?/^Local rules$/:/Local assistant · smollm2/).waitFor();
  stage="questions";
  await a.getByText("Ask about this case").click();
  await a.getByLabel("Follow-up question").fill("How much is the difference?");
  await click(a,"Ask");
  await a.locator(".questions").getByText(/signed difference of Rp20,000/).waitFor();
  await a.getByLabel("Follow-up question").fill("Show payroll records");
  await click(a,"Ask");
  await a.getByText("Manual verification needed",{exact:true}).waitFor();
  if(process.env.UI_SCREENSHOTS==="1"){
    await a.locator(".questions").scrollIntoViewIfNeeded();
    await a.locator(".questions").screenshot({path:".local/v3-case.png"});
  }
  await a.setViewportSize({width:375,height:840});
  assert.ok(await a.evaluate(()=>document.querySelector("dialog").scrollWidth<=innerWidth));
  await click(a,"Close case");
  stage="priority and scheduling";
  await click(a,"Run insights");
  await a.getByText("1 of 6 open").waitFor();
  await click(a,"Schedule report");
  await a.getByText("Report scheduled.").waitFor();
  for(let n=0;n<15 && !await a.getByText("Latest report",{exact:true}).count();n++){
    await a.waitForTimeout(1000);await click(a,"Refresh insights");
  }
  await a.getByText("Latest report",{exact:true}).waitFor();
  await click(a,"Cancel schedule");await a.getByText(/CANCELLED · Every/).waitFor();
  assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click(admin,"Open reconciliation");
  await click(admin,"Run insights");
  await admin.getByLabel("Workspace threshold in IDR").fill("30000");
  await click(admin,"Save rule");
  await admin.getByText("Priority rule saved.").waitFor();
  await admin.getByText("5 of 6 open").waitFor();
  console.log("PASS scan staging, chargeback, case questions and refusal, priority, schedule and cancellation");
  if(process.env.UI_SCREENSHOTS==="1"){
    await admin.locator(".report").scrollIntoViewIfNeeded();
    await admin.locator(".report").screenshot({path:".local/v3-report.png"});
  }
  if(preview){
    await a.setViewportSize({width:1360,height:900});
    await click(a,"Refresh insights");
    await a.getByText("5 of 6 open").waitFor();
    await a.locator(".insights").scrollIntoViewIfNeeded();
    await a.bringToFront();
    console.log("Preview ready. Close the analyst window to finish.");
    await a.waitForEvent("close",{timeout:0});
    return;
  }
  if(!["1","stress"].includes(process.env.LOAD))return;
  stage="analytics read performance";
  const response=admin.waitForResponse(r=>r.url().endsWith("/analytics")&&r.request().method()==="GET");
  await click(admin,"Refresh insights");
  const result=await response;
  const url=new URL(result.url());
  assert.equal(url.origin,"http://localhost:18760");
  const headers={Authorization:await result.request().headerValue("authorization")};
  if(process.env.LOAD==="stress"){
    // Bounded, read-only pressure on this synthetic organization. Never follow redirects.
    assert.match(headers.Authorization,/^Bearer /);
    for(const [clients,seconds] of [[2,5],[8,30],[16,15],[2,10]]){
      const start=performance.now(),latencies=[];
      let failed=0;
      await Promise.all(Array.from({length:clients},async()=>{
        while(performance.now()-start<seconds*1000 && failed<5){
          const t=performance.now();
          try{
            const r=await fetch(url.href,{headers,redirect:"error",signal:AbortSignal.timeout(5000)});
            assert.equal(r.status,200);
            const data=await r.json();
            assert.equal(data.differenceIdr,"110000");
            assert.equal(data.highPriority,5);
            latencies.push(performance.now()-t);
          }catch{failed++}
        }
      }));
      const elapsed=(performance.now()-start)/1000;
      latencies.sort((a,b)=>a-b);
      const percentile=p=>Math.round(latencies[Math.ceil(latencies.length*p)-1]);
      console.log({clients,seconds,reads:latencies.length,failed,rps:+(latencies.length/elapsed).toFixed(1),
        p50ms:percentile(.50),p95ms:percentile(.95),p99ms:percentile(.99)});
      assert.equal(failed,0);
      assert.ok(latencies.length>=clients);
    }
    return;
  }
  const times=[];
  for(let wave=0;wave<11;wave++)await Promise.all(Array.from({length:4},async()=>{
    const start=performance.now();
    const r=await admin.request.get(url.href,{headers,maxRedirects:0});
    assert.equal(r.status(),200);
    const data=await r.json();
    assert.equal(data.differenceIdr,"110000");assert.equal(data.highPriority,5);
    if(wave)times.push(performance.now()-start);
  }));
  times.sort((x,y)=>x-y);
  console.log("Local analytics 4 × 10 reads, median/p95 ms",((times[19]+times[20])/2).toFixed(1),times[37].toFixed(1));
 }catch(e){
  console.error(stage,e.message.split("\n").slice(0,5).join("\n"));
  for(const c of browser.contexts())for(const p of c.pages()) console.error(await p.locator("h1,main [role=alert],main [role=status],.statBlock").allTextContents());
  process.exitCode=1;
 }finally{await browser.close()}
})();
