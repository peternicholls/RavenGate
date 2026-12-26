import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { pair, Person } from './support';

/*
| A long exchange between two real browser clients, interrupted again and again. Every message that
| the service accepted must be applied by the other person exactly once.
*/

const MINUTES = Number(process.env.SIGNALING_SOAK_MINUTES);
const OUTPUT = fileURLToPath(new URL('../../.artifacts/signaling/', import.meta.url));
/** Within the allowance of 200 candidates for each person. */
const MESSAGES_EACH = 190;
const INTERRUPT_EVERY_MS = 12_000;

type Client = {
	sendCandidates(candidates: object[]): Promise<{ status: string; sent: number }>;
	useThisTab(): void;
};

/** Follows one person across page refreshes. */
class Follower {
	accepted: string[] = [];
	applied: string[] = [];
	next = 0;

	constructor(
		readonly name: string,
		public person: Person
	) {
		this.watch();
	}

	readonly faults: string[] = [];

	watch(): void {
		this.person.page.on('pageerror', (error) => this.faults.push(`${this.name}: ${error.message}`));
	}

	/** Sends in the background, as a real page would, and notes what the service accepted. */
	send(): Promise<void> {
		const id = `${this.name}-${this.next++}`;
		return this.person.page
			.evaluate(async (id) => {
				const client = (window as unknown as { ravengate: Client }).ravengate;
				return client.sendCandidates([{ candidate: id }]);
			}, id)
			.then((outcome) => {
				if (outcome.status === 'accepted') this.accepted.push(id);
				else this.faults.push(`${id}: ${outcome.status}`);
			});
	}

	/** Everything applied so far, including on earlier pages. */
	async read(): Promise<string[]> {
		const onPage = await this.person.page
			.locator('[data-testid=applied] li[data-type=ice_candidate]')
			.evaluateAll((items) => items.map((item) => /"candidate":"([^"]+)"/.exec(item.textContent!)![1]));
		return [...this.applied, ...onPage];
	}

	async refresh(): Promise<void> {
		this.applied = await this.read();
		await this.person.page.reload();
		await this.person.press('Reconnect');
	}
}

test('a long exchange with repeated interruptions', async ({ browser }) => {
	test.setTimeout((MINUTES + 3) * 60_000);
	const { ann, bob } = await pair(browser);
	const people = [new Follower('ann', ann), new Follower('bob', bob)];
	const partner = (one: Follower) => people[1 - people.indexOf(one)];
	const sending = new Set<Promise<void>>();
	const interruptions: Record<string, number> = {};

	const everythingArrived = async () => {
		await Promise.all(sending);
		await expect
			.poll(async () => people.map((one) => one.accepted.length).join() === (await Promise.all(people.map(async (one) => (await partner(one).read()).length))).join(), { timeout: 60_000 })
			.toBe(true);
	};

	const kinds: Record<string, (one: Follower) => Promise<void>> = {
		'network lost for 3 seconds': async (one) => {
			await one.person.context.setOffline(true);
			await one.person.page.waitForTimeout(3_000);
			await one.person.context.setOffline(false);
		},
		'stream cut': async (one) => {
			await one.person.page.evaluate(() => (window as unknown as { ravengate: Client }).ravengate.useThisTab());
		},
		'answers to sent messages lost': async (one) => {
			// The service accepts these, but the page never hears, so it must send them again.
			let left = 2;
			await one.person.page.route('**/signal/messages', async (route) => {
				if (left-- > 0) {
					await route.fetch();
					await route.abort('connectionreset');
				} else await route.continue();
			});
			await one.person.page.waitForTimeout(4_000);
			await one.person.page.unroute('**/signal/messages');
		},
		'streams blocked for 6 seconds': async (one) => {
			await one.person.page.route('**/signal/stream', (route) => route.abort('connectionrefused'));
			await one.person.page.evaluate(() => (window as unknown as { ravengate: Client }).ravengate.useThisTab());
			await one.person.page.waitForTimeout(6_000);
			await one.person.page.unroute('**/signal/stream');
			await one.person.page.evaluate(() => (window as unknown as { ravengate: Client }).ravengate.useThisTab());
		},
		// A refresh starts a new setup attempt, which replaces undelivered messages. So wait for them first.
		'page refreshed': async (one) => {
			await everythingArrived();
			await one.refresh();
			await expect.poll(async () => (await people[0].person.text('offers').textContent()) !== '' && (await people[0].person.text('attempt').textContent()) === (await people[1].person.text('attempt').textContent()), { timeout: 20_000 }).toBe(true);
			await people[1].person.page.waitForTimeout(1_500);
		}
	};
	const order = Object.keys(kinds);

	const started = Date.now();
	const length = MINUTES * 60_000;
	const pause = Math.max(length / MESSAGES_EACH, 1_500);
	let interruption: Promise<void> | undefined;
	let paused = false;
	let count = 0;
	let nextInterruption = started + INTERRUPT_EVERY_MS / 2;

	while (Date.now() - started < length) {
		if (!interruption && Date.now() >= nextInterruption) {
			const kind = order[count % order.length];
			const one = people[Math.floor(count / order.length) % 2];
			count++;
			interruptions[kind] = (interruptions[kind] ?? 0) + 1;
			paused = kind === 'page refreshed';
			interruption = kinds[kind](one).finally(() => {
				interruption = undefined;
				paused = false;
				nextInterruption = Date.now() + INTERRUPT_EVERY_MS / 2;
			});
			interruption.catch(() => undefined);
			if (paused) await interruption;
		}
		for (const one of people) {
			if (one.next < MESSAGES_EACH) {
				const sent = one.send();
				sending.add(sent);
				void sent.finally(() => sending.delete(sent)).catch(() => undefined);
			}
		}
		await ann.page.waitForTimeout(pause);
	}
	await interruption;
	await everythingArrived().catch(() => undefined);

	const results = await Promise.all(
		people.map(async (one) => {
			const applied = await partner(one).read();
			const unique = new Set(applied);
			return {
				from: one.name,
				sent: one.accepted.length,
				applied: unique.size,
				missed: one.accepted.filter((id) => !unique.has(id)).length,
				applied_twice: applied.length - unique.size,
				in_order: applied.every((id, index) => index === 0 || Number(id.split('-')[1]) > Number(applied[index - 1].split('-')[1]))
			};
		})
	);
	const report = { minutes: MINUTES, browser: browser.version(), interruptions, results, faults: people.flatMap((one) => one.faults) };
	mkdirSync(OUTPUT, { recursive: true });
	writeFileSync(`${OUTPUT}${MINUTES >= 15 ? 'soak' : 'soak-trial'}.json`, `${JSON.stringify(report, null, 2)}\n`);
	console.log(JSON.stringify(report, null, 2));

	for (const result of results) {
		expect(result).toMatchObject({ missed: 0, applied_twice: 0, in_order: true });
		expect(result.sent).toBeGreaterThan(MINUTES * 5);
	}
	expect(report.faults).toEqual([]);
	await expect(ann.text('error')).toHaveCount(0);
	await expect(bob.text('error')).toHaveCount(0);
	await Promise.all([ann.context.close(), bob.context.close()]);
});
