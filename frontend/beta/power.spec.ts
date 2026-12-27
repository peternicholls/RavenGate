import { test, expect } from '@playwright/test';
import { startPair, closePair, compare, button } from './workspace';

test('the sender can limit upload speed and opt in to automatic battery pause', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		// Emulate just the power-state events. The sender, network, receiver,
		// file checks and timing are the normal signed-in application.
		await a.evaluate(() => {
			const battery = Object.assign(new EventTarget(), { charging: true });
			Object.defineProperty(navigator, 'getBattery', { configurable: true, value: async () => battery });
			window.addEventListener('change-trial-power', () => {
				battery.charging = !battery.charging;
				battery.dispatchEvent(new Event('chargingchange'));
			});
		});
		await compare(a, b);
		await a.getByText('Transfer settings', { exact: true }).click();
		const auto = a.getByRole('checkbox', { name: 'Pause on battery' });
		await expect(auto).not.toBeChecked();
		await auto.check();
		const slider = a.getByRole('slider', { name: 'Upload limit' });
		await slider.press('Home');
		for (const option of ['10 Mbps', '25 Mbps', '50 Mbps', '100 Mbps', 'Unlimited']) {
			await expect(slider).toHaveAttribute('aria-valuetext', option);
			if (option !== 'Unlimited') await slider.press('ArrowRight');
		}
		await slider.press('Home');
		await a.getByLabel('Select files', { exact: true }).setInputFiles({
			name: 'sample.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(20 * 1024 * 1024 + 11, 93)
		});
		await button(a, 'Send files').click();
		await button(b, 'Accept files').click();
		await expect(a.getByText(/Mbps · about .* left/)).toBeVisible();
		await expect(a.getByRole('progressbar', { name: 'Progress for sample.wav' })).toBeVisible();
		const switchPower = () => a.evaluate(() => window.dispatchEvent(new Event('change-trial-power')));
		await switchPower();
		await expect(a.getByText('Transfer paused', { exact: true })).toBeVisible();
		await expect(a.getByText(/Your device is on battery power/)).toBeVisible();
		await switchPower();
		await expect(button(a, 'Pause')).toBeVisible();
		await switchPower();
		await expect(button(a, 'Resume')).toBeVisible();
		await button(a, 'Resume').click();
		await expect(auto).not.toBeChecked();
		await slider.press('End');
		for (const page of [a, b]) await expect(page.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: 30_000 });
	} finally { await closePair(a, b); }
});

test('a device without a battery API has no power toggle', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		await a.evaluate(() => { Object.defineProperty(navigator, 'getBattery', { configurable: true, value: undefined }); });
		await compare(a, b);
		await a.getByText('Transfer settings', { exact: true }).click();
		await expect(a.getByRole('slider', { name: 'Upload limit' })).toBeVisible();
		await expect(a.getByRole('checkbox', { name: 'Pause on battery' })).toHaveCount(0);
	} finally { await closePair(a, b); }
});
