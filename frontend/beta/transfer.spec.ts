import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { startPair, closePair, compare, button, site } from './workspace';

const source = [
	{ name: 'Reel-07.mov', buffer: Buffer.alloc(8 * 1024 * 1024 + 37, 123), mimeType: 'video/quicktime' },
	{ name: 'Notes.txt', buffer: Buffer.from('Local beta sample text.\n'), mimeType: 'text/plain' },
	{ name: 'Empty.dat', buffer: Buffer.alloc(0), mimeType: 'application/octet-stream' }
];
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function checkDownloads(page: Page) {
	for (const file of source) {
		const next = page.waitForEvent('download', { timeout: 8000 });
		await button(page, 'Download ' + file.name).click();
		const download = await next;
		expect(download.suggestedFilename()).toBe(file.name);
		expect(hash(await readFile(await download.path()))).toBe(hash(file.buffer));
	}
}

test('approved testers send, pause, verify and download a whole batch through the site', async ({ browser }) => {
	const { a, b, invitation } = await startPair(browser);
	try {
		const requests: string[] = [];
		for (const page of [a, b]) page.on('request', (request) => {
			if (request.method() === 'POST') requests.push(request.postData() ?? '');
		});
		await compare(a, b);
		await a.getByText('Connection details').click();
		await expect(a.getByText('DTLS connected')).toBeVisible();
		await expect(a.getByText(/Direct device connection|Direct connection via a discovered address/)).toBeVisible();
		await a.locator('input[aria-label="Select files"]').setInputFiles(source);
		await a.getByText('Transfer settings', { exact: true }).click();
		await a.getByRole('slider', { name: 'Upload limit' }).press('Home');
		await expect(a.getByRole('slider', { name: 'Upload limit' })).toHaveAttribute('aria-valuetext', '10 Mbps');
		await button(a, 'Send files').click();
		await expect(b.getByText('Review files')).toBeVisible();
		await expect(b.getByText(source[0].name)).toBeVisible();
		await expect(b.getByRole('button', { name: /^Download Reel/ })).toHaveCount(0);
		await button(b, 'Accept files').click();
		await button(a, 'Pause').click({ timeout: 8000 });
		await expect(a.getByText('Transfer paused')).toBeVisible();
		await button(a, 'Resume').click();
		for (const page of [a, b]) {
			await expect(page.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: 30_000 });
			await expect(page.getByText('✓ Verified', { exact: true })).toHaveCount(source.length);
		}
		await button(b, 'New transfer').click();
		await expect(button(b, 'Return to downloads')).toBeFocused();
		await button(b, 'Return to downloads').click();
		await checkDownloads(b);
		const batchDownload = b.waitForEvent('download');
		await button(b, 'Download all as ZIP').click();
		const zipPath = await (await batchDownload).path();
		const digests = JSON.parse(execFileSync('python3', ['-c',
			'import sys,zipfile,hashlib,json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist()}))',
			zipPath], { encoding: 'utf8' }));
		expect(digests).toEqual(Object.fromEntries(source.map((file) => [file.name, hash(file.buffer)])));
		for (const body of requests) {
			expect(body.length <= 8192).toBeTruthy();
			expect(!source.some((f) => body.includes(f.name) || body.includes(hash(f.buffer)))).toBeTruthy();
		}
		for (const page of [a, b]) {
			const log = page.waitForEvent('download');
			await button(page, 'Download transfer log').click();
			const body = await readFile(await (await log).path(), 'utf8');
			const entries: Array<{ event: string; bytes?: number }> = JSON.parse(body).events;
			const events = entries.map((entry) => entry.event);
			expect(events[0]).toBe('start');
			expect(events).toContain('complete');
			if (page === a) expect(events).toEqual(expect.arrayContaining(['pause', 'resume']));
			const acknowledged = entries.filter((entry) => entry.event === 'ack').reduce((n, entry) => n + (entry.bytes ?? 0), 0);
			expect(acknowledged).toBe(source.reduce((n, file) => n + file.buffer.length, 0));
			expect(!source.some((file) => body.includes(file.name) || body.includes(hash(file.buffer)))).toBeTruthy();
			expect(body.includes('@') || body.includes(new URL(invitation).hash.slice(1).split('.')[0])).toBe(false);
		}
		await b.goto(invitation);
		await expect(b.getByRole('alert')).toBeVisible();
		await expect(button(b, 'Request access')).toHaveCount(0);
		expect(new URL(b.url()).origin).toBe(site);
	} finally { await closePair(a, b); }
});

test('a missing completion report leaves both parties unconfirmed until the receiver retries', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		await compare(a, b);
		let blocked = 0;
		await b.route('**/signal/messages', async (route) => {
			if (route.request().postDataJSON()?.type === 'transfer_complete') {
				blocked++;
				return route.fulfill({ status: 409, json: { error: { category: 'state_conflict', retryable: false, reason: 'not_ready' } } });
			}
			return route.continue();
		});
		await a.locator('input[aria-label="Select files"]').setInputFiles(source[1]);
		await button(a, 'Send files').click();
		await button(b, 'Accept files').click();
		for (const page of [a, b]) {
			await expect(button(page, 'Retry confirmation')).toBeVisible();
			await expect(page.getByText('Transfer complete', { exact: true })).toHaveCount(0);
		}
		await expect(button(b, 'Download ' + source[1].name)).toBeVisible();
		expect(blocked).toBeGreaterThan(0);
		await b.unroute('**/signal/messages');
		await button(b, 'Retry confirmation').click();
		for (const page of [a, b]) await expect(page.getByText('Transfer complete', { exact: true })).toBeVisible();
	} finally { await closePair(a, b); }
});

test('a failed local integrity check blocks completion and downloads', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		await compare(a, b);
		// Simulate a corrupted receiving device by passing an altered copy to its local worker.
		await b.evaluate(() => {
			const send = Worker.prototype.postMessage;
			Worker.prototype.postMessage = function (message: unknown) {
				return send.call(this, message instanceof Blob ? new Blob(['damaged local copy']) : message);
			};
		});
		await a.locator('input[aria-label="Select files"]').setInputFiles(source[1]);
		await button(a, 'Send files').click();
		await button(b, 'Accept files').click();
		await expect(b.getByRole('alert')).toContainText(/integrity check/);
		await expect(b.getByRole('button', { name: /^Download Notes/ })).toHaveCount(0);
		await expect(a.getByText('Transfer complete', { exact: true })).toHaveCount(0);
	} finally { await closePair(a, b); }
});
