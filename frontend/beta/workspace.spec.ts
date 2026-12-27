import { test, expect } from '@playwright/test';
import { startPair, closePair, compare, button, site, browserPage, signIn } from './workspace';

test('a signed-out recipient can follow an invitation, approve both codes and revoke access across tabs', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		await compare(a, b);
		const other = await b.context().newPage();
		await other.goto(site + '/');
		await button(other, 'Sign out').click({ timeout: 7000 });
		await expect(b).toHaveURL(site + '/login');
		await expect(b.getByText('Connection verified')).toHaveCount(0);
	} finally { await closePair(a, b); }
});

test('Tailnet mode requires disclosure and consent from both testers', async ({ browser }) => {
	const { a, b } = await startPair(browser, true);
	try {
		await button(a, 'Decline').click();
		await expect(b.getByRole('heading', { name: 'Request declined' })).toBeVisible();
	} finally { await closePair(a, b); }
});

test('local logout stops both tabs even if the service is unreachable, then confirms on retry', async ({ browser }) => {
	const { a, b } = await startPair(browser);
	try {
		await compare(a, b);
		const other = await b.context().newPage();
		await other.goto(site + '/app');
		await expect(button(other, 'Sign out')).toBeVisible();
		await other.route('**/api/logout', (route) => route.abort());
		await button(other, 'Sign out').click({ timeout: 7000 });
		await expect(button(other, 'Retry sign out')).toBeVisible();
		await expect(b.getByText('Connection verified')).toHaveCount(0);
		await expect(b.getByText(/could not confirm sign-out/)).toBeVisible();
		await other.unroute('**/api/logout');
		await button(other, 'Retry sign out').click();
		await expect(b).toHaveURL(site + '/login');
		await expect(b.getByText('Connection verified')).toHaveCount(0);
	} finally { await closePair(a, b); }
});

test('an owner can find a waiting invitation again, reopen and close it', async ({ browser }) => {
	const sender = await browserPage(browser);
	try {
		await signIn(sender, 'google');
		await button(sender, 'Create invitation').click();
		const link = await sender.getByLabel('Invitation link').inputValue();
		const id = new URL(link).hash.slice(1).split('.')[0];
		const created = sender.context();
		await sender.close();
		const back = await created.newPage();
		await back.goto(site + '/app');
		const row = back.locator('section[aria-label="Recent transfers"] li').filter({ hasText: id.slice(0, 8) });
		await row.getByRole('button', { name: 'Reopen', exact: true }).click({ timeout: 10_000 });
		await expect(back.getByText('Waiting for a request…')).toBeVisible();
		await button(back, 'Close share').click();
		await button(back, 'Close share').click();
		await expect(back.getByRole('heading', { name: 'This share has ended' })).toBeVisible();
		await button(back, 'Start again').click();
		await expect(button(back, 'Create invitation')).toBeVisible();
		await expect(row).toHaveCount(0);
	} finally { await sender.context().close(); }
});
