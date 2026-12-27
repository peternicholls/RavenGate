import { expect, type Browser, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { accountFile, site } from './origin';
import { openSignIn } from './sign-in-limit';

type Broker = 'google' | 'apple';
interface LocalAccounts {
	site: string;
	email: Record<'sender' | 'receiver', { email: string; password: string }>;
	simulated_providers: Record<Broker, { email: string; password: string }>;
}

const opened = new WeakMap<Page, string>();

export { site };

export async function browserPage(browser: Browser, width = 1280) {
	const context = await browser.newContext({
		baseURL: site, ignoreHTTPSErrors: true, viewport: { width, height: 940 }, acceptDownloads: true
	});
	const page = await context.newPage();
	page.on('pageerror', (error) => { console.warn('Page error', error.name); });
	if (process.env.BETA_DEBUG) {
		page.on('response', (response) => {
			const url = new URL(response.url());
			if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/signal/')) {
				console.log(url.pathname.replace(/[a-f0-9-]{36}/g, ':id'), response.status());
			}
		});
	}
	return page;
}

export function button(page: Page, name: string) {
	return page.getByRole('button', { name, exact: true });
}

export async function signIn(page: Page, provider: Broker, invitation?: string) {
	const accounts = JSON.parse(await readFile(accountFile, 'utf8')) as LocalAccounts;
	if (accounts.site !== site) throw new Error('Run tests against the isolated beta only.');
	try {
		if (invitation && !invitation.startsWith(site + '/join#')) throw new Error('Invalid local invitation');
		await page.goto(invitation || '/login');
		const emailLogin = process.env.BETA_EMAIL_PAIR === '1';
		const method = emailLogin ? /Continue with email/ : new RegExp('Sign in with ' + provider, 'i');
		await openSignIn(page, emailLogin ? 'email' : provider, page.getByRole('link', { name: method }));
		if (new URL(page.url()).origin !== site) throw new Error('Unexpected issuer');
		const account = emailLogin ? accounts.email[provider === 'google' ? 'sender' : 'receiver'] : accounts.simulated_providers[provider];
		await page.locator('#username').fill(account.email, { timeout: 12_000 });
		await page.locator('#password').fill(account.password);
		await page.locator('#kc-login').click();
		await page.waitForURL('**/app', { timeout: 18_000 });
		await expect(page.locator('.account strong')).toHaveText(account.email);
	} catch {
		throw new Error('The local ' + provider + ' test broker could not sign in at ' + new URL(page.url()).pathname);
	}
}

export async function startPair(browser: Browser, tailnet = false, receivingPage?: Page) {
	const a = await browserPage(browser);
	const b = receivingPage ?? await browserPage(browser, 390);
	try {
		await signIn(a, 'google');
		const create = button(a, 'Create invitation');
		if (tailnet) {
			await a.getByLabel('Use Tailnet Mode').check();
			await expect(create).toBeDisabled();
			await expect(a.getByText(/DERP relay/)).toBeVisible();
			await a.getByLabel(/Both devices are/).check();
		}
		await create.click();
		const link = a.getByLabel('Invitation link');
		await expect(link).toBeVisible();
		const invitation = await link.inputValue();
		const shareId = new URL(invitation).hash.slice(1).split('.')[0];
		if (!/^[0-9a-f-]{36}$/.test(shareId)) throw new Error('No local share was created.');
		opened.set(a, shareId);
		await signIn(b, 'apple', invitation);
		const join = button(b, 'Request access');
		await expect(join).toBeVisible();
		if (tailnet) {
			await expect(join).toBeDisabled();
			await expect(b.getByText(/DERP relay/)).toBeVisible();
			await b.getByLabel(/Both devices are/).check();
		}
		await join.click();
		await expect(button(a, 'Approve')).toBeVisible();
		await expect(a.getByTestId('sas')).toHaveCount(0);
		await expect(b.getByTestId('sas')).toHaveCount(0);
		return { a, b, invitation };
	} catch (error) {
		await closePair(a, b);
		throw error;
	}
}

export async function compare(a: Page, b: Page) {
	await button(a, 'Approve').click();
	await Promise.all([a, b].map((page) => expect(page.getByTestId('sas')).toBeVisible({ timeout: 25_000 })));
	const codes = await Promise.all([a, b].map((page) => page.getByTestId('sas').innerText()));
	// Never include the comparison values in a reporter or test trace.
	expect(codes[0] === codes[1] && /^[A-Z2-7]{4} [A-Z2-7]{4}$/.test(codes[0])).toBeTruthy();
	await button(a, 'Codes match').click();
	await expect(a.getByText(/You confirmed/)).toBeVisible();
	await expect(a.getByText('Connection verified')).toHaveCount(0);
	await button(b, 'Codes match').click();
	for (const page of [a, b]) {
		await expect(page.getByText('Connection verified')).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
	}
	return codes[0];
}

export async function closePair(a: Page, b: Page) {
	try {
		const id = opened.get(a);
		if (id && !a.isClosed()) {
			const current = await a.request.get(site + '/api/shares/' + id);
			if (current.ok() && (await current.json()).status === 'open') {
				const { csrf } = await (await a.request.get(site + '/api/session')).json();
				const closed = await a.request.post(site + '/api/shares/' + id + '/action', {
					headers: { 'X-CSRF-TOKEN': csrf }, data: { action: 'close' }
				});
				expect(closed.ok() || closed.status() === 410).toBeTruthy();
			}
		}
	} finally { await Promise.all([a.context().close(), b.context().close()]); }
}
