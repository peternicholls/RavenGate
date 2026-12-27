// Real HTTPS against the separate device trial. Use only its generated test identities.
import { chromium } from '../frontend/node_modules/playwright/index.mjs';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isIPv4 } from 'node:net';
import { strict as assert } from 'node:assert';

const domain = JSON.parse(execFileSync('tailscale', ['status','--json'])).Self.DNSName.replace(/\.$/, '');
assert.match(domain, /^[a-z0-9-]+\.[a-z0-9.-]+\.ts\.net$/);
const route = '/ravengate';
const origin = 'https://' + domain;
const base = origin + route;
const settings = await readFile(new URL('../.artifacts/device-trial/device.env', import.meta.url), 'utf8');
assert.ok(settings.split('\n').includes('TRIAL_HOST=' + domain));
const users = JSON.parse(await readFile(new URL('../.artifacts/device-trial/accounts.json', import.meta.url), 'utf8'));
const client = process.argv[2] ?? '';
if (client && !isIPv4(client)) throw new Error('Expected an optional IPv4 address of the public HTTPS endpoint.');
const browsers = [];
let step = 'startup';
let a, b, id;
const faults = new Set();
const button = (page, name) => page.getByRole('button', {name,exact:true});
const visible = async (locator, timeout=16000) => locator.waitFor({state:'visible',timeout});
const safe = (url) => new URL(url).pathname.replace(/[a-f0-9-]{32,}/ig,'share');
async function open(phone=false) {
  const browser = await chromium.launch({channel:'chrome', headless:true,
    args: phone && client ? ['--host-resolver-rules=MAP ' + domain + ' ' + client] : []});
  browsers.push(browser);
  const context = await browser.newContext({
    viewport:phone ? {width:390,height:844} : {width:1280,height:860},
    hasTouch:phone, isMobile:phone, acceptDownloads:true
  });
  const page = await context.newPage();
  page.setDefaultTimeout(16000);
  page.on('pageerror', (error) => faults.add('Browser ' + error.name));
  page.on('response', (response) => {
    if (response.status() >= 400) faults.add(response.status() + ' ' + safe(response.url()));
  });
  page.on('requestfailed', (req) => {
    if (req.isNavigationRequest()) faults.add('Navigation failed ' + safe(req.url()));
  });
  await context.route('**/*', async (handle) => {
    const u = new URL(handle.request().url());
    if (u.protocol === 'blob:' || u.protocol === 'data:') return handle.continue();
    if (u.origin === origin && (u.pathname === route || u.pathname.startsWith(route + '/'))) return handle.continue();
    faults.add('Unexpected path outside website');
    return handle.abort();
  });
  return page;
}
async function login(page, key, invitation) {
  const user = users[key];
  step = key + ' website';
  const opened = await page.goto(invitation || base + '/');
  if (client && key === 'check-receiver') {
    const server = await opened?.serverAddr();
    assert.ok(server?.ipAddress === client);
    console.log('Receiver reached the public Funnel endpoint with normal certificate checks.');
  }
  if (!invitation) await page.getByRole('link',{name:'Send files',exact:true}).first().click();
  step = key + ' sign-in options';
  await page.getByRole('link',{name:'Continue with email'}).click();
  step = key + ' sign-in form';
  await visible(page.locator('#username'));
  const issuer = new URL(page.url());
  assert.equal(issuer.origin, origin);
  assert.ok(issuer.pathname.startsWith(route + '/identity/realms/devices/'));
  const target = await page.locator('#kc-form-login').getAttribute('action');
  assert.ok(target?.startsWith(base + '/identity/realms/devices/login-actions/authenticate'));
  await page.locator('#username').fill(user.email);
  await page.locator('#password').fill(user.password);
  step = key + ' OIDC callback';
  await page.locator('#kc-login').click();
  await page.waitForURL(base + '/app');
  step = key + ' verified session';
  await visible(page.locator('.account strong'));
  assert.ok(await page.locator('.account strong').innerText() === user.email);
  const cookie = (await page.context().cookies()).find((c) => c.name === 'rg_device_session');
  assert.ok(cookie?.secure && cookie.httpOnly && cookie.path === route && cookie.sameSite === 'Lax');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  console.log(phoneLabel(key) + ' signed in through the scoped issuer.');
}
const phoneLabel = (key) => key === 'check-receiver' ? 'Phone-size receiver' : 'Desktop sender';
try {
  a=await open(); b=await open(true);
  await login(a,'check-sender');
  step='Tailnet guide';
  const help=a.getByRole('button',{name:'About Tailnet Mode'});
  await help.click();
  const guide=a.getByRole('link',{name:'Read the Tailnet user guide'});
  assert.equal(await guide.getAttribute('href'),route+'/help#tailnet');
  await a.keyboard.press('Escape');
  assert.equal(await a.getByRole('checkbox',{name:'Use Tailnet Mode'}).isChecked(),false);
  step='create invitation';
  await button(a,'Create invitation').click();
  const field=a.getByLabel('Invitation link');
  await visible(field);
  const invitation=await field.inputValue();
  assert.ok(invitation.startsWith(base+'/join#'));
  id=new URL(invitation).hash.slice(1).split('.')[0];
  assert.ok(/^[a-f0-9-]{36}$/.test(id));
  await login(b,'check-receiver',invitation);
  step='request and approve';
  await button(b,'Request access').click();
  await button(a,'Approve').click();
  step='peer code';
  await Promise.all([a,b].map(page=>visible(page.getByTestId('sas'),45000)));
  const codes=await Promise.all([a,b].map(page=>page.getByTestId('sas').innerText()));
  assert.ok(/^[A-Z2-7]{4} [A-Z2-7]{4}$/.test(codes[0]) && codes[0] === codes[1]);
  await button(a,'Codes match').click();
  await visible(a.getByText(/You confirmed/));
  await button(b,'Codes match').click();
  await Promise.all([a,b].map(page=>visible(page.getByText('Connection verified'))));
  step='transfer and independent verification';
  const bytes=Buffer.alloc(2*1024*1024+37,0x35);
  const name='trial-transfer.bin';
  const expected=createHash('sha256').update(bytes).digest('hex');
  let largest=0;
  for (const page of [a,b]) page.on('request',(req)=>{
    const body=req.postDataBuffer();
    if (body) {
      largest=Math.max(largest,body.length);
      if (body.includes(name)||body.includes(expected)) faults.add('File metadata appeared in HTTP.');
    }
  });
  await a.getByLabel('Select files',{exact:true}).setInputFiles({name, mimeType:'application/octet-stream', buffer:bytes});
  await button(a,'Send files').click();
  await button(b,'Accept files').click();
  await Promise.all([a,b].map(page=>visible(page.getByText('Transfer complete',{exact:true}),45000)));
  const pending=b.waitForEvent('download');
  await button(b,'Download '+name).click();
  const file=await pending;
  const actual=createHash('sha256').update(await readFile(await file.path())).digest('hex');
  assert.ok(actual===expected && largest <= 8192);
  console.log('Approved transfer and independent SHA-256 verified for ' + bytes.length + ' bytes. Largest observed HTTP body after approval ' + largest + ' bytes.');
  step='sign out';
  for (const p of [a,b]) {
    await button(p,'Sign out').click();
    await p.waitForURL(url=>url.origin===origin && [route, route+'/'].includes(url.pathname));
    await visible(p.getByRole('link',{name:'Sign in',exact:true}));
  }
  if (faults.size) throw new Error();
  console.log('Both sign-outs returned to the device website.');
} catch {
  console.error('Failure during ' + step + '.');
  for (const p of [a,b]) if (p && !p.isClosed()) console.error('Page ' + safe(p.url()) + ' · ' + (await p.title().catch(()=>'' )).slice(0,72));
  for (const message of faults) console.error(message);
  process.exitCode=1;
} finally {
  if (a && id && /^[a-f0-9-]{36}$/.test(id) && a.url()===base+'/app') {
    await a.evaluate(async ({id,route})=>{
      const current=await fetch(route+'/api/shares/'+id);
      if (!current.ok || (await current.json()).status!=='open') return;
      const {csrf}=await (await fetch(route+'/api/session')).json();
      await fetch(route+'/api/shares/'+id+'/action',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-TOKEN':csrf},body:JSON.stringify({action:'close'})});
    },{id,route}).catch(()=>{});
  }
  await Promise.allSettled(browsers.map(browser=>browser.close()));
}
