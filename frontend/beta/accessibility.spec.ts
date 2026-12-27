import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { startPair, button, closePair, compare, signIn } from './workspace';
import { mkdir } from 'node:fs/promises';

async function audit(page: Page, label: string) {
	const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
	const issues = result.violations.map((v) => ({ rule: v.id, impact: v.impact, selectors: v.nodes.map((node) => node.target) }));
	expect.soft(issues, label).toEqual([]);
	expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ' viewport').toBe(true);
}

test('public pages and workspace expose usable controls at mobile and desktop widths', async ({ page }) => {
	for (const path of ['/', '/help', '/privacy', '/technical', '/verify', '/support', '/test-network', '/login']) {
		await page.goto(path);
		if (path === '/login') await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
		for (const width of [360, 1280]) {
			await page.setViewportSize({ width, height: 860 });
			await audit(page, path + ' at ' + width);
		}
	}
	await signIn(page, 'apple');
	for (const width of [320, 390, 820, 1280]) {
		await page.setViewportSize({ width, height: 900 });
		await audit(page, 'workspace at ' + width);
		if (process.env.BETA_PREVIEWS === '1') {
			await mkdir('../.artifacts/beta/screens', { recursive: true });
			await page.screenshot({ path: '../.artifacts/beta/screens/workspace-' + width + '.png', animations: 'disabled',
				mask: [page.locator('.account strong'), page.getByRole('region', { name: 'Recent transfers' })] });
		}
	}
	await button(page, 'Receive files').click();
	await audit(page, 'paste invitation');
});

test('approval and verification remain accessible to both parties', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		await audit(a, 'approve recipient');
		await audit(b, 'wait for approval');
		await compare(a, b);
		await audit(a, 'sender upload controls');
		await audit(b, 'receiver waiting');
		await a.locator('input[aria-label="Select files"]').setInputFiles({ name: 'test.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(1234) });
		await button(a, 'Send files').click();
		await expect(button(b, 'Accept files')).toBeVisible();
		await audit(b, 'review files');
		await button(b, 'Decline files').click();
		await expect(b.getByText('Transfer cancelled', { exact: true })).toBeVisible();
	} finally { await closePair(a, b); }
});
