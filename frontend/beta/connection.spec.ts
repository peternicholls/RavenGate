import { test, expect, type Browser, type Page } from '@playwright/test';
import { build } from 'vite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { openSignIn } from './sign-in-limit';
import type { ConnectController, ConnectSnapshot } from '../src/lib/connect/controller';
import type { TransferController, TransferSnapshot } from '../src/lib/transfer';

type Account = { email: string; password: string };
type Accounts = { site: string; email: { sender: Account; receiver: Account } };

declare global {
	interface Window {
		RavenConnect: { ConnectController: typeof ConnectController; TransferController: typeof TransferController };
		testConnection: ConnectController;
		testTransfer: TransferController;
		testTransferState: TransferSnapshot;
	}
}

let accounts: Accounts;
let bundle: string;
const assets = new Map<string, string | Uint8Array>();

test.beforeAll(async () => {
	accounts = JSON.parse(await readFile(new URL('../../.artifacts/beta-runtime/accounts.json', import.meta.url), 'utf8')) as Accounts;
	if (accounts.site !== 'https://localhost:9443') throw new Error('The beta tests require the isolated localhost runtime.');
	const output = await build({
		configFile: false,
		logLevel: 'silent',
		base: '/__beta_assets/',
		define: { 'import.meta.url': '"https://localhost:9443/__beta_assets/controller.js"' },
		build: {
			write: false,
			minify: false,
			lib: {
				entry: fileURLToPath(new URL('./connection-harness.ts', import.meta.url)),
				name: 'RavenConnect',
				formats: ['iife'],
				fileName: 'controller'
			}
		}
	});
	const result = Array.isArray(output) ? output[0] : output;
	if (!('output' in result)) throw new Error('The browser harness could not be built.');
	const chunk = result.output.find((item) => item.type === 'chunk');
	if (!chunk || chunk.type !== 'chunk') throw new Error('The browser harness is missing.');
	bundle = chunk.code;
	assets.clear();
	for (const item of result.output) {
		if (item.type === 'asset') assets.set(item.fileName, item.source);
	}
});

async function login(browser: Browser, account: Account): Promise<Page> {
	const context = await browser.newContext({ ignoreHTTPSErrors: true, bypassCSP: true });
	const page = await context.newPage();
	if (process.env.DEBUG_CONNECT) {
		page.on('response', (response) => {
			const url = new URL(response.url());
			if (url.pathname.startsWith('/signal/') || url.pathname.startsWith('/api/shares')
				|| url.pathname.startsWith('/auth/') || url.pathname === '/login' || url.pathname === '/app') {
				console.log('beta request', url.pathname.replace(/[0-9a-f-]{36}/g, ':share'), response.status());
			}
		});
	}
	try {
		await openSignIn(page, 'email');
		await page.locator('#username').fill(account.email);
		await page.locator('#password').fill(account.password);
		await page.locator('#kc-login').click({ noWaitAfter: true });
		await page.waitForFunction(() => location.pathname === '/app' || location.pathname === '/login', null, { timeout: 30_000 });
		if (new URL(page.url()).pathname !== '/app') throw new Error('Sign-in was refused.');
	} catch {
		await context.close();
		throw new Error('Synthetic sign-in failed. Check the local identity service.');
	}
	// This route exists only in Playwright. The controller still calls the real same-origin APIs.
	await page.route('**/__beta_controller_harness', (route) => route.fulfill({
		contentType: 'text/html', body: '<!doctype html><title>Local controller test</title>'
	}));
	await page.route('**/__beta_assets/**', async (route) => {
		const name = new URL(route.request().url()).pathname.slice('/__beta_assets/'.length);
		const asset = assets.get(name);
		if (asset === undefined) { await route.abort(); return; }
		await route.fulfill({ contentType: 'text/javascript', body: typeof asset === 'string' ? asset : Buffer.from(asset) });
	});
	await page.goto(accounts.site + '/__beta_controller_harness');
	await page.addScriptTag({ content: bundle });
	await page.evaluate(() => { window.testConnection = new window.RavenConnect.ConnectController(); });
	return page;
}

async function snapshot(page: Page): Promise<ConnectSnapshot> {
	return page.evaluate(() => window.testConnection.snapshot());
}

async function waitPhase(page: Page, phase: ConnectSnapshot['phase']): Promise<void> {
	await expect.poll(async () => (await snapshot(page)).phase, { timeout: 45_000 }).toBe(phase);
}

async function within<T>(label: string, operation: Promise<T>, timeout = 20_000): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			operation,
			new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out.`)), timeout); })
		]);
	} finally { clearTimeout(timer); }
}

async function connectPair(browser: Browser, receiverBrowser: Browser = browser) {
	const sender = await login(browser, accounts.email.sender);
	const receiver = await login(receiverBrowser, accounts.email.receiver);
	try {
		await sender.evaluate(() => window.testConnection.create());
		const invitation = await snapshot(sender);
		if (!invitation.shareId || !invitation.joinCode) throw new Error('No invitation was created.');
		await receiver.evaluate(({ id, code }) => window.testConnection.join(id, code), {
			id: invitation.shareId, code: invitation.joinCode
		});
		await waitPhase(sender, 'approval');
		const pending = (await snapshot(sender)).requests[0];
		if (!pending || pending.email !== accounts.email.receiver.email) throw new Error('Verified recipient was not shown.');
		await sender.evaluate((id) => window.testConnection.approve(id), pending.requestId);
		await Promise.all([waitPhase(sender, 'compare'), waitPhase(receiver, 'compare')]);
		return { sender, receiver, id: invitation.shareId };
	} catch (error) {
		await closePair(sender, receiver);
		throw error;
	}
}

async function closePair(sender: Page, receiver: Page) {
	try { await sender.evaluate(() => window.testConnection.close()); } catch { /* The share may already be closed. */ }
	await Promise.all([sender.context().close(), receiver.context().close()]);
}

test('real login, approval, bilateral comparison and receiver gate', async ({ browser }) => {
	const { sender, receiver, id } = await connectPair(browser);
	try {
		const a = await snapshot(sender), b = await snapshot(receiver);
		expect(!!a.sas && a.sas === b.sas).toBe(true);
		expect(b.peer === accounts.email.sender.email).toBe(true);
		expect(await sender.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
		expect(await receiver.evaluate(async () => {
			try { await window.testConnection.acceptManifest(); return false; } catch { return true; }
		})).toBe(true);
		await sender.evaluate(() => window.testConnection.confirm(true));
		expect(await sender.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
		await receiver.evaluate(() => window.testConnection.confirm(true));
		await Promise.all([waitPhase(sender, 'verified'), waitPhase(receiver, 'verified')]);
		await receiver.evaluate(() => window.testConnection.acceptManifest());
		await receiver.evaluate(() => window.testConnection.complete());
		expect((await snapshot(receiver)).phase).toBe('closed');
		// Server-side completion must be accepted for this actual share.
		expect(await sender.evaluate(async (shareId) => {
			const response = await fetch('/api/shares/' + shareId, { cache: 'no-store' });
			return response.ok && (await response.json()).status === 'closed';
		}, id)).toBe(true);
	} finally { await closePair(sender, receiver); }
});

// Run explicitly in a browser environment with both engines available.
if (process.env.BETA_MIXED === '1') {
	for (const direction of ['Chromium to Firefox', 'Firefox to Chromium'] as const) {
		test(`cross-browser approval and comparison, ${direction}`, async ({ playwright }, testInfo) => {
			test.skip(testInfo.project.name !== 'chrome', 'Run once in the Chrome project.');
			const chromium = await playwright.chromium.launch({ channel: process.env.BETA_CHROME_CHANNEL ?? 'chrome' });
			const firefox = await playwright.firefox.launch();
			try {
				const { sender, receiver } = await connectPair(
					direction === 'Chromium to Firefox' ? chromium : firefox,
					direction === 'Chromium to Firefox' ? firefox : chromium
				);
				try {
					const a = await snapshot(sender), b = await snapshot(receiver);
					expect(!!a.sas && a.sas === b.sas).toBe(true);
					await Promise.all([
						sender.evaluate(() => window.testConnection.confirm(true)),
						receiver.evaluate(() => window.testConnection.confirm(true))
					]);
					await Promise.all([waitPhase(sender, 'verified'), waitPhase(receiver, 'verified')]);
					for (const page of [sender, receiver]) {
						const info = await page.evaluate(() => window.testConnection.connectionInfo());
						expect(info?.dtls === 'connected' && info.path !== 'relay').toBe(true);
						expect(info ? Object.keys(info).sort().join(',') : '').toBe('dtls,path,receivedBytes,sentBytes');
					}
				} finally { await closePair(sender, receiver); }
			} finally { await Promise.all([chromium.close(), firefox.close()]); }
		});
		test(`cross-browser transfer and SHA-256, ${direction}`, async ({ playwright }, testInfo) => {
			test.skip(testInfo.project.name !== 'chrome', 'Run once in the Chrome project.');
			const chromium = await playwright.chromium.launch({ channel: process.env.BETA_CHROME_CHANNEL ?? 'chrome' });
			const firefox = await playwright.firefox.launch();
			try {
				const { sender, receiver } = await connectPair(
					direction === 'Chromium to Firefox' ? chromium : firefox,
					direction === 'Chromium to Firefox' ? firefox : chromium
				);
				try {
					await Promise.all([
						sender.evaluate(() => window.testConnection.confirm(true)),
						receiver.evaluate(() => window.testConnection.confirm(true))
					]);
					await Promise.all([waitPhase(sender, 'verified'), waitPhase(receiver, 'verified')]);
					for (const page of [sender, receiver]) {
						const info = await page.evaluate(() => window.testConnection.connectionInfo());
						expect(info?.dtls === 'connected' && info.path !== 'relay').toBe(true);
						expect(info ? Object.keys(info).sort().join(',') : '').toBe('dtls,path,receivedBytes,sentBytes');
					}
					for (const [page, role] of [[sender, 'sender'], [receiver, 'receiver']] as const) {
						await page.evaluate((role) => {
							const connection = window.testConnection.getVerifiedChannel();
							if (!connection) throw new Error('The channel is not verified.');
							window.testTransfer = new window.RavenConnect.TransferController({
								role, connection,
								onManifestAccepted: () => window.testConnection.acceptManifest(),
								onComplete: () => window.testConnection.complete(),
								onCompletionStatus: () => window.testConnection.completionStatus()
							});
							window.testTransfer.subscribe((state) => { window.testTransferState = state; });
						}, role);
					}
					await within('Sending the manifest', sender.evaluate(async () => {
						const bytes = Uint8Array.from({ length: 8 * 1024 * 1024 }, (_, i) => (i * 31 + 7) & 255);
						await window.testTransfer.send([new File([], 'empty.bin'), new File([bytes], 'pattern.bin')]);
					}));
					await expect.poll(() => receiver.evaluate(() => window.testTransferState.phase), { timeout: 30_000 }).toBe('awaiting_acceptance');
					await within('Accepting the manifest', receiver.evaluate(() => window.testTransfer.accept()));
					for (const page of [sender, receiver]) {
						await expect.poll(() => page.evaluate(() => window.testTransferState.phase), { timeout: 45_000 }).toBe('complete');
					}
					const downloadPromise = receiver.waitForEvent('download', { timeout: 15_000 });
					await receiver.evaluate(() => window.testTransfer.downloadFile('2'));
					const download = await downloadPromise;
					const path = await within('Reading the download', download.path());
					if (!path) throw new Error('The verified file was not downloaded.');
					const actual = createHash('sha256').update(await readFile(path)).digest('hex');
					const expectedBytes = Buffer.alloc(8 * 1024 * 1024);
					for (let i = 0; i < expectedBytes.length; i++) expectedBytes[i] = (i * 31 + 7) & 255;
					expect(actual === createHash('sha256').update(expectedBytes).digest('hex')).toBe(true);
				} finally { await closePair(sender, receiver); }
			} finally { await Promise.all([chromium.close(), firefox.close()]); }
		});
		test(`cross-browser live recovery, ${direction}`, async ({ playwright }, testInfo) => {
			test.skip(testInfo.project.name !== 'chrome', 'Run once in the Chrome project.');
			const chromium = await playwright.chromium.launch({ channel: process.env.BETA_CHROME_CHANNEL ?? 'chrome' });
			const firefox = await playwright.firefox.launch();
			try {
				const { sender, receiver } = await connectPair(
					direction === 'Chromium to Firefox' ? chromium : firefox,
					direction === 'Chromium to Firefox' ? firefox : chromium
				);
				try {
					await Promise.all([
						sender.evaluate(() => window.testConnection.confirm(true)),
						receiver.evaluate(() => window.testConnection.confirm(true))
					]);
					await Promise.all([waitPhase(sender, 'verified'), waitPhase(receiver, 'verified')]);
					for (const [page, role] of [[sender, 'sender'], [receiver, 'receiver']] as const) {
						await page.evaluate((role) => {
							const connection = window.testConnection.getVerifiedChannel();
							if (!connection) throw new Error('The channel is not verified.');
							window.testTransfer = new window.RavenConnect.TransferController({
								role, connection,
								onManifestAccepted: () => window.testConnection.acceptManifest(),
								onComplete: () => window.testConnection.complete(),
								onCompletionStatus: () => window.testConnection.completionStatus()
							});
							window.testTransfer.subscribe((state) => { window.testTransferState = state; });
						}, role);
					}
					await sender.evaluate(async () => {
						window.testTransfer.setRateLimit(10);
						await window.testTransfer.send([new File([new Uint8Array(8 * 1024 * 1024).fill(91)], 'recovery.bin')]);
					});
					await expect.poll(() => receiver.evaluate(() => window.testTransferState.phase), { timeout: 30_000 }).toBe('awaiting_acceptance');
					await receiver.evaluate(() => window.testTransfer.accept());
					await expect.poll(() => receiver.evaluate(() => {
						const f = window.testTransferState.files[0];
						return !!f && f.bytes > 0 && f.bytes < f.size;
					}), { timeout: 15_000, intervals: [50, 100, 200] }).toBe(true);
					const binding = await sender.evaluate(() => {
						const connection = window.testConnection.getVerifiedChannel();
						if (!connection) throw new Error('The channel is not verified.');
						connection.channel.close();
						return connection.peerBinding;
					});
					await Promise.all([waitPhase(sender, 'compare'), waitPhase(receiver, 'compare')]);
					for (const page of [sender, receiver]) {
						expect(await page.evaluate((id) => window.testConnection.snapshot().approvalId === id, binding)).toBe(true);
					}
					await Promise.all([
						sender.evaluate(() => window.testConnection.confirm(true)),
						receiver.evaluate(() => window.testConnection.confirm(true))
					]);
					await Promise.all([waitPhase(sender, 'verified'), waitPhase(receiver, 'verified')]);
					await Promise.all([sender, receiver].map((page) => within('Restoring the transfer', page.evaluate(async () => {
						const connection = window.testConnection.getVerifiedChannel();
						if (!connection) throw new Error('The channel is not verified.');
						await window.testTransfer.replaceConnection(connection);
					}))));
					for (const page of [sender, receiver]) {
						await expect.poll(() => page.evaluate(() => window.testTransferState.phase), { timeout: 45_000 }).toBe('complete');
					}
					const downloadPromise = receiver.waitForEvent('download', { timeout: 15_000 });
					await receiver.evaluate(() => window.testTransfer.downloadFile('1'));
					const path = await within('Reading the download', (await downloadPromise).path());
					if (!path) throw new Error('The recovered file was not downloaded.');
					const actual = createHash('sha256').update(await readFile(path)).digest('hex');
					const expected = createHash('sha256').update(Buffer.alloc(8 * 1024 * 1024, 91)).digest('hex');
					expect(actual === expected).toBe(true);
				} finally { await closePair(sender, receiver); }
			} finally { await Promise.all([chromium.close(), firefox.close()]); }
		});
	}
}

test('mismatch revokes the connection and requires fresh approval', async ({ browser }) => {
	const { sender, receiver } = await connectPair(browser);
	try {
		await receiver.evaluate(() => window.testConnection.confirm(false));
		await waitPhase(sender, 'approval');
		expect(await sender.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
		expect(await receiver.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
		const pending = (await snapshot(sender)).requests[0];
		if (!pending) throw new Error('Fresh approval was not requested.');
		await sender.evaluate((id) => window.testConnection.approve(id), pending.requestId);
		await Promise.all([waitPhase(sender, 'compare'), waitPhase(receiver, 'compare')]);
		expect(await sender.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
	} finally { await closePair(sender, receiver); }
});

test('rejection ends the request and blocks the transfer gate', async ({ browser }) => {
	const sender = await login(browser, accounts.email.sender);
	const receiver = await login(browser, accounts.email.receiver);
	try {
		await sender.evaluate(() => window.testConnection.create());
		const invite = await snapshot(sender);
		if (!invite.shareId || !invite.joinCode) throw new Error('No invitation was created.');
		await receiver.evaluate(({ id, code }) => window.testConnection.join(id, code), { id: invite.shareId, code: invite.joinCode });
		await waitPhase(sender, 'approval');
		const request = (await snapshot(sender)).requests[0];
		await sender.evaluate((id) => window.testConnection.reject(id), request.requestId);
		await waitPhase(receiver, 'rejected');
		expect(await receiver.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
	} finally { await closePair(sender, receiver); }
});

test('refresh restores the share and requires a new bilateral comparison', async ({ browser }) => {
	const { sender, receiver } = await connectPair(browser);
	try {
		await Promise.all([
			sender.evaluate(() => window.testConnection.confirm(true)),
			receiver.evaluate(() => window.testConnection.confirm(true))
		]);
		await Promise.all([waitPhase(sender, 'verified'), waitPhase(receiver, 'verified')]);
		const id = (await snapshot(sender)).shareId;
		if (!id) throw new Error('Missing share.');
		await sender.reload();
		await sender.addScriptTag({ content: bundle });
		await sender.evaluate(async (shareId) => {
			window.testConnection = new window.RavenConnect.ConnectController();
			await window.testConnection.restore(shareId, 'sender');
		}, id);
		await Promise.all([waitPhase(sender, 'compare'), waitPhase(receiver, 'compare')]);
		expect(await sender.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
		expect(await receiver.evaluate(() => !!window.testConnection.getVerifiedChannel())).toBe(false);
	} finally { await closePair(sender, receiver); }
});

test('explicit owner closure revokes a verified direct connection', async ({ browser }) => {
	test.skip(process.env.BETA_REVOCATION !== '1', 'Run the 60-second direct check-in test explicitly.');
	const { sender, receiver, id } = await connectPair(browser);
	try {
		await Promise.all([
			sender.evaluate(() => window.testConnection.confirm(true)),
			receiver.evaluate(() => window.testConnection.confirm(true))
		]);
		await Promise.all([waitPhase(sender, 'verified'), waitPhase(receiver, 'verified')]);
		// Close through the service while keeping the sender's WebRTC channel open.
		expect(await sender.evaluate(async (shareId) => {
			const session = await (await fetch('/api/session', { cache: 'no-store' })).json();
			const response = await fetch('/api/shares/' + shareId + '/action', {
				method: 'POST', credentials: 'same-origin',
				headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': session.csrf },
				body: JSON.stringify({ action: 'close' })
			});
			return response.ok;
		}, id)).toBe(true);
		await expect.poll(
			() => receiver.evaluate(() => window.testConnection.getVerifiedChannel() === null),
			{ timeout: 80_000 }
		).toBe(true);
	} finally { await closePair(sender, receiver); }
});
