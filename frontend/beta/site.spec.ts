import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { site, startPair, compare, button, closePair } from './workspace';

test('the public site explains private transfers at narrow and wide widths', async ({ page }, info) => {
	const broken: number[] = [];
	const errors: string[] = [];
	page.on('response', (response) => { if (response.status() >= 400) broken.push(response.status()); });
	page.on('pageerror', (error) => errors.push(error.name));
	const publicPages = ['/', '/help', '/privacy', '/support', '/technical', '/verify', '/test-network', '/login'];
	for (const path of publicPages) {
		const response = await page.goto(site + path);
		expect(response?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		const symbolsLoaded = await page.evaluate(async () => {
			const faces = await document.fonts.load('16px "Figtree Variable"', '→↗');
			return faces.length > 0 && faces.every((face) => face.status === 'loaded');
		});
		expect(symbolsLoaded, 'Local symbol font on ' + path).toBe(true);
		if (path === '/login') await expect(page.getByRole('link', { name: /Continue with email/ })).toBeVisible();
		if (path === '/') {
			await expect(page.getByText(/third-party file server/)).toBeVisible();
			await expect(page.locator('.hero .lead')).toHaveText('Just your browser. Private. Secure. No cloud.');
			await page.getByRole('button', { name: 'Projects', exact: true }).click();
			await expect(page.getByRole('link', { name: /How to send folders/ })).toHaveAttribute('href', '/help#project-folders');
			await page.getByRole('button', { name: 'Disc images' }).click();
			await expect(page.getByText(/ISO, DMG, IMG/)).toBeVisible();
			await page.getByRole('button', { name: 'Audio', exact: true }).click();
			await expect(page.getByText(/WAV, AIFF, FLAC/)).toBeVisible();
			await expect(page.locator('#hero-title')).toHaveText('Send files direct.');
			await expect(page.getByRole('button', { name: '1 Invite', exact: true })).toHaveAttribute('aria-pressed', 'true');
			await page.getByRole('button', { name: '2 Accept', exact: true }).click();
			await expect(page.getByText(/filenames stay private/)).toBeVisible();
			await page.getByRole('button', { name: '3 Transfer', exact: true }).click();
			await expect(page.getByText(/each file arrived intact/)).toBeVisible();
			await page.getByText('Can I take back a file I’ve sent?').click();
			await expect(page.getByText(/they control their copy/)).toBeVisible();
			await expect(page.getByRole('link', { name: 'Send files' })).toHaveAttribute('href', '/app');
			await expect(page.getByRole('link', { name: 'Receive files' })).toHaveAttribute('href', '/join');
		}
		for (const width of [320, 390, 768, 1024, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			await page.evaluate(() => window.scrollTo(0, 0));
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
			expect(overflow, path + ' at ' + width).toBe(false);
			if (process.env.BETA_PREVIEWS === '1' && (width === 390 || width === 1440)) {
				await mkdir('../.artifacts/beta/screens', { recursive: true });
				await page.screenshot({ path: '../.artifacts/beta/screens/' + info.project.name + '-' + (path.slice(1) || 'home') + '-' + width + '.png', animations: 'disabled', fullPage: false });
			}
		}
	}
	expect(errors).toEqual([]);
	expect(broken).toEqual([]);
});

test('disc image guidance appears before the recipient accepts', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		await compare(a, b);
		await a.locator('input[aria-label="Select files"]').setInputFiles({
			name: 'sample.ISO', buffer: Buffer.from('Test'), mimeType: 'application/octet-stream'
		});
		await button(a, 'Send files').click();
		await expect(b.getByText(/before mounting a disc image/)).toBeVisible();
		await expect(button(b, 'Accept files')).toBeVisible();
	} finally { await closePair(a, b); }
});

test('Technology navigation follows the article and links to each heading', async ({ page }) => {
	await page.goto(site + '/technical');
	const links = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
	const headings = page.locator('article h2');
	await expect(headings).toHaveCount(7);
	await expect(links).toHaveText(await headings.allTextContents());
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 900 });
		for (const [i, heading] of (await headings.all()).entries()) {
			const hash = '#' + await heading.getAttribute('id');
			await expect(links.nth(i)).toHaveAttribute('href', hash);
			await links.nth(i).click();
			await expect.poll(() => new URL(page.url()).hash).toBe(hash);
			await expect(heading).toBeInViewport({ ratio: 1 });
		}
	}
	const panels = page.locator('article details');
	await expect(panels).toHaveCount(5);
	for (const panel of await panels.all()) {
		await panel.locator('summary').click();
		await expect(panel).toHaveJSProperty('open', true);
	}
	await page.setViewportSize({ width: 320, height: 900 });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('How it works links to the transfer steps in reading order', async ({ page }) => {
	await page.goto(site + '/help');
	const links = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
	const headings = page.locator('article h2');
	await expect(headings).toHaveCount(9);
	await expect(links).toHaveText(await headings.allTextContents());
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 900 });
		for (const [index, heading] of (await headings.all()).entries()) {
			const hash = '#' + await heading.getAttribute('id');
			await expect(links.nth(index)).toHaveAttribute('href', hash);
			await links.nth(index).click();
			await expect.poll(() => new URL(page.url()).hash).toBe(hash);
			await expect(heading).toBeInViewport({ ratio: 1 });
		}
	}
	for (const id of ['project-folders', 'connection']) {
		await page.goto(site + '/help#' + id);
		await expect(page.locator('#' + id)).toBeInViewport();
	}
});
