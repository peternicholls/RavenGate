import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { startPair, compare, button, closePair } from './workspace';

async function storagePage(page: Page) {
	// Use the disposable browser profile's real filesystem and IndexedDB. Replace only
	// the native folder picker, which cannot be controlled by a headless browser.
	await page.evaluate(() => {
		Object.defineProperty(window, 'showDirectoryPicker', {
			configurable: true,
			value: () => navigator.storage.getDirectory()
		});
	});
}

async function checkpointCount(page: Page): Promise<number> {
	return page.evaluate(() => new Promise<number>((resolve, reject) => {
		const open = indexedDB.open('ravengate-recovery-v1');
		open.onerror = () => reject(new Error('Local recovery state unavailable.'));
		open.onsuccess = () => {
			const db = open.result;
			const request = db.transaction('chunks').objectStore('chunks').count();
			request.onsuccess = () => { resolve(request.result); db.close(); };
			request.onerror = () => { reject(new Error('Checkpoint read failed.')); db.close(); };
		};
	}));
}

async function compareAgain(a: Page, b: Page, original: string) {
	await Promise.all([a, b].map((p) => expect(p.getByTestId('sas')).toBeVisible({ timeout: 50_000 })));
	const [first, second] = await Promise.all([a, b].map((p) => p.getByTestId('sas').innerText()));
	expect(first === second && first !== original).toBe(true);
	await button(a, 'Codes match').click();
	await expect(a.getByText(/You confirmed/)).toBeVisible();
	await button(b, 'Codes match').click();
}

for (const side of ['receiver', 'sender'] as const) {
	test(side + ' refresh resumes committed output only after a new bilateral comparison', async ({ browser, browserName }) => {
		test.skip(browserName !== 'chromium', 'Durable desktop tier');
		test.setTimeout(135_000);
		const { a, b } = await startPair(browser);
		try {
			const file = { name: 'sequence.mov', mimeType: 'video/quicktime', buffer: Buffer.alloc(34 * 1024 * 1024 + 107, 0x41) };
			const expected = createHash('sha256').update(file.buffer).digest('hex');
			await storagePage(b);
			const code = await compare(a, b);
			await a.locator('input[aria-label="Select files"]').setInputFiles(file);
			await a.getByText('Transfer settings', { exact: true }).click();
			const slider = a.getByRole('slider', { name: 'Upload limit' });
			await slider.press('End');
			await slider.press('ArrowLeft');
			await slider.press('ArrowLeft');
			await expect(slider).toHaveAttribute('aria-valuetext', '50 Mbps');
			await button(a, 'Send files').click();
			await button(b, 'Accept to folder').click({ timeout: 12_000 });
			await expect.poll(() => checkpointCount(b), { timeout: 20_000 }).toBeGreaterThanOrEqual(16);
			await (side === 'receiver' ? b : a).reload();
			await compareAgain(a, b, code);
			if (side === 'receiver') {
				await button(b, 'Resume in previous folder').click({ timeout: 15_000 });
			} else {
				await expect(a.getByText('Resume this transfer')).toBeVisible();
				await a.locator('input[aria-label="Select files"]').setInputFiles(file);
				await button(a, 'Resume transfer').click();
			}
			for (const page of [a, b]) await expect(page.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: 34_000 });
			const actual = await b.evaluate(async (name) => {
				const root = await navigator.storage.getDirectory();
				const iterator = root as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
				for await (const entry of iterator.values()) {
					if (entry.kind !== 'directory' || !entry.name.startsWith('RavenGate-')) continue;
					const directory = await root.getDirectoryHandle(entry.name);
					const saved = await (await directory.getFileHandle(name)).getFile();
					const digest = await crypto.subtle.digest('SHA-256', await saved.arrayBuffer());
					return Array.from(new Uint8Array(digest)).map((v) => v.toString(16).padStart(2, '0')).join('');
				}
				throw new Error('No saved transfer folder was found.');
			}, file.name);
			expect(actual).toBe(expected);
			await expect.poll(() => checkpointCount(b)).toBe(0);
		} finally { await closePair(a, b); }
	});
}

test('a full destination stops file writes, preserves the checkpoint and permits a safe restart', async ({ browser, browserName }) => {
	test.skip(browserName !== 'chromium', 'Durable desktop tier');
	test.setTimeout(95_000);
	const { a, b } = await startPair(browser);
	try {
		await storagePage(b);
		await b.evaluate(() => {
			const prototype = FileSystemWritableFileStream.prototype;
			const write = prototype.write;
			let full = false;
			prototype.write = function (data) {
				if (!full && data && typeof data === 'object' && 'position' in data && (data.position ?? 0) >= 16 * 1024 * 1024) {
					full = true;
					return Promise.reject(new DOMException('No space left', 'QuotaExceededError'));
				}
				return write.call(this, data);
			};
		});
		const original = await compare(a, b);
		const file = { name: 'Restart.wav', buffer: Buffer.alloc(19 * 1024 * 1024, 0x7e), mimeType: 'audio/wav' };
		await a.locator('input[aria-label="Select files"]').setInputFiles(file);
		await button(a, 'Send files').click();
		await button(b, 'Accept to folder').click({ timeout: 12_000 });
		await expect(b.getByText(/run out of storage/)).toBeVisible({ timeout: 18_000 });
		await expect(b.getByText('Transfer complete', { exact: true })).toHaveCount(0);
		await expect.poll(() => checkpointCount(b)).toBe(16);
		await compareAgain(a, b, original);
		await button(b, 'Restart in new folder').click({ timeout: 12_000 });
		for (const page of [a, b]) await expect(page.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: 24_000 });
	} finally { await closePair(a, b); }
});
