const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

(async()=>{
 const browser=await chromium.launch({channel: process.env.BROWSER_CHANNEL || undefined});
 try {
  for (const width of [1280,390]) {
   const page=await browser.newPage({viewport:{width,height:820}});
   page.setDefaultTimeout(5000);
   await page.goto(pathToFileURL(resolve('docs/03-design/prototypes/index.html')).href);
   const role=page.locator('#role'), panel=page.locator('#panel');
   const click=name=>page.getByRole('button',{name,exact:true}).click();
   assert.equal(await page.locator('tbody tr').count(),5);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await click('Investigate · simulation');
   assert.match(await panel.innerText(),/DEMO-1/);
   await role.selectOption({label:'Reviewer'});
   await page.fill('textarea','   ');await click('Approve');
   assert.equal(await page.locator('textarea').evaluate(t=>t.validity.valid),false);
   await page.fill('textarea','Check again');await click('Reject');
   assert.match(await panel.innerText(),/Version 2/);
   assert.equal(await page.innerText('#count'),'4');
   for(const id of ['O2','O3','O4','O5']){
    await click(id);await page.fill('textarea','Reviewed source records');await click('Approve');
   }
   assert.equal(await page.innerText('#count'),'0');
   await click('Open only');
   assert.match(await panel.innerText(),/No open cases/);
   await click('All');await role.selectOption({label:'Admin'});
   assert.equal(await page.locator('form').count(),0);
   assert.match(await page.innerText('.stats'),/20%/);
   console.log('PASS prototype at width',width);
   await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
