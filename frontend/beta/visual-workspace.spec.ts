import { expect, test } from '@playwright/test';

test('workspace edits keep focus, errors and confirmation with the selected item', async ({ page }) => {
	await page.route('**/api/session', route => route.fulfill({ json: {
		csrf: 'fixture', providers: ['email'], registration: false,
		user: { id: '1', email: 'test@example.invalid', expiresAt: Date.now() + 3600000 }
	} }));
	await page.route('**/api/shares', route => route.fulfill({ json: {
		shares: ['aaaaaaaa', 'bbbbbbbb'].map(shareId => ({
			shareId, role: 'sender', status: 'open', expiresAt: Date.now() + 3600000, tailnet: true
		}))
	} }));
	await page.goto('/app');
	const button = (name: string) => page.getByRole('button', { name, exact: true });
	const select = () => page.getByLabel('Select files', { exact: true }).setInputFiles(
		['A', 'B', 'C'].map(name => ({ name, mimeType: 'text/plain', buffer: Buffer.from('abc') }))
	);
	await select();
	await button('Remove B').press('Enter');
	await expect(button('Remove C')).toBeFocused();
	await button('Remove C').press('Enter');
	await expect(button('Remove A')).toBeFocused();
	await button('Remove A').press('Enter');
	await expect(button('Choose files')).toBeFocused();
	await select();
	await button('Clear all').press('Enter');
	await expect(button('Choose files')).toBeFocused();

	await button('Reopen').first().click();
	await page.getByRole('checkbox', { name: /Both devices/ }).check();
	await button('Close').last().click();
	await expect(button('Continue with Tailnet')).toHaveCount(0);
	await expect(page.getByText(/Close sending invitation bbbbbbbb/)).toBeVisible();
	await button('Keep open').click();
	await expect(button('Close').last()).toBeFocused();
	await button('Reopen').first().click();
	await expect(button('Continue with Tailnet')).toBeDisabled();

	await button('Receive files').click();
	const field = page.getByLabel('Invitation link');
	await field.fill('incomplete');
	await button('Check invitation').click();
	await expect(field).toHaveAccessibleDescription(/Paste the full invitation link/);
	await expect(field).toHaveValue('incomplete');
	await field.fill('edited');
	await expect(page.getByRole('alert')).toHaveCount(0);
});
