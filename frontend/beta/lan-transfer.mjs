import { engine, launchOptions } from './lan-engine.mjs';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const site = 'https://localhost:9443';
let stage = 'configuration';
let local, remote, a, b;
let staticHits = 0;
/** @type {string | undefined} */
let shareId;
const input = [];
for await (const part of process.stdin) input.push(part);
const config = JSON.parse(Buffer.concat(input).toString('utf8'));
assert.equal(config.site, site);
/** @param {import('playwright').Page} page @param {string} name */
const button = (page, name) => page.getByRole('button', { name, exact: true });
/** @param {import('playwright').Locator} locator */
const wait = (locator, timeout = 45_000) => locator.waitFor({ state: 'visible', timeout });

/** @param {import('playwright').Browser} browser */
async function trialContext(browser) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  if (config.stun) {
    const root = '/trial-assets/frontend/build';
    await context.route(site + '/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() !== 'GET' || (path !== '/app' && !path.startsWith('/_app/immutable/'))) {
        await route.continue();
        return;
      }
      const file = resolve(root, '.' + (path === '/app' ? '/app.html' : path));
      if (!file.startsWith(root + sep) || !existsSync(file)) { await route.continue(); return; }
      staticHits++;
      // Match the local nginx static response headers. The generated HTML
      // retains SvelteKit's CSP hashes. API and identity traffic stays untouched.
      await route.fulfill({ path: file, headers: {
        'X-RavenGate-Trial-Build': 'private-stun',
        'Content-Security-Policy': "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
      } });
    });
  }
  return context;
}

/**
 * @param {import('playwright').Browser} browser
 * @param {{email: string, password: string}} account
 * @param {string | undefined} [invitation]
 */
async function login(browser, account, invitation) {
  // Only the isolated issuer's certificate is trusted for this trial.
  const context = await trialContext(browser);
  const page = await context.newPage();
  await page.goto(config.stun ? site + '/login' : invitation || site + '/login');
  await page.getByRole('link', { name: /Continue with email/ }).click();
  await page.locator('#username').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.locator('#kc-login').click();
  await page.waitForURL('**/app', { timeout: 25_000 });
  await wait(page.locator('.account strong'));
  if (config.stun) {
    // Playwright may only route the first request of a redirect. Navigate
    // directly after sign-in and assert the exact trial HTML before setup.
    const response = await page.goto(site + '/app');
    assert.equal(await response?.headerValue('x-ravengate-trial-build'), 'private-stun');
    await wait(page.locator('.account strong'));
    if (invitation) {
      await button(page, 'Receive files').click();
      await page.getByLabel('Invitation link', { exact: true }).fill(invitation);
      await button(page, 'Check invitation').click();
    }
  }
  return page;
}

try {
  stage = 'browser startup';
  local = await engine.launch(launchOptions);
  remote = await engine.connect(config.endpoint);
  if (config.dry) {
    stage = 'local TLS verification';
    for (const browser of [local, remote]) {
      const context = await trialContext(browser);
      const page = await context.newPage();
      const response = await page.goto(site + '/login');
      assert.equal(response?.status(), 200);
      if (config.stun) {
        const before = staticHits;
        stage = 'static app navigation';
        const trial = await page.goto(site + '/app');
        stage = 'static asset verification';
        assert.equal(await trial?.headerValue('x-ravengate-trial-build'), 'private-stun');
        assert.ok(staticHits > before);
      }
      await context.close();
    }
    process.stdout.write('PASS: both isolated browsers verified the local TLS endpoint.\n');
  } else {
    stage = 'authenticated sign-in';
    a = await login(local, config.sender);
    stage = 'invitation';
    await button(a, 'Create invitation').click();
    await wait(a.getByLabel('Invitation link'));
    const invitation = await a.getByLabel('Invitation link').inputValue();
    assert.ok(invitation.startsWith(site + '/join#'));
    const candidateId = new URL(invitation).hash.slice(1).split('.')[0];
    assert.match(candidateId, /^[0-9a-f-]{36}$/);
    shareId = candidateId;
    b = await login(remote, config.receiver, invitation);
    await button(b, 'Request access').click();
    stage = 'approval';
    await wait(button(a, 'Approve'));
    await button(a, 'Approve').click();
    if (config.blocked) {
      stage = 'blocked network guidance';
      await Promise.all([a, b].map(async (page) => {
        await wait(page.getByRole('heading', { name: 'Unable to connect' }), 110_000);
        await wait(page.getByRole('link', { name: 'Test your network' }), 4000);
        await wait(page.getByRole('link', { name: 'What can I do?' }), 4000);
        await wait(button(page, 'Try again'), 4000);
        assert.equal(await page.getByTestId('sas').count(), 0);
        assert.equal(await page.getByText('Connection verified', { exact: true }).count(), 0);
      }));
      process.stdout.write('PASS: network failure and retry guidance on both devices.\n');
    } else {
      stage = 'direct connection and comparison';
      await Promise.all([a, b].map((p) => wait(p.getByTestId('sas'), 55_000)));
      const codes = await Promise.all([a, b].map((p) => p.getByTestId('sas').innerText()));
      assert.ok(codes[0] === codes[1] && /^[A-Z2-7]{4} [A-Z2-7]{4}$/.test(codes[0]));
      await button(a, 'Codes match').click();
      await wait(a.getByText(/You confirmed/));
      await button(b, 'Codes match').click();
      await Promise.all([a, b].map((p) => wait(p.getByText('Connection verified'))));
      if (engine.name() === 'chromium') {
        await a.getByText('Connection details', { exact: true }).click();
        await wait(a.getByText('DTLS connected', { exact: true }), 8000);
        await wait(a.getByText(/Direct device connection|Direct connection via a discovered address/), 8000);
      }
      stage = 'file transfer';
      const bytes = Buffer.alloc(1024 * 1024 + 37, 0x57);
      const expected = createHash('sha256').update(bytes).digest('hex');
      await a.locator('input[aria-label="Select files"]').setInputFiles({
        name: 'sample.wav', mimeType: 'audio/wav', buffer: bytes
      });
      await button(a, 'Send files').click();
      await wait(button(b, 'Accept files'));
      await button(b, 'Accept files').click();
      await Promise.all([a, b].map((p) => wait(p.getByText('Transfer complete', { exact: true }), 60_000)));
      const downloadPromise = b.waitForEvent('download');
      await button(b, 'Download sample.wav').click();
      const download = await downloadPromise;
      const hash = createHash('sha256');
      for await (const part of await download.createReadStream()) hash.update(part);
      assert.equal(hash.digest('hex'), expected);
      process.stdout.write('PASS: authenticated direct transfer, bilateral comparison, completion and independent SHA-256.\n');
    }
  }
} catch (error) {
  // Browser errors can contain invitation URLs or credentials. Emit only the stage.
  process.stderr.write('FAIL at ' + stage + ' (' + (error instanceof Error ? error.name : 'Error') + ').\n');
  process.exitCode = 1;
} finally {
  if (a && !a.isClosed() && shareId) {
    try {
      await a.evaluate(async (id) => {
        const current = await fetch('/api/shares/' + id, { cache: 'no-store' });
        if (!current.ok || (await current.json()).status !== 'open') return;
        const { csrf } = await (await fetch('/api/session', { cache: 'no-store' })).json();
        const response = await fetch('/api/shares/' + id + '/action', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf },
          body: JSON.stringify({ action: 'close' })
        });
        if (!response.ok && response.status !== 410) throw new Error('Share cleanup failed.');
      }, shareId);
    } catch {
      process.stderr.write('FAIL: the trial share could not be closed.\n');
      process.exitCode = 1;
    }
  }
  await Promise.allSettled([remote?.close(), local?.close()]);
}
