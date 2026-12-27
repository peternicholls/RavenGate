import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { signIn, site } from './workspace';

test('Tailnet help opens independently of opt-in, fits the screen, and links to the guide', async ({ page }) => {
	await signIn(page, 'apple');
	const trigger = page.getByRole('button', { name: 'About Tailnet Mode' });
	const checkbox = page.getByRole('checkbox', { name: 'Use Tailnet Mode' });
	const panel = page.getByRole('dialog', { name: 'What is Tailnet Mode?' });
	for (const width of [1440, 390, 320]) {
		await page.setViewportSize({ width, height: width > 600 ? 900 : 740 });
		await trigger.scrollIntoViewIfNeeded();
		await trigger.click();
		await expect(panel).toBeVisible();
		await expect(trigger).toHaveAttribute('aria-expanded', 'true');
		await expect(checkbox).not.toBeChecked();
		const rect = await panel.boundingBox();
		if (!rect) throw new Error('Tailnet help is missing');
		expect(rect.x).toBeGreaterThanOrEqual(0);
		expect(rect.y).toBeGreaterThanOrEqual(0);
		expect(rect.x + rect.width).toBeLessThanOrEqual(width);
		expect(rect.y + rect.height).toBeLessThanOrEqual(page.viewportSize()!.height);
		await expect(panel.getByText(/Tailscale may relay/)).toBeVisible();
		if (process.env.BETA_PREVIEWS === '1') {
			await mkdir('../.artifacts/beta/screens', { recursive: true });
			await page.screenshot({ path: '../.artifacts/beta/screens/tailnet-' + width + '.png',
				// Hide account details underneath the native top-layer dialog.
				style: '.account strong, section[aria-label="Recent transfers"] { visibility: hidden !important; }'  });
		}
		await page.keyboard.press('Escape');
		await expect(panel).toHaveCount(0);
		await expect(trigger).toBeFocused();
	}
	await trigger.press('Enter');
	await expect(panel).toBeVisible();
	const issues = await new AxeBuilder({ page }).include('.tailnet-info').withTags(['wcag2a', 'wcag2aa']).analyze();
	expect(issues.violations.map((finding) => finding.id)).toEqual([]);
	const guide = page.waitForEvent('popup');
	await panel.getByRole('link', { name: 'Read the Tailnet user guide' }).click();
	const article = await guide;
	await expect(article).toHaveURL(site + '/help#tailnet');
	await expect(article.locator('#tailnet')).toBeInViewport();
	await article.close();
	await expect(checkbox).not.toBeChecked();
	await page.getByRole('heading', { name: 'Transfer workspace' }).click();
	await expect(panel).toHaveCount(0);
	await checkbox.check();
	await trigger.click();
	await panel.getByRole('button', { name: 'Close Tailnet information' }).click();
	await expect(panel).toHaveCount(0);
	await expect(checkbox).toBeChecked();
	await expect(page.getByRole('button', { name: 'Create invitation' })).toBeDisabled();
});
