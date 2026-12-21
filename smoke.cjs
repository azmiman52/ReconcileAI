const {chromium}=require('playwright');
const http=require("node:http");
const fs=require("node:fs");
const assert=require("node:assert/strict");
const server=http.createServer((req,res)=>{
 const name=req.url==="/ReconcileAI/"?"index.html":req.url.slice("/ReconcileAI/".length);
 if(!/^(index\.html|assets\/index-[\w-]+\.(css|js))$/.test(name)){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',name.endsWith('js')?'text/javascript':name.endsWith('css')?'text/css':'text/html');
 res.end(fs.readFileSync('docs/'+name));
});
(async()=>{
 const errors=[];
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL});
 try{
 const target=process.argv[2]||"http://127.0.0.1:18778/ReconcileAI/";
 if(!process.argv[2])await new Promise(r=>server.listen(18778,"127.0.0.1",r));
 for(const width of [1280,390]){
 const p=await browser.newPage({viewport:{width,height:880}});
 p.setDefaultTimeout(12000);
 p.on("pageerror",e=>errors.push(e.message));
 p.on("request",r=>{if(!r.url().startsWith(target)) errors.push('unexpected request')});
 const click=name=>p.getByRole('button',{name,exact:true}).click();
 const resp=await p.goto(target);
 assert.equal(resp.status(),200);
 await p.getByRole('heading',{name:'Settlement review'}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.match(await p.title(),/v3\.0/);
 await p.getByText(/Run insights · 1 high priority/).click();
 await p.getByLabel("Priority threshold").selectOption("30000");
 await p.getByText(/Run insights · 5 high priority/).waitFor();
 await click('Save snapshot');
 await p.getByLabel("Priority threshold").selectOption("100000");
 await p.getByText(/Snapshot · Rp30,000 · 5 of 6 open/).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await click("View CB1");await click("Investigate");
 await p.getByText("Ask about this case").click();
 await p.getByLabel("Follow-up question").fill("How much is the difference?");
 await click("Ask");
 await p.getByText(/signed difference of Rp20,000/).waitFor();
 await p.getByLabel("Follow-up question").fill("Show payroll records");
 await click("Ask");
 await p.getByText(/case records do not support/).waitFor();
 await click("Close case");
 await p.getByLabel('Sample run').selectOption("0");
 await click("View O2");
 const panel=p.getByRole("dialog",{name:"Case review"});
 const bounds=await panel.boundingBox();
 await p.mouse.click(bounds.x+5,100);
 assert.ok(await panel.isVisible());
 if(width===1280){
   assert.ok(bounds.x>0);
   await p.mouse.click(bounds.x/2,100);
   await panel.waitFor({state:"hidden"});
   await click("View O2");
 }
 await p.keyboard.press("Escape");
 await panel.waitFor({state:"hidden"});
 await click("View O2");await click("Investigate");
 await p.getByText(/orders:3 · settlements:3 · DEMO-1/).waitFor();
 await click('Reviewer');
 await p.getByLabel("Reason").fill("Verified synthetic agreement");
 await p.getByLabel('DEMO-1 §4.2').check();await click('Approve');
 await p.getByText(/Case resolved/).waitFor();
 await click('Close case'); const downloading=p.waitForEvent("download"); await click("Export CSV");
 const csv=fs.readFileSync(await (await downloading).path(),'utf8');assert.match(csv,/O2,.*RESOLVED/);
 await p.getByLabel('Sample run').selectOption("1");
 await click('View FEE1');await click('Investigate');
 await p.getByText(/orders:7 · settlements:9/).waitFor();
 await click('Close case'); await click('Reset demo');
 await p.getByRole('button',{name:'View CB1'}).waitFor();
 console.log(width,resp.status(),p.url(),'PASS');await p.close();
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e.message.slice(0,380));process.exitCode=1});
