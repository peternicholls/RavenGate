// One-shot local testing helper. The hosted package never contains this file.
import { chromium } from '../frontend/node_modules/playwright/index.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';

const state = fileURLToPath(new URL('../.artifacts/beta-runtime/', import.meta.url));
const accounts = JSON.parse(readFileSync(state + 'accounts.json', 'utf8'));
const site = 'https://localhost:9443';
const check = process.argv[2] === '--check';
const signedOut = process.argv[2] === '--signed-out';
if (accounts.site !== site) throw new Error('This helper only supports the local test origin.');
const leaf = state + 'tls/server.pem';
const ca = state + 'tls/ca.pem';
execFileSync('openssl', ['verify', '-x509_strict', '-purpose', 'sslserver', '-verify_hostname', 'localhost', '-CAfile', ca, leaf]);
const der = new X509Certificate(readFileSync(leaf)).publicKey.export({ type: 'spki', format: 'der' });
const pin = createHash('sha256').update(der).digest('base64');
execFileSync('curl', ['--disable', '--silent', '--show-error', '--fail', '--max-time', '10', '--noproxy', '*',
	'--cacert', ca, '--pinnedpubkey', 'sha256//' + pin, site + '/up']);

const trial = mkdtempSync(join(state, 'trial-'));
const downloads = join(trial, 'downloads');
const windows = [];
async function launch(role) {
	// Scope trust to this generated development key and two temporary test profiles.
	// The default browser, OS trust store and the user's existing profiles are untouched.
	const profile = join(trial, role);
	mkdirSync(join(profile, 'Default'), { recursive: true, mode: 0o700 });
	writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({
		download: check ? { prompt_for_download: false, default_directory: downloads } : { prompt_for_download: true }
	}), { mode: 0o600 });
	const context = await chromium.launchPersistentContext(profile, {
		headless: check, channel: 'chrome', viewport: null,
		args: ['--ignore-certificate-errors-spki-list=' + pin, '--window-size=800,950',
			'--window-position=' + (role === 'sender' ? '0' : '800') + ',40']
	});
	windows.push({ context, closed: once(context, 'close') });
	const page = context.pages()[0] ?? await context.newPage();
	const watchPage = (tab) => tab.once('close', () => {
		if (context.pages().length === 0) void context.close().catch(() => {});
	});
	context.pages().forEach(watchPage);
	context.on('page', watchPage);
	// Browser automation otherwise diverts clicks to disposable files which
	// vanish at exit. Let Chrome ask where to save each interactive download.
	const browser = await context.browser().newBrowserCDPSession();
	await browser.send('Browser.setDownloadBehavior', check
		? { behavior: 'allow', downloadPath: downloads }
		: { behavior: 'default' });
	if (signedOut) {
		await page.goto(site);
		return;
	}
	const account = accounts.email[role];
	if (account.email !== 'beta-' + role + '@example.test') throw new Error('Expected a synthetic test account.');
	await page.goto(site + '/auth/login/email');
	await page.locator('#username').waitFor({ timeout: 12_000 });
	const issuer = new URL(page.url());
	if (issuer.origin !== site || !issuer.pathname.startsWith('/identity/realms/ravengate/')) throw new Error('Unexpected account provider.');
	await page.locator('#username').fill(account.email);
	await page.locator('#password').fill(account.password);
	await page.locator('#kc-login').click();
	await page.waitForURL(site + '/app', { timeout: 15_000 });
	await page.getByText(account.email, { exact: true }).first().waitFor({ timeout: 12_000 });
	if (role === 'receiver') await page.getByRole('button', { name: 'Receive files', exact: true }).click();
	else await page.getByRole('button', { name: 'Create invitation', exact: true }).waitFor();
	console.log(role === 'sender' ? 'Sender ready.' : 'Recipient ready.');
	if (check && role === 'receiver') {
		const guide = await context.newPage();
		await guide.goto(site + '/help#sample');
		await guide.getByRole('button', { name: 'Create and save test file' }).click();
		const file = join(downloads, 'RavenGate-transfer-test.bin');
		for (let i = 0; i < 100 && !existsSync(file); i++) await pause(100);
		if (createHash('sha256').update(readFileSync(file)).digest('hex') !==
			'021bacccba2877dda53ce931fa5b9f7c268e7b5fedba425919961bf0281a01f1') throw new Error('Test download failed.');
		console.log('Sample download verified.');
	}
}

try {
	if (check) mkdirSync(downloads, { mode: 0o700 });
	for (const role of ['sender', 'receiver']) await launch(role);
	if (!check) {
		if (signedOut) console.log('Two signed-out profiles are open. Use only local test accounts.');
		else console.log('Choose test files in the sender window. Copy the invitation to the recipient window.');
		console.log('Keep this window open for the trial. Closing both Chrome windows ends the trial.');
		await Promise.all(windows.map(({ closed }) => closed));
	}
} catch {
	console.error('The local trial could not start. Check Docker Desktop, Chrome and scripts/beta-local.sh verify.');
	process.exitCode = 1;
} finally {
	await Promise.all(windows.map(({ context }) => context.close().catch(() => {})));
	rmSync(trial, { recursive: true, force: true, maxRetries: 3 });
}
