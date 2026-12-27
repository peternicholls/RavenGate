import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';

test('the public fingerprint check reads local files and compares without disclosing inputs', async ({ page }) => {
	const payload = Buffer.from('RavenGate-local-check-2026');
	const digest = createHash('sha256').update(payload).digest('hex');
	const name = 'private-fingerprint-check-fixture.wav';
	const requests: string[] = [];
	page.on('request', (request) => {
		if (request.method() !== 'GET' || [digest, name, payload.toString()].some((value) => request.url().includes(value)))
			requests.push(request.resourceType());
	});
	await page.setViewportSize({ width: 320, height: 740 });
	await page.goto('/verify');
	const original = page.getByLabel('Original fingerprint (optional)');
	const output = page.getByLabel('Calculated fingerprint');
	const input = page.getByLabel('File to verify');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose file' }).click();
	await (await chooser).setFiles({ name, mimeType: 'audio/wav', buffer: payload });
	await expect(output).toHaveText(digest);
	await original.fill('too short');
	await expect(page.getByText(/Enter 64 characters/)).toBeVisible();
	await original.fill('0'.repeat(64));
	await expect(page.getByText(/Files differ/)).toBeVisible();
	await original.fill('  ' + digest.toUpperCase() + ' ');
	await expect(page.getByText(/Files match/)).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	const issues = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
	expect(issues.violations.map((finding) => finding.id)).toEqual([]);
	await input.setInputFiles({ name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) });
	await expect(output).toHaveText(createHash('sha256').digest('hex'));
	await expect(page.getByText(/Files differ/)).toBeVisible();
	await page.getByRole('button', { name: 'Clear' }).click();
	await expect(output).toHaveCount(0);
	await expect(original).toHaveValue('');
	await expect(page.getByText('empty.txt', { exact: true })).toHaveCount(0);
	await expect(page.getByRole('link', { name: /independent tool/ })).toHaveAttribute('href', '/technical#inspect');
	await page.reload();
	await expect(original).toHaveValue('');
	await expect(output).toHaveCount(0);
	expect(requests).toEqual([]);
});

test('the verdict and fingerprint precede all file actions', async ({ page }) => {
	await page.goto('/verify?sample=1');
	await expect(page.getByText(/Ready to compare/)).toBeVisible();
	await page.getByLabel('File to verify').setInputFiles({
		name: 'example.txt', mimeType: 'text/plain', buffer: Buffer.from('abc')
	});
	const reference = page.getByLabel('Original fingerprint (optional)');
	for (const value of ['0'.repeat(64), createHash('sha256').update('abc').digest('hex')]) {
		await reference.fill(value);
		const verdict = page.getByText(value.startsWith('0') ? /Files differ/ : /Files match/).first();
		for (const width of [1440, 1280, 1024, 768, 390]) {
			await page.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
			await page.evaluate(() => window.scrollTo(0, 0));
			await expect(verdict).toBeInViewport({ ratio: 1 });
			const box = await verdict.boundingBox();
			const output = await page.getByLabel('Calculated fingerprint').boundingBox();
			expect(box!.y + box!.height).toBeLessThan(output!.y);
			const panel = page.getByRole('region', { name: 'Local file check' });
			await expect(panel).toHaveCSS('border-top-width', '0px');
			for (const button of await panel.getByRole('button').all()) {
				expect((await button.boundingBox())!.y).toBeGreaterThan(output!.y + output!.height);
			}
		}
	}
});
