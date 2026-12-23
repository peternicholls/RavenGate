import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));

export type Method = 'stream' | 'poll';
export type Role = 'sender' | 'receiver';

function signingKey(): string {
	const file = readFileSync(`${root}.artifacts/acceptance/acceptance.env`, 'utf8');
	return /^SIGNALING_TEST_PRINCIPAL_KEY=(.+)$/m.exec(file)![1];
}

export function principal(subject: string, share: string, role: Role): string {
	const body = Buffer.from(
		JSON.stringify({
			issuer: 'https://issuer.test',
			subject,
			session_expiry: Date.now() + 3_600_000,
			authenticated_at: Date.now(),
			share_id: share,
			role
		})
	).toString('base64url');
	return `${body}.${createHmac('sha256', signingKey()).update(body).digest('base64url')}`;
}

export function openGate(share: string): void {
	execFileSync(`${root}scripts/acceptance-local.sh`, ['open-gate', share], { stdio: 'pipe' });
}

/** One synthetic person using the test page. */
export class Person {
	private constructor(
		readonly context: BrowserContext,
		readonly page: Page,
		readonly address: string
	) {}

	static async open(browser: Browser, share: string, role: Role, method: Method = 'stream', subject = `${role}-${share}`) {
		const context = await browser.newContext();
		const address = `/dev/signaling#principal=${principal(subject, share, role)}${method === 'poll' ? '&method=poll' : ''}`;
		return Person.tab(context, address);
	}

	static async tab(context: BrowserContext, address: string): Promise<Person> {
		const page = await context.newPage();
		await page.goto(address);
		await expect(page.getByRole('button', { name: 'Leave' })).toBeEnabled();
		return new Person(context, page, address);
	}

	/** Opens another tab in the same browser profile. */
	another(): Promise<Person> {
		return Person.tab(this.context, this.address);
	}

	press(name: string): Promise<void> {
		return this.page.getByRole('button', { name, exact: true }).click();
	}

	text(id: string) {
		return this.page.getByTestId(id);
	}

	async applied(): Promise<string[]> {
		return this.page.locator('[data-testid=applied] li').evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.type!));
	}

	async waitFor(type: string, count = 1, timeout = 15_000): Promise<void> {
		await expect(this.page.locator(`[data-testid=applied] li[data-type=${type}]`)).toHaveCount(count, { timeout });
	}
}

/** Connects a sender and a receiver, and approves the receiver. */
export async function pair(browser: Browser, methods: [Method, Method] = ['stream', 'stream']) {
	const share = randomUUID();
	const [ann, bob] = await Promise.all([
		Person.open(browser, share, 'sender', methods[0]),
		Person.open(browser, share, 'receiver', methods[1])
	]);
	await ann.press('Create share');
	await bob.page.getByLabel('Join code').fill((await ann.text('code').textContent())!);
	await bob.press('Ask to join');
	await ann.press('Approve');
	await bob.waitFor('share_approved');
	await bob.waitFor('sdp_offer');
	return { share, ann, bob };
}
