import { test, expect, chromium, type BrowserContext } from '@playwright/test';
import { mkdtemp, open, rm, statfs } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { startPair, compare, button, closePair, site } from './workspace';

async function digest(path: string) {
	const result = createHash('sha256');
	for await (const part of createReadStream(path)) result.update(part);
	return result.digest('hex');
}

/**
 * A manual scale test. Only the destination chooser is replaced, using a
 * genuine browser-origin filesystem. Never select or overwrite a user's files.
 */
test('large disc image crosses the signed-in site and matches a separate streamed digest', async ({ browser, browserName }) => {
	test.skip(!process.env.BETA_LARGE_MIB || browserName !== 'chromium', 'Opt in with BETA_LARGE_MIB on a desktop Chromium browser');
	const mib = Number(process.env.BETA_LARGE_MIB);
	if (!Number.isInteger(mib) || mib < 16 || mib > 8192) throw new Error('Choose a synthetic test size from 16 to 8192 MiB.');
	test.setTimeout(150_000 + mib * 600);
	const size = mib * 1024 * 1024 + 37;
	// Browser quotas can exceed actual free space. Allow for the source, a
	// staged copy and the output or exported download, with space to spare.
	const volume = await statfs(tmpdir());
	if (volume.bavail * volume.bsize < 3 * size + 8 * 1024 ** 3)
		throw new Error('Insufficient free space for the disposable scale trial.');
	const directory = await mkdtemp(join(tmpdir(), 'ravengate-large-'));
	const filename = 'RavenGate-local-image.iso';
	const path = join(directory, filename);
	const handle = await open(path, 'wx', 0o600);
	try {
		await handle.truncate(size);
		// Put a distinct marker at each boundary so a misplaced range is detectable.
		const mark = Buffer.alloc(32);
		for (let i = 0; i <= mib; i++) {
			mark.writeUInt32BE(i + 1);
			await handle.write(mark, 0, mark.length, i * 1024 * 1024);
		}
		await handle.write(Buffer.from('DONE!'), 0, 5, size - 5);
	} finally { await handle.close(); }
	let pair: Awaited<ReturnType<typeof startPair>> | undefined;
	let recipient: BrowserContext | undefined;
	try {
		const expected = await digest(path);
		// Private-mode OPFS can have a 2,000 MiB limit. A disposable, persistent
		// browser profile exercises disk-backed storage without changing quotas.
		recipient = await chromium.launchPersistentContext(join(directory, 'recipient'), {
			channel: 'chrome', headless: true, ignoreHTTPSErrors: true, acceptDownloads: true, baseURL: site
		});
		pair = await startPair(browser, false, recipient.pages()[0] ?? await recipient.newPage());
		const { a, b } = pair;
		const available = await b.evaluate(async () => {
			const estimate = await navigator.storage.estimate();
			return (estimate.quota ?? 0) - (estimate.usage ?? 0);
		});
		if (available < 2 * size) throw new Error('Insufficient space in the disposable browser profile.');
		await b.evaluate(() => {
			Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: () => navigator.storage.getDirectory() });
		});
		await compare(a, b);
		await b.getByText('Connection details', { exact: true }).click();
		await expect(b.getByText('DTLS connected', { exact: true })).toBeVisible();
		await expect(b.getByText('Direct device connection', { exact: true })).toBeVisible();
		let largest = 0;
		let leaked = false;
		for (const page of [a, b]) page.on('request', (req) => {
			if (req.url().includes(filename) || req.url().includes(expected)) leaked = true;
			const payload = req.postDataBuffer();
			if (!payload) return;
			largest = Math.max(largest, payload.length);
			if (payload.includes(filename) || payload.includes(expected)) leaked = true;
		});
		await a.locator('input[aria-label="Select files"]').setInputFiles(path);
		const start = Date.now();
		await button(a, 'Send files').click();
		await expect(button(b, 'Accept to folder')).toBeVisible({ timeout: 30_000 + mib * 100 });
		if (size > 2 ** 31) await expect(button(b, 'Accept files')).toHaveCount(0);
		await button(b, 'Accept to folder').click();
		const deadline = Date.now() + 60_000 + mib * 350;
		let last = 0;
		const observedChecks = new Set<string>();
		for (;;) {
			const states = await Promise.all([a, b].map((page) => page.evaluate(() => ({
				progress: document.querySelector<HTMLProgressElement>('progress')?.value || 0,
				check: document.querySelector('progress')?.getAttribute('aria-label')?.split(' for ')[0] ?? '',
				title: document.querySelector('main h2[role=status], main h2')?.textContent?.trim() || '',
				errors: Array.from(document.querySelectorAll('main [role=alert]')).map((e) => e.textContent?.trim() ?? '')
			}))));
			if (states[0].title === 'Recipient checking files') observedChecks.add('Sender waiting for verification');
			if (states[1].title === 'Verifying files' && states[1].check && states[1].progress > 0)
				observedChecks.add(states[1].check);
			if (Date.now() - last > 15_000) {
				const disk = await statfs(directory);
				if (disk.bavail * disk.bsize < 8 * 1024 ** 3) throw new Error('Space on the trial volume is running low.');
				console.log({ elapsed: Math.round((Date.now() - start) / 1000), states: states.map((s) => [s.title, s.progress]) });
				last = Date.now();
			}
			if (states.every((s) => s.title === 'Transfer complete')) break;
			if (states.some((s) => ['Transfer stopped', 'Transfer cancelled', 'This share has ended', 'Unable to connect'].includes(s.title)))
				throw new Error('Scale trial stopped: ' + JSON.stringify(states));
			if (Date.now() > deadline) throw new Error('Scale trial deadline: ' + JSON.stringify(states));
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		const elapsed = Date.now() - start;
		const next = b.waitForEvent('download', { timeout: 30_000 });
		await b.evaluate(async (name) => {
			const root = await navigator.storage.getDirectory();
			const iterator = root as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
			for await (const entry of iterator.values()) {
				if (entry.kind !== 'directory' || !entry.name.startsWith('RavenGate-')) continue;
				const handle = await (await root.getDirectoryHandle(entry.name)).getFileHandle(name);
				const link = document.createElement('a');
				link.href = URL.createObjectURL(await handle.getFile());
				link.download = name;
				link.click();
				return;
			}
			throw new Error('No durable output was found.');
		}, filename);
		const file = await next;
		expect(await digest(await file.path())).toBe(expected);
		expect(leaked).toBe(false);
		expect(largest).toBeLessThanOrEqual(8192);
		if (mib >= 1024) {
			for (const label of ['Sender waiting for verification', 'Checking received data', 'Checking temporary file', 'Checking saved copy'])
				expect(observedChecks.has(label), label).toBe(true);
		}
		console.log(JSON.stringify({ browser: browser.version(), size, elapsed, largestHttpBodyBytes: largest, verified: true,
			sha256: expected, browserReportedPath: 'host', dtls: 'connected', observedNameOrDigestInHttp: leaked, observedChecks: [...observedChecks] }));
	} finally {
		if (pair) await closePair(pair.a, pair.b);
		else if (recipient) await recipient.close();
		await rm(directory, { recursive: true, force: true });
	}
});
