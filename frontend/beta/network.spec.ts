import { test, expect, type Page } from '@playwright/test';
import { startPair, closePair, button } from './workspace';

test('the public network test reports local discovery without making an invitation', async ({ page }) => {
	const sends: string[] = [];
	page.on('request', (request) => {
		if (request.method() !== 'GET') sends.push(request.resourceType());
	});
	await page.goto('/test-network');
	await page.getByRole('button', { name: /Run network test/ }).click();
	await expect(page.getByRole('button', { name: /Run again/ })).toBeVisible({ timeout: 16_000 });
	await page.getByText('Technical details', { exact: true }).click();
	await expect(page.getByText('STUN discovery not configured')).toBeVisible();
	await expect(page.getByText(/Local candidates (found|not found)/)).toBeVisible();
	expect(sends).toEqual([]);
});

// A disposable test page receives no usable routes. Do not change the browser's
// network settings, authentication, real signaling or the application timers.
async function noRoutes(page: Page) {
	await page.evaluate(() => {
		const prototype = RTCPeerConnection.prototype;
		const add = prototype.addIceCandidate;
		const set = prototype.setRemoteDescription;
		const useDescription: (this: RTCPeerConnection, value: RTCSessionDescriptionInit) => Promise<void> = set;
		prototype.addIceCandidate = async () => {};
		prototype.setRemoteDescription = function (this: RTCPeerConnection, description: RTCSessionDescriptionInit) {
			const sdp = description.sdp?.replace(/^a=candidate:[^\r\n]*(?:\r?\n)?/gm, '');
			return useDescription.call(this, { type: description.type, sdp });
		} as typeof set;
		window.addEventListener('restore-routes', () => {
			prototype.addIceCandidate = add;
			prototype.setRemoteDescription = set;
		}, { once: true });
	});
}

test('blocked routes end with help and retry, then both people can compare a new connection', async ({ browser }) => {
	test.setTimeout(150_000);
	const { a, b } = await startPair(browser);
	try {
		const pages = [a, b];
		await Promise.all(pages.map(noRoutes));
		await button(a, 'Approve').click();
		await Promise.all(pages.map(async (page) => {
			await expect(page.getByRole('heading', { name: 'Unable to connect' })).toBeVisible({ timeout: 100_000 });
			await expect(page.getByText('Direct connection could not be established. Your network may be blocking peer-to-peer connections.', { exact: true })).toBeVisible();
			await expect(page.getByRole('link', { name: 'Test your network' })).toHaveAttribute('href', '/test-network');
			await expect(page.getByRole('link', { name: 'What can I do?' })).toHaveAttribute('href', /^(\/help)(#.*)?$/);
			await expect(page.getByText('Connection verified')).toHaveCount(0);
			await expect(page.getByTestId('sas')).toHaveCount(0);
			await expect(page.getByRole('button', { name: /relay/i })).toHaveCount(0);
			await page.evaluate(() => window.dispatchEvent(new Event('restore-routes')));
		}));
		await Promise.all(pages.map((page) => button(page, 'Try again').click()));
		await Promise.all(pages.map((page) => expect(page.getByTestId('sas')).toBeVisible({ timeout: 25_000 })));
		const [first, second] = await Promise.all(pages.map((page) => page.getByTestId('sas').innerText()));
		expect(first === second && /^[A-Z2-7]{4} [A-Z2-7]{4}$/.test(first)).toBe(true);
		await button(a, 'Codes match').click();
		await expect(a.getByText(/You confirmed/)).toBeVisible();
		await button(b, 'Codes match').click();
		for (const page of pages) await expect(page.getByText('Connection verified')).toBeVisible();
	} finally { await closePair(a, b); }
});

test('a failed browser check offers retry without blaming the network', async ({ page }) => {
	await page.goto('/test-network');
	await page.evaluate(() => {
		const original = RTCPeerConnection.prototype.createOffer;
		RTCPeerConnection.prototype.createOffer = function (): Promise<never> {
			RTCPeerConnection.prototype.createOffer = original;
			return Promise.reject(new Error('Unavailable'));
		};
	});
	await page.getByRole('button', { name: /Run network test/ }).click();
	const message = page.getByText(/browser couldn’t run the test/);
	await expect(message).toBeVisible();
	await expect(page.getByText(/Direct transfer may fail/)).toHaveCount(0);
	await page.getByRole('button', { name: /Run again/ }).click();
	await expect(message).toHaveCount(0);
});
