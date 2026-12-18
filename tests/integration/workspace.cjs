const { chromium } = require('playwright');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
const ready = p => p.locator('.identity code').filter({hasText: /[a-f0-9]{8}-/}).waitFor();
async function register(browser) {
  const p = await browser.newPage();
  p.setDefaultTimeout(14000);
  await p.goto('http://localhost:18761/');
  await click(p, 'Create account');
  const username = 'qa-' + randomUUID().slice(0,12);
  const password = randomUUID() + 'aA1!';
  await p.locator('#password').waitFor();
  for (const [id, value] of Object.entries({ username, password, 'password-confirm':password,
      firstName:'Synthetic', lastName:'Reviewer', email: username+'@example.org' })) {
    const field = p.locator('#'+id);
    if (await field.isVisible()) await field.fill(value);
  }
  await p.locator('form [type=submit]').last().click();
  await ready(p);
  return p;
}
async function checkAccess(p, role) {
  await click(p, 'Refresh');
  await p.locator('fieldset:not([disabled])').waitFor();
  assert.deepEqual((await p.locator('main [role=alert]').allTextContents()).filter(Boolean), []);
  assert.equal(await p.locator('.org').count(), role ? 1 : 0);
  if (role) assert.equal(await p.locator('.role').innerText().then(x=>x.toUpperCase()), role);
}
module.exports = {register,click,checkAccess};
if (require.main===module) (async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL});
  try {
    const owner = await register(browser);
    await owner.getByLabel('Organization name').fill('Synthetic Shop');
    await click(owner, 'Create organization');
    await owner.getByLabel('Member subject ID').waitFor();
    const member = await register(browser);
    await checkAccess(member, null);
    await owner.getByLabel('Member subject ID').fill(await member.locator('.identity code').innerText());
    await click(owner,'Save access');
    await owner.getByText('Make reviewer',{exact:true}).waitFor();
    await checkAccess(member,'ANALYST');
    await click(owner,'Make reviewer');
    await owner.getByText('Make analyst',{exact:true}).waitFor();
    await checkAccess(member,'REVIEWER');
    owner.once('dialog', d=>d.accept());
    await click(owner,'Revoke');
    await owner.getByText('Revoke',{exact:true}).waitFor({state:'hidden'});
    await checkAccess(member,null);
    await click(member,'Sign out');
    await member.getByText('Create account',{exact:true}).waitFor();
    console.log('PASS registration, organization, isolation, grant, role change, revocation, sign-out');
  } catch (error) {
    for (const c of browser.contexts()) for (const p of c.pages()) {
      console.error(new URL(p.url()).pathname, await p.locator('h1,[role=alert],.pf-v5-c-helper-text__item-text').allTextContents());
    }
    console.error(error.message.split('\n').slice(0,3).join('\n'));
    process.exitCode = 1;
  } finally { await browser.close(); }
})()
