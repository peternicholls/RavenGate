import { afterEach, describe, expect, it } from 'vitest';
import type { SignalingClient } from '../../src/lib/signaling/client';
import { HEADERS, TIMES, type Role } from '../../src/lib/signaling/protocol';
import {
	accept,
	control,
	hang,
	harness as create,
	json,
	message,
	openStreamOf,
	pollOf,
	refuse,
	state,
	until,
	type Call,
	type Reply
} from './support';

let client: SignalingClient | undefined;
afterEach(() => client?.stop());

const answer =
	(fields: object = {}): Reply =>
	(call) =>
		accept(call, { direct: true, waiting: false, replaced: false, next_ping_ms: TIMES.direct_ping_ms, ...fields });
const offline: Reply = () => Promise.reject(new TypeError('offline'));
const approved = { approved_request_id: 'r' };
const complete = { ...approved, setup_complete: true };

/** Ends the poll that `ready` left open. */
let finishPoll = () => {};

/** A connected client whose setup both people have confirmed. */
async function ready(role: Role = 'sender', options: Parameters<typeof create>[1] = {}) {
	const made = create(role, options);
	client = made.client;
	const first = state('state', 0, complete);
	made.service.streams.push((call) => openStreamOf(call, first));
	if (options.pollOnly) {
		made.service.polls.push(
			() => pollOf([first]),
			() => new Promise((resolve) => (finishPoll = () => resolve(pollOf([]))))
		);
	}
	made.client.start();
	await until(() => made.client.position === 0);
	return made;
}

/** A client that has stepped back. The replies answer its next check-ins, and then one stays open. */
async function steppedBack(role: Role, ...replies: Reply[]) {
	const made = await ready(role);
	made.service.messages.push(answer(), ...replies, hang);
	made.client.directConnected(1);
	await until(() => made.log.statuses.includes('direct'));
	return made;
}

const reports = (calls: Call[]) => calls.map((call) => call.headers.get(HEADERS.direct));
const turns = async (count = 20) => {
	for (let turn = 0; turn < count; turn++) await new Promise((resolve) => setImmediate(resolve));
};

describe('stepping back', () => {
	it('reports the direct connection and then closes its stream', async () => {
		const { client, service } = await steppedBack('sender');
		const [report] = service.to('/signal/messages');
		expect(JSON.parse(report.body)).toMatchObject({ type: 'ping', payload: {} });
		expect(report.headers.get(HEADERS.direct)).toBe('connected');
		expect(report.headers.get(HEADERS.negotiation)).toBe('1');
		expect(report.headers.get(HEADERS.applied)).toBe('0');
		expect(service.to('/signal/stream')).toHaveLength(1);
		expect(service.to('/signal/stream')[0].signal?.aborted).toBe(true);
		expect(client.status).toBe('direct');
	});

	it('waits until both people have confirmed', async () => {
		const made = create('sender');
		client = made.client;
		const { service, log } = made;
		let deliver = () => {};
		service.streams.push(
			(call) =>
				new Promise((resolve) => {
					deliver = () =>
						resolve(
							openStreamOf(call, state('state', 0, approved), message(1, 0, 'sas_confirm', { negotiation: 1, confirmed: true }))
						);
				})
		);
		made.client.start();
		made.client.directConnected(1);
		service.messages.push((call) => accept(call), answer(), hang);
		await made.client.send('sas_confirm', { confirmed: true });
		await turns();
		expect(reports(service.to('/signal/messages'))).toEqual([null]);
		deliver();
		await until(() => log.statuses.includes('direct'));
		expect(reports(service.to('/signal/messages')).slice(0, 2)).toEqual([null, 'connected']);
		// The report acknowledges the confirmation that made it possible.
		expect(service.to('/signal/messages')[1].headers.get(HEADERS.applied)).toBe('1');
	});

	it('keeps its stream if the report fails, and reports again later', async () => {
		const { client, service, clock, log } = await ready();
		// An ordinary ping also falls due, because the failed report acknowledged nothing.
		service.messages.push(offline, (call) => accept(call), answer(), hang);
		client.directConnected(1);
		await until(() => service.sent().length === 1);
		await turns();
		expect(client.status).toBe('streaming');
		expect(service.to('/signal/stream')[0].signal?.aborted).toBe(false);
		clock.runDelayed();
		await until(() => log.statuses.includes('direct'));
		expect(log.errors).toEqual([]);
	});

	it('lets a poll finish instead of cutting it off', async () => {
		const { client, service } = await ready('receiver', { pollOnly: true });
		await until(() => service.to('/signal/poll').length === 2);
		service.messages.push(answer(), hang);
		client.directConnected(1);
		await turns();
		const poll = service.to('/signal/poll')[1];
		expect(poll.signal?.aborted).toBe(false);
		expect(client.status).toBe('polling');
		finishPoll();
		await until(() => client.status === 'direct');
		expect(service.to('/signal/poll')).toHaveLength(2);
	});

	it('checks in at each interval and holds no connection', async () => {
		const { service, clock } = await steppedBack('receiver', answer(), answer({ next_ping_ms: 30_000 }), answer());
		await until(() => service.sent().length === 5);
		expect(reports(service.to('/signal/messages'))).toEqual(Array(5).fill('connected'));
		expect(clock.waits).toEqual([60_000, 60_000, 30_000, 60_000]);
		expect(new Set(service.sent().map((sent) => sent.msg_id)).size).toBe(5);
		expect(service.to('/signal/stream')).toHaveLength(1);
		expect(service.to('/signal/poll')).toHaveLength(0);
	});

	it('polls until everything waiting is collected, then carries on', async () => {
		const { client, service, log } = await steppedBack('sender', answer({ waiting: true }));
		const many = Array.from({ length: 50 }, (_, index) => message(index + 1, index));
		service.polls.push(
			() => pollOf(many),
			() => pollOf([message(51, 50)])
		);
		await until(() => service.sent().length === 3);
		expect(log.applied).toHaveLength(51);
		expect(service.to('/signal/poll')).toHaveLength(2);
		expect(service.to('/signal/messages')[2].headers.get(HEADERS.applied)).toBe('51');
		expect(client.status).toBe('direct');
		expect(service.to('/signal/stream')).toHaveLength(1);
	});

	it('collects at once what arrived while its stream was closing', async () => {
		const { client, service, clock } = await ready();
		service.messages.push(answer({ waiting: true }), hang);
		let waited: number | undefined;
		service.polls.push(() => {
			waited = clock.waits.length;
			return pollOf([message(1, 0)]);
		});
		client.directConnected(1);
		await until(() => client.position === 1);
		expect(waited).toBe(0);
	});
});

describe('while the service is unavailable', () => {
	it.each([[401, 'unauthenticated'], [403, 'access_denied']] as const)(
		'reports explicit authorization denial %s during a direct check-in',
		async (status, category) => {
			const denied: string[] = [];
			const made = await ready('sender', { onAuthorizationDenied: (refusal) => denied.push(refusal.category) });
			made.service.messages.push(answer(), () => refuse(status, category), hang);
			made.client.directConnected(1);
			await until(() => denied.length > 0);
			expect(denied).toEqual([category]);
		}
	);
	it('reports authorization denial while first stepping back', async () => {
		const denied: string[] = [];
		const made = await ready('sender', { onAuthorizationDenied: (refusal) => denied.push(refusal.category) });
		made.service.messages.push(() => refuse(401, 'unauthenticated'), hang);
		made.client.directConnected(1);
		await until(() => denied.length > 0);
		expect(denied).toEqual(['unauthenticated']);
	});
	it('keeps the active receiver session usable after completion is not ready', async () => {
		const made = await ready('receiver');
		let reports = 0;
		made.service.messages = Array(100).fill((call: Call) => {
			const type = JSON.parse(call.body).type;
			if (type === 'transfer_complete' && reports++ === 0) return refuse(409, 'state_conflict', { reason: 'not_ready' });
			return accept(call, { direct: true, waiting: false, next_ping_ms: 60_000 });
		});
		made.client.directConnected(1);
		await until(() => made.client.status === 'direct');
		expect(await made.client.send('transfer_complete', {})).toMatchObject({ status: 'refused', refusal: { reason: 'not_ready' } });
		expect(made.client.status).not.toBe('stopped');
		expect(await made.client.send('transfer_complete', {})).toMatchObject({ status: 'accepted' });
		expect(reports).toBe(2);
	});
	it('keeps an active receiver session after an ambiguous completion deadline', async () => {
		const made = await ready('receiver');
		let offline = true;
		made.service.messages = Array(500).fill((call: Call) => {
			const type = JSON.parse(call.body).type;
			if (type === 'transfer_complete' && offline) return Promise.reject(new TypeError('offline'));
			return accept(call, { direct: true, waiting: false, next_ping_ms: 60_000 });
		});
		made.client.directConnected(1);
		await until(() => made.client.status === 'direct');
		expect(await made.client.send('transfer_complete', {})).toEqual({ status: 'unconfirmed', outcome: 'outcome_unknown' });
		expect(made.client.status).not.toBe('stopped');
		offline = false;
		expect(await made.client.send('transfer_complete', {})).toMatchObject({ status: 'accepted' });
	});
	it('does not report a network outage as an authorization denial', async () => {
		const denied: string[] = [];
		const made = await ready('receiver', { onAuthorizationDenied: (refusal) => denied.push(refusal.category) });
		made.service.messages.push(answer(), offline, answer(), hang);
		made.client.directConnected(1);
		await until(() => made.service.sent().length >= 4);
		expect(denied).toEqual([]);
	});
	it('keeps going for five minutes without an answer, and does not leave', async () => {
		const { client, service, clock, log } = await steppedBack('receiver', ...Array(6).fill(offline), answer());
		const started = clock.now();
		await until(() => service.sent().length === 9);
		expect(clock.now() - started).toBeGreaterThan(5 * 60_000);
		// One request at each interval, and no retries between them.
		expect(clock.waits.every((wait) => wait === 60_000)).toBe(true);
		expect(client.status).toBe('direct');
		expect(log.errors).toEqual([]);
		expect(service.to('/signal/leave')).toHaveLength(0);
		expect(service.to('/signal/stream')).toHaveLength(1);
	});

	it.each<[string, Reply]>([
		['a server error', () => json({}, 500)],
		['capacity', () => refuse(503, 'capacity', { retryable: true, retry_after_ms: 5_000 })],
		['a limit', () => refuse(429, 'limit_exceeded', { limit: 'messages', retryable: true, retry_after_ms: 5_000 })],
		['an expired principal', () => refuse(401, 'unauthenticated')]
	])('waits for the next interval after %s', async (_, reply) => {
		const { client, service, clock, log } = await steppedBack('sender', reply, answer());
		await until(() => service.sent().length === 4);
		expect(clock.waits).toEqual([60_000, 60_000, 60_000]);
		expect(service.to('/signal/poll')).toHaveLength(0);
		expect(client.status).toBe('direct');
		expect(log.errors).toEqual([]);
	});

	it('asks for a current principal each time', async () => {
		let token = 0;
		const made = await ready('sender', { principal: () => `Bearer ${++token}` });
		made.service.messages.push(answer(), () => refuse(401, 'unauthenticated'), answer(), hang);
		made.client.directConnected(1);
		await until(() => made.service.sent().length === 4);
		const used = made.service.to('/signal/messages').map((call) => call.headers.get(HEADERS.principal));
		expect(new Set(used).size).toBe(4);
	});

	it('does not send an ordinary ping whose failure could stop it', async () => {
		const { service, clock, log } = await steppedBack('sender', answer({ waiting: true }));
		service.polls.push(() => pollOf([message(1, 0)]));
		await until(() => service.sent().length === 3);
		clock.runDelayed();
		await turns();
		expect(reports(service.to('/signal/messages'))).not.toContain(null);
		expect(log.errors).toEqual([]);
	});

	it('drops late candidates instead of stopping', async () => {
		const { client, service, log } = await steppedBack('sender');
		service.messages = Array(60).fill(offline);
		expect(await client.sendCandidates([{ candidate: 'late' }])).toMatchObject({ status: 'dropped' });
		expect(client.status).toBe('direct');
		expect(log.errors).toEqual([]);
	});
});

describe('when the session has ended', () => {
	it('polls once after another refusal, and passes on the reason', async () => {
		const { service, log } = await steppedBack('receiver', () =>
			refuse(409, 'state_conflict', { reason: 'no_session' })
		);
		service.polls.push(() => pollOf([control(null, null, { type: 'session_ended', reason: 'sender_left' })]));
		await until(() => log.ends.length === 1);
		expect(log.ends).toEqual(['sender_left']);
		await turns();
		expect(service.to('/signal/poll')).toHaveLength(1);
		expect(service.sent()).toHaveLength(2);
		expect(log.errors).toEqual([]);
	});

	it('does not start a new sender session by polling', async () => {
		const { service, log } = await steppedBack('sender', () =>
			refuse(409, 'state_conflict', { reason: 'no_session' })
		);
		await until(() => log.ends.length === 1);
		expect(log.ends).toEqual(['timed_out']);
		expect(service.to('/signal/poll')).toHaveLength(0);
		expect(service.to('/signal/leave')).toHaveLength(0);
	});

	it('stops if the share has ended', async () => {
		const { service, log } = await steppedBack('receiver', () => refuse(410, 'share_ended'));
		service.polls.push(() => refuse(410, 'share_ended'));
		await until(() => log.errors.length === 1);
		expect(log.errors).toEqual(['refused']);
	});
});

describe('coming back', () => {
	it('connects again when the service says so', async () => {
		const { client, service, log } = await steppedBack('sender', answer({ direct: false }));
		service.streams.push((call) => openStreamOf(call, control(1, 0, { type: 'restart', negotiation: 2 })));
		await until(() => log.offers.length === 1);
		expect(log.offers).toEqual([2]);
		expect(service.to('/signal/stream')[1].headers.get(HEADERS.last_event_id)).toBe('0');
		expect(client.status).toBe('streaming');
		expect(service.sent()).toHaveLength(2);
	});

	it('connects again after a collected restart', async () => {
		const { service, log } = await steppedBack('sender', answer({ waiting: true }));
		service.polls.push(() => pollOf([control(1, 0, { type: 'restart', negotiation: 2 })]));
		await until(() => service.to('/signal/stream').length === 2);
		expect(log.offers).toEqual([2]);
	});

	it('never opens a stream when it is told that it was replaced', async () => {
		const { client, service, clock, log } = await ready('receiver');
		// Its own stream closed long ago, so the connection that the service reports is not its own.
		service.messages.push(answer(), answer({ direct: false, replaced: true }), hang);
		client.directConnected(1);
		await until(() => service.to('/signal/poll').length === 1);
		expect(clock.now()).toBeGreaterThan(1_000_000 + TIMES.direct_ping_ms - 1);
		expect(log.controls).toEqual(['replaced']);
		await turns();
		expect(service.to('/signal/stream')).toHaveLength(1);
		expect(client.status).toBe('polling');
	});

	it('has the full time to reconnect, however long the service was away', async () => {
		const { service, clock, log } = await steppedBack('sender', ...Array(5).fill(offline), answer({ direct: false }));
		service.streams.push(offline);
		await until(() => service.to('/signal/poll').length === 1 || service.to('/signal/stream').length === 3);
		expect(clock.now()).toBeGreaterThan(1_000_000 + TIMES.reconnection_ms);
		expect(log.errors).toEqual([]);
	});

	it('reports a loss with retries, and connects again only after the answer', async () => {
		const { client, service, log } = await steppedBack('sender');
		await until(() => service.sent().length === 2);
		service.messages.push(offline, (call) => {
			expect(service.to('/signal/stream')).toHaveLength(1);
			return answer({ direct: false, waiting: true })(call);
		});
		service.streams.push((call) => openStreamOf(call, control(1, 0, { type: 'restart', negotiation: 2 })));
		void client.directLost(1);
		await until(() => log.offers.length === 1);
		const lost = service.to('/signal/messages').slice(2);
		expect(reports(lost)).toEqual(['lost', 'lost']);
		expect(lost.map((call) => call.headers.get(HEADERS.negotiation))).toEqual(['1', '1']);
		expect(new Set(service.sent().slice(2).map((sent) => sent.msg_id)).size).toBe(1);
		expect(client.status).toBe('streaming');
	});

	/** Loses the direct connection within three seconds of closing its own stream. */
	async function lostAtOnce(...polls: Reply[]) {
		const made = await ready('receiver');
		made.service.messages.push(answer({ next_ping_ms: 1_000 }), answer({ direct: false, replaced: true }));
		made.service.polls.push(...polls);
		made.client.directConnected(1);
		await until(() => made.log.statuses.includes('direct'));
		await made.client.directLost(1);
		return made;
	}
	const busy: Reply = () => pollOf([], { held: false, reason: 'already_connected', retry_after_ms: 2_000 });

	it('streams again if only its own closing connection was counted', async () => {
		const { service, log } = await lostAtOnce(busy, () => pollOf([]));
		await until(() => service.to('/signal/stream').length === 2);
		expect(service.to('/signal/poll')).toHaveLength(2);
		expect(log.controls).toEqual([]);
	});

	it('streams again if every place is taken, because that means nobody else is connected as this person', async () => {
		const { service, log } = await lostAtOnce(busy, busy, () =>
			pollOf([], { held: false, reason: 'capacity', retry_after_ms: 10_000 })
		);
		await until(() => service.to('/signal/stream').length === 2);
		expect(log.controls).toEqual([]);
	});

	it('does not mistake its own unfinished poll for another browser', async () => {
		const { client, service, log } = await ready('receiver', { pollOnly: true });
		finishPoll();
		await until(() => service.to('/signal/poll').length === 3);
		service.messages.push(answer(), answer({ direct: false, replaced: true }));
		client.directConnected(1);
		await turns();
		service.polls.push(busy, busy, busy, () => pollOf([]));
		await client.directLost(1);
		await until(() => service.to('/signal/poll').length === 8);
		expect(log.controls).toEqual([]);
		expect(service.to('/signal/stream')).toHaveLength(0);
	});

	it('keeps polling if another browser took over just after it stepped back', async () => {
		const { client, service, log } = await lostAtOnce(busy, busy, busy, () => pollOf([]));
		await until(() => service.to('/signal/poll').length === 5);
		await turns();
		expect(log.controls).toEqual(['replaced']);
		expect(service.to('/signal/stream')).toHaveLength(1);
		expect(client.status).toBe('polling');
	});

	it('stops checking in when another tab takes the connection', async () => {
		let lose = () => {};
		const tabs = {
			lead: (signal: AbortSignal, task: (signal: AbortSignal) => Promise<void>) => {
				const leading = new AbortController();
				lose = () => leading.abort();
				return task(AbortSignal.any([signal, leading.signal]));
			},
			take: () => {},
			tell: () => {},
			listen: () => {},
			close: () => {}
		};
		const { client, service, log } = await ready('sender', { tabs });
		service.messages.push(answer(), hang);
		client.directConnected(1);
		await until(() => log.statuses.includes('direct'));
		lose();
		await until(() => client.status === 'following');
		const sent = service.sent().length;
		await client.directLost(1);
		client.directConnected(1);
		await turns();
		expect(service.sent()).toHaveLength(sent);
		expect(log.errors).toEqual([]);
	});

	it('ignores late news of an earlier connection', async () => {
		const { client, service, log } = await steppedBack('sender', answer({ waiting: true }));
		service.polls.push(() => pollOf([control(1, 0, { type: 'restart', negotiation: 2 })]));
		await until(() => log.offers.length === 1);
		service.messages.length = 0;
		expect(await client.send('sdp_offer', { sdp: 'second' })).toMatchObject({ status: 'accepted' });
		const sent = service.sent().length;
		await client.directLost(1);
		client.directConnected(1);
		await turns();
		expect(service.sent()).toHaveLength(sent);
		expect(client.attempt).toBe(2);
	});

	it('reports each loss once', async () => {
		const { client, service } = await steppedBack('sender');
		await until(() => service.sent().length === 2);
		service.messages.push(answer({ direct: false }));
		await Promise.all([client.directLost(1), client.directLost(1)]);
		await client.directLost(1);
		expect(reports(service.to('/signal/messages')).filter((report) => report === 'lost')).toHaveLength(1);
	});

	it('stops with an explanation if a loss cannot be reported for two minutes', async () => {
		const { client, service, log } = await steppedBack('sender');
		await until(() => service.sent().length === 2);
		service.messages = Array(60).fill(offline);
		await client.directLost(1);
		expect(log.errors).toEqual(['outcome_unknown']);
	});

	it('can report a loss before it has stepped back, without closing its stream', async () => {
		const { client, service } = await ready('receiver');
		service.messages.push(answer({ direct: false, replaced: true }));
		await client.directLost(1);
		await turns();
		expect(service.to('/signal/stream')).toHaveLength(1);
		expect(service.to('/signal/stream')[0].signal?.aborted).toBe(false);
		expect(service.to('/signal/poll')).toHaveLength(0);
	});

	it('steps back again after a new attempt is confirmed', async () => {
		const { client, service, log } = await steppedBack('sender', answer({ direct: false }));
		service.messages.length = 0;
		service.streams.push((call) =>
			openStreamOf(
				call,
				control(1, 0, { type: 'restart', negotiation: 2 }),
				message(2, 1, 'sas_confirm', { negotiation: 2, confirmed: true })
			)
		);
		await until(() => client.position === 2);
		service.messages.push((call) => accept(call), answer(), hang);
		client.directConnected(2);
		await turns();
		expect(client.status).toBe('streaming');
		await client.send('sas_confirm', { confirmed: true });
		await until(() => log.statuses.filter((status) => status === 'direct').length === 2);
		expect(service.to('/signal/messages').at(-1)!.headers.get(HEADERS.negotiation)).toBe('2');
	});
});
