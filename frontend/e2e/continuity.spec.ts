import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openGate, pair, Person } from './support';

const problemsOf = (...people: Person[]) =>
	Promise.all(people.map((person) => expect(person.text('error')).toHaveCount(0)));

function countStreams(page: Page): { open: () => number; total: () => number } {
	let open = 0;
	let total = 0;
	const isStream = (address: string) => address.endsWith('/signal/stream');
	page.on('request', (request) => {
		if (isStream(request.url())) (open++, total++);
	});
	page.on('requestfinished', (request) => void (isStream(request.url()) && open--));
	page.on('requestfailed', (request) => void (isStream(request.url()) && open--));
	return { open: () => open, total: () => total };
}

test('tabs in one browser share one connection', async ({ browser }) => {
	const { ann, bob } = await pair(browser);
	const second = await bob.another();
	const third = await bob.another();
	const streams = [second, third].map((tab) => countStreams(tab.page));
	await Promise.all([second.press('Reconnect'), third.press('Reconnect')]);

	await ann.press('Send candidate');
	await Promise.all([bob, second, third].map((tab) => tab.waitFor('ice_candidate')));
	await expect(bob.text('status')).toHaveText('streaming');
	await expect(second.text('status')).toHaveText('following');
	expect(streams.map((stream) => stream.total())).toEqual([0, 0]);
	await problemsOf(ann, bob, second, third);
	await Promise.all([ann.context.close(), bob.context.close()]);
});

test('two browsers with the same user leave one stream open', async ({ browser }) => {
	const { share, ann, bob } = await pair(browser);
	const other = await Person.open(browser, share, 'receiver');
	await other.press('Reconnect');

	await expect(other.text('status')).toHaveText('streaming');
	await expect(bob.text('status')).not.toHaveText('streaming');
	await expect(bob.page.getByRole('button', { name: 'Use this tab' })).toBeVisible();
	const before = countStreams(bob.page);
	await bob.page.waitForTimeout(5_000);
	expect(before.total()).toBe(0);
	await expect(other.text('status')).toHaveText('streaming');

	await bob.press('Use this tab');
	await expect(bob.text('status')).toHaveText('streaming');
	await expect(other.page.getByRole('button', { name: 'Use this tab' })).toBeVisible();
	await problemsOf(ann, bob, other);
	await Promise.all([ann, bob, other].map((person) => person.context.close()));
});

test('another tab takes over before setup starts', async ({ browser }) => {
	const share = randomUUID();
	const ann = await Person.open(browser, share, 'sender');
	await ann.press('Create share');
	const code = (await ann.text('code').textContent())!;
	const second = await ann.another();
	await second.press('Reconnect');
	await expect(second.text('status')).toHaveText('following');

	await ann.page.close();
	await expect(second.text('status')).toHaveText('streaming');
	const bob = await Person.open(browser, share, 'receiver');
	await bob.page.getByLabel('Join code').fill(code);
	await bob.press('Ask to join');
	await second.press('Approve');
	await bob.waitFor('sdp_offer');
	await expect(second.text('offers')).toHaveText('1');
	await problemsOf(second, bob);
	await Promise.all([second.context.close(), bob.context.close()]);
});

test('another tab takes over during unfinished setup and starts a new attempt', async ({ browser }) => {
	const { ann, bob } = await pair(browser);
	const second = await ann.another();
	await second.press('Reconnect');
	await expect(second.text('status')).toHaveText('following');
	await second.page.waitForTimeout(300);

	await ann.page.close();
	await expect(second.text('offers')).toHaveText('2');
	await bob.waitFor('sdp_offer', 2);
	await expect(bob.text('attempt')).toHaveText('2');
	await bob.press('Send answer');
	await second.waitFor('sdp_answer');
	await problemsOf(second, bob);
	await Promise.all([second.context.close(), bob.context.close()]);
});

test('a refreshed page starts one new attempt', async ({ browser }) => {
	const { ann, bob } = await pair(browser);
	await ann.page.reload();
	await ann.press('Reconnect');
	await expect(ann.text('offers')).toHaveText('2');
	await bob.waitFor('sdp_offer', 2);
	await problemsOf(ann, bob);
	await Promise.all([ann.context.close(), bob.context.close()]);
});

for (const block of ['refused', 'silent'] as const) {
	test(`changes to polling by itself when streams are ${block}`, async ({ browser }) => {
		const { ann, bob } = await pair(browser);
		await bob.page.route('**/signal/stream', (route) =>
			// A silent proxy accepts the request and passes nothing on.
			block === 'refused' ? route.abort('connectionrefused') : undefined
		);
		const started = Date.now();
		// Interrupt the open stream without a page change.
		await bob.page.evaluate(() => (window as never as { ravengate: { useThisTab(): void } }).ravengate.useThisTab());
		await expect(bob.text('status')).toHaveText('polling', { timeout: 40_000 });
		await ann.press('Send candidate');
		await bob.waitFor('ice_candidate');
		// The 10-second target is provisional, so it is reported and does not fail the test.
		console.log(`moved to polling and received a message after ${Date.now() - started} ms (${block})`);
		await problemsOf(ann, bob);
		await Promise.all([ann.context.close(), bob.context.close()]);
	});
}

test('an exchange works by polling alone', async ({ browser }) => {
	const { share, ann, bob } = await pair(browser, ['poll', 'poll']);
	const streams = [countStreams(ann.page), countStreams(bob.page)];
	await bob.press('Send answer');
	await ann.waitFor('sdp_answer');
	await Promise.all([ann.press('Confirm match'), bob.press('Confirm match')]);
	await Promise.all([ann.waitFor('sas_confirm'), bob.waitFor('sas_confirm')]);
	openGate(share);
	await bob.press('Report completion');
	await ann.waitFor('transfer_complete');
	expect(streams.map((stream) => stream.total())).toEqual([0, 0]);
	await Promise.all([ann.context.close(), bob.context.close()]);
});

for (const who of ['sender', 'receiver'] as const) {
	test(`the ${who} leaves after three failed recoveries and the other person is told`, async ({ browser }) => {
		const { ann, bob } = await pair(browser);
		const [failing, other] = who === 'sender' ? [ann, bob] : [bob, ann];
		// Every stream now reports an item that follows one this page never received.
		await failing.page.route('**/signal/stream', (route) =>
			route.fulfill({
				contentType: 'text/event-stream',
				body: `id: 9000\nevent: item\ndata: ${JSON.stringify({ position: 9000, previous_position: 8000, kind: 'control', body: { type: 'share_locked' } })}\n\n`
			})
		);
		await failing.page.evaluate(() => (window as never as { ravengate: { useThisTab(): void } }).ravengate.useThisTab());

		await expect(failing.text('error')).toContainText('could not be repaired', { timeout: 20_000 });
		await expect(failing.text('status')).toHaveText('stopped');
		await expect(other.text('notice')).toHaveText(who === 'sender' ? "The sender's connection failed." : 'The other person left.');
		await Promise.all([ann.context.close(), bob.context.close()]);
	});
}

/** A pair that has confirmed, reported a direct connection and stepped back. */
async function directPair(browser: Browser) {
	const people = await pair(browser);
	const { ann, bob } = people;
	await bob.press('Send answer');
	await ann.waitFor('sdp_answer');
	const streams = [countStreams(ann.page), countStreams(bob.page)];
	// Reported early on purpose: neither client may step back before both people have confirmed.
	await Promise.all([ann.press('Connected directly'), bob.press('Connected directly')]);
	await ann.press('Confirm match');
	await bob.waitFor('sas_confirm');
	await expect(ann.text('status')).toHaveText('streaming');
	await bob.press('Confirm match');
	await Promise.all([ann, bob].map((person) => expect(person.text('status')).toHaveText('direct')));
	return { ...people, streams };
}

test('connected people hold no connection, and one lost connection starts one new attempt', async ({ browser }) => {
	test.setTimeout(150_000);
	const { ann, bob, streams } = await directPair(browser);
	const before = streams.map((stream) => stream.total());
	await ann.page.waitForTimeout(5_000);
	expect(streams.map((stream) => stream.total())).toEqual(before);

	await ann.press('Direct connection lost');
	await expect(ann.text('offers')).toHaveText('1,2');
	await expect(ann.text('status')).toHaveText('streaming');
	// Bob's side still seems to work, so his client learns of it from its next check-in.
	await bob.waitFor('sdp_offer', 2, 75_000);
	await expect(bob.text('attempt')).toHaveText('2');
	await expect(bob.text('status')).toHaveText('streaming');
	await bob.press('Send answer');
	await ann.waitFor('sdp_answer', 2);
	await expect(ann.text('offers')).toHaveText('1,2');
	await problemsOf(ann, bob);
	await Promise.all([ann.context.close(), bob.context.close()]);
});

test('both people reporting the same loss start one new attempt', async ({ browser }) => {
	const { ann, bob } = await directPair(browser);
	await Promise.all([ann.press('Direct connection lost'), bob.press('Direct connection lost')]);
	await bob.waitFor('sdp_offer', 2);
	await expect(ann.text('offers')).toHaveText('1,2');
	await Promise.all([ann, bob].map((person) => expect(person.text('attempt')).toHaveText('2')));
	await problemsOf(ann, bob);
	await Promise.all([ann.context.close(), bob.context.close()]);
});

test('reloading a page that had stepped back starts one new attempt', async ({ browser }) => {
	const { ann, bob } = await directPair(browser);
	await bob.page.reload();
	await bob.press('Reconnect');
	await expect(bob.text('attempt')).toHaveText('2');
	// Ann's browser notices the loss too, after the attempt has already moved on.
	await ann.press('Direct connection lost');
	await expect(ann.text('offers')).toHaveText('1,2');
	await bob.waitFor('sdp_offer');
	await expect(bob.text('attempt')).toHaveText('2');
	await problemsOf(ann, bob);
	await Promise.all([ann.context.close(), bob.context.close()]);
});

test('a second browser takes over from one that had stepped back', async ({ browser }) => {
	const { share, ann, bob, streams } = await directPair(browser);
	const other = await Person.open(browser, share, 'receiver');
	await other.press('Reconnect');
	await expect(other.text('status')).toHaveText('streaming');
	await expect(other.text('attempt')).toHaveText('2');

	const before = streams[1].total();
	const polled = bob.page.waitForResponse((response) => response.url().endsWith('/signal/poll'));
	await bob.press('Direct connection lost');
	await polled;
	// Each poll is answered at once, so the status alternates between polling and waiting for the next one.
	await bob.page.waitForTimeout(5_000);
	await expect(bob.text('status')).toHaveText(/^(polling|waiting)$/);
	expect(streams[1].total()).toBe(before);
	await expect(other.text('status')).toHaveText('streaming');

	// The page is told, so the user can take the connection back.
	await bob.press('Use this tab');
	await expect(bob.text('status')).toHaveText('streaming');
	await problemsOf(ann, bob, other);
	await Promise.all([ann, bob, other].map((person) => person.context.close()));
});
