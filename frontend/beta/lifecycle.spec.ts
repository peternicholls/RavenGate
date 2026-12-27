import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { startPair, closePair, compare, button } from './workspace';

for (const role of ['sender', 'recipient'] as const) {
	test('six seconds of suspended ' + role + ' page execution preserves file integrity', async ({ browser, browserName }) => {
		test.skip(browserName !== 'chromium', 'Chromium execution pause');
		const { a, b } = await startPair(browser);
		try {
			const suspended = role === 'sender' ? a : b;
			const control = await suspended.context().newCDPSession(suspended);
			await compare(a, b);
			const payload = Buffer.alloc(12 * 1024 * 1024 + 37, 0x36);
			await a.getByLabel('Select files', { exact: true }).setInputFiles({
				name: 'session-test.bin', mimeType: 'application/octet-stream', buffer: payload
			});
			await a.getByText('Transfer settings', { exact: true }).click();
			const limit = a.getByRole('slider', { name: 'Upload limit' });
			await limit.press('Home');
			await button(a, 'Send files').click();
			await button(b, 'Accept files').click();
			await expect.poll(() => b.getByRole('progressbar').evaluate((bar) => (bar as HTMLProgressElement).value))
				.toBeGreaterThanOrEqual(1_048_576);
			// Headless Chrome can keep a tab visible and ignore a freeze
			// request. Pause JavaScript explicitly and measure the gap. This
			// does not model OS sleep or discarding a background tab.
			const indicator = await suspended.evaluateHandle(() => {
				const monitor = { last: performance.now(), longest: 0, timer: 0 };
				monitor.timer = window.setInterval(() => {
					const now = performance.now();
					monitor.longest = Math.max(monitor.longest, now - monitor.last);
					monitor.last = now;
				}, 25);
				return monitor;
			});
			await control.send('Debugger.enable');
			const paused = new Promise<void>((resolve) => control.once('Debugger.paused', () => resolve()));
			await control.send('Debugger.pause');
			try {
				await paused;
				await wait(6000);
			} finally {
				await control.send('Debugger.resume');
				await control.send('Debugger.disable');
				await control.detach();
			}
			await expect.poll(() => indicator.evaluate((state) => state.longest)).toBeGreaterThanOrEqual(5900);
			await indicator.evaluate((state) => window.clearInterval(state.timer));
			await indicator.dispose();
			await limit.press('End');
			for (const page of [a, b]) await expect(page.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: 30_000 });
			const downloaded = b.waitForEvent('download');
			await button(b, 'Download session-test.bin').click();
			const data = await readFile(await (await downloaded).path());
			expect(createHash('sha256').update(data).digest('hex')).toBe(createHash('sha256').update(payload).digest('hex'));
		} finally { await closePair(a, b); }
	});
}
