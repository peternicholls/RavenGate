import { setTimeout as wait } from 'node:timers/promises';
import type { Page, Locator } from '@playwright/test';
import { site } from './origin';

/** Honour an actual login-start rate limit when several local suites share
 * one address. Never replay a callback or a form, or wait away other errors. */
export async function openSignIn(page: Page, provider: string, link?: Locator) {
	if (!['email', 'register', 'google', 'apple'].includes(provider)) throw new Error('Unknown test provider.');
	const url = site + '/auth/login/' + provider;
	const response = link
		? (await Promise.all([page.waitForResponse((res) => res.url() === url), link.click({ timeout: 12_000 })]))[0]
		: await page.goto(url);
	if (response?.status() !== 429 || response.url() !== url) return;
	const seconds = Number(await response.headerValue('retry-after'));
	if (!Number.isInteger(seconds) || seconds < 1 || seconds > 60)
		throw new Error('The local sign-in service is rate-limited without a usable retry interval.');
	console.log('Local sign-in limit reached. Waiting ' + seconds + ' seconds before a single retry.');
	await wait(seconds * 1000 + 300);
	if ((await page.goto(url))?.status() === 429) throw new Error('The local sign-in service is still rate-limited.');
}
