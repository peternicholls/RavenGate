import { describe, expect, it } from 'vitest';
import { HEADERS, TIMES } from '../../src/lib/signaling/protocol';
import { accept, control, harness, json, openStreamOf, pollOf, refuse, state, streamOf, until } from './support';

const waitFor = (limit: string, ms: number) => () =>
	refuse(429, 'limit_exceeded', { limit, retryable: true, retry_after_ms: ms });
const candidates = (count: number) => Array.from({ length: count }, (_, index) => ({ candidate: `${index}` }));

describe('limits that waiting can satisfy', () => {
	it('waits for the stated time, repeats the same message and keeps later ones in order', async () => {
		const { client, service, clock } = harness();
		service.messages.push(waitFor('messages', 1_200), waitFor('messages', 700));
		const outcomes = await Promise.all([client.send('sdp_offer', { sdp: 'x' }), client.sendCandidates(candidates(1)), client.send('ping', {})]);

		expect(outcomes.map((outcome) => outcome.status)).toEqual(['accepted', 'accepted', 'accepted']);
		expect(clock.waits).toEqual([1_200, 700]);
		const sent = service.sent();
		expect(sent.map((message) => message.type)).toEqual(['sdp_offer', 'sdp_offer', 'sdp_offer', 'ice_candidate', 'ping']);
		expect(new Set(sent.slice(0, 3).map((message) => message.msg_id)).size).toBe(1);
	});

	it('waits before opening another stream', async () => {
		const { client, service, clock, log } = harness();
		service.streams.push(waitFor('stream_openings', 9_000), (call) => openStreamOf(call, state('state', 0)));
		client.start();
		await until(() => client.position === 0);
		expect(clock.waits).toEqual([9_000]);
		expect(service.to('/signal/poll')).toEqual([]);
		expect(log.errors).toEqual([]);
		client.stop();
	});

	it('spaces its own messages to stay within 60 a minute', async () => {
		const { client, clock } = harness();
		const times: number[] = [];
		await Promise.all(Array.from({ length: 130 }, () => client.send('ping', {}).then(() => times.push(clock.now()))));
		for (let index = 60; index < times.length; index++) {
			expect(times[index] - times[index - 60]).toBeGreaterThanOrEqual(TIMES.rate_window_ms);
		}
	});
});

describe('limits that need the user', () => {
	it('does not retry a refused join, and lets the user try again later', async () => {
		const { client, service, clock, log } = harness('receiver');
		service.messages.push(waitFor('join_attempts', 30_000));
		expect(await client.send('share_join', { code: 'A' })).toMatchObject({
			status: 'refused',
			refusal: { limit: 'join_attempts', retry_after_ms: 30_000 }
		});
		expect([service.sent().length, clock.waits, log.errors]).toEqual([1, [], []]);
		expect((await client.send('share_join', { code: 'B' })).status).toBe('accepted');
	});

	it('does not retry when three shares are already open', async () => {
		const full = () => refuse(429, 'limit_exceeded', { limit: 'sessions' });
		const receiver = harness('receiver');
		receiver.service.messages.push(full);
		expect((await receiver.client.send('share_join', { code: 'A' })).status).toBe('refused');
		expect(receiver.service.sent()).toHaveLength(1);

		const sender = harness();
		sender.service.streams.push(full);
		sender.client.start();
		await until(() => sender.log.errors.length > 0);
		expect(sender.log.errors).toEqual(['refused']);
		expect(sender.service.calls).toHaveLength(1);
	});
});

describe('the candidate allowance', () => {
	const full = (remaining: number) => () => refuse(429, 'limit_exceeded', { limit: 'candidates', remaining });

	it('sends as many as remain, then no more, and continues the exchange', async () => {
		const { client, service, log } = harness();
		service.messages.push(accept, full(7));
		const [outcome, later] = await Promise.all([client.sendCandidates(candidates(60)), client.send('sas_confirm', { confirmed: true })]);

		expect(outcome).toEqual({ status: 'refused', sent: 27, refused: 33 });
		expect(later.status).toBe('accepted');
		const sent = service.sent();
		expect(sent.map((message) => (message.payload.candidates as unknown[] | undefined)?.length)).toEqual([20, 20, 7, undefined]);
		expect(sent[2].payload.candidates).toEqual(candidates(60).slice(20, 27));
		// Different content needs a different identifier.
		expect(sent[2].msg_id).not.toBe(sent[1].msg_id);

		expect(await client.sendCandidates(candidates(3))).toEqual({ status: 'refused', sent: 0, refused: 3 });
		expect(service.sent()).toHaveLength(4);
		expect(log.warnings).toEqual(['candidates_used_up']);
		expect([log.errors, client.status]).toEqual([[], 'waiting']);
		expect((await client.send('ping', {})).status).toBe('accepted');
	});

	it('sends nothing more when none remain', async () => {
		const { client, service } = harness();
		service.messages.push(full(0));
		expect(await client.sendCandidates(candidates(5))).toEqual({ status: 'refused', sent: 0, refused: 5 });
		expect(service.sent()).toHaveLength(1);
	});

	it('does not count a repeated answer twice', async () => {
		const { client, service } = harness();
		service.messages.push(() => json({}, 500), accept);
		expect(await client.sendCandidates(candidates(5))).toEqual({ status: 'accepted', sent: 5, refused: 0 });
		expect(new Set(service.sent().map((message) => message.msg_id)).size).toBe(1);
	});
});

describe('capacity', () => {
	const busy = (fields: object) => () => refuse(503, 'capacity', { retryable: true, ...fields });
	const claims = (calls: { headers: Headers }[]) => calls.map((call) => call.headers.get(HEADERS.claim));

	it('waits as asked when every place is taken, and does not poll in the meantime', async () => {
		const { client, service, clock, log } = harness();
		const full = busy({ retry_after_ms: 12_000 });
		service.streams.push(full, full, full, (call) => openStreamOf(call, state('state', 0)));
		client.start();
		await until(() => client.position === 0);
		expect(clock.waits).toEqual([12_000, 12_000, 12_000]);
		expect(service.to('/signal/poll')).toEqual([]);
		expect(claims(service.to('/signal/stream'))).toEqual([null, null, null, null]);
		expect(log.errors).toEqual([]);
		client.stop();
	});

	it('waits as asked when a poll finds every place taken', async () => {
		const { client, service, clock } = harness('sender', { pollOnly: true });
		service.polls.push(() => pollOf([state('state', 0)], { held: false, reason: 'capacity', retry_after_ms: 11_000 }));
		client.start();
		await until(() => service.to('/signal/poll').length === 2);
		expect(clock.waits).toEqual([11_000]);
		client.stop();
	});

	it('retries with the newest claim while an older stream closes', async () => {
		const { client, service, clock } = harness();
		const replacing = (claim: string) => busy({ reason: 'replacing', claim, retry_after_ms: 500 });
		service.streams.push(replacing('a'), replacing('b'), () => streamOf(state('state', 0)), (call) => openStreamOf(call));
		client.start();
		await until(() => service.to('/signal/stream').length === 4);
		expect(claims(service.to('/signal/stream'))).toEqual([null, 'a', 'b', null]);
		expect(clock.waits).toEqual([500, 500]);
		client.stop();
	});

	it('polls if its claim has been replaced, and does not use the claim again', async () => {
		const { client, service, log } = harness();
		service.streams.push(busy({ reason: 'replacing', claim: 'a', retry_after_ms: 500 }), () => streamOf(control(null, null, { type: 'replaced' })));
		client.start();
		await until(() => service.to('/signal/poll').length === 1);
		expect(log.controls).toEqual(['replaced']);
		client.useThisTab();
		await until(() => service.to('/signal/stream').length === 3);
		expect(claims(service.to('/signal/stream'))).toEqual([null, 'a', null]);
		client.stop();
	});
});
