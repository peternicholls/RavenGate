import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPair, compare, button, closePair } from './workspace';

test('a tester can create the sample locally, send it and verify the received download', async ({ browser, page }) => {
	const dir = await mkdtemp(join(tmpdir(), 'ravengate-sample-'));
	let pair: Awaited<ReturnType<typeof startPair>> | undefined;
	try {
		await page.goto('/help#sample');
		await expect(page.locator('#sample')).toBeInViewport();
		const local = page.waitForEvent('download');
		await button(page, 'Create and save test file').click();
		const source = await local;
		const name = 'RavenGate-transfer-test.bin';
		expect(source.suggestedFilename()).toBe(name);
		const path = join(dir, name);
		await source.saveAs(path);
		const bytes = await readFile(path);
		expect(bytes.length).toBe(33_554_470);
		const independent = createHash('sha256').update(bytes).digest('hex');
		await page.getByText('Expected SHA-256 fingerprint').click();
		await expect(page.getByText(independent, { exact: true })).toBeVisible();
		pair = await startPair(browser);
		const { a, b } = pair;
		await compare(a, b);
		await a.getByLabel('Select files', { exact: true }).setInputFiles(path);
		await button(a, 'Send files').click();
		await button(b, 'Accept files').click();
		await expect(b.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: 35_000 });
		const received = b.waitForEvent('download');
		await button(b, 'Download ' + name).click();
		const file = await received;
		expect(file.suggestedFilename()).toBe(name);
		const receivedPath = await file.path();
		expect(createHash('sha256').update(await readFile(receivedPath)).digest('hex')).toBe(independent);
		await page.getByRole('link', { name: /Check the received copy/ }).click();
		await expect(page.getByLabel('Original fingerprint (optional)')).toHaveValue(independent);
		await page.getByLabel('File to verify').setInputFiles(receivedPath);
		await expect(page.getByText('Files match.')).toBeVisible();
	} finally {
		if (pair) await closePair(pair.a, pair.b);
		await rm(dir, { recursive: true, force: true });
	}
});
