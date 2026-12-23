import { afterEach, describe, expect, it } from 'vitest';
import type { SignalingClient } from '../../src/lib/signaling/client';
import { HEADERS, TIMES } from '../../src/lib/signaling/protocol';
import {
	accept,
	control,
	event,
	chunks,
	hang,
	harness as create,
	json,
	message,
	openStreamOf,
	pollOf,
	refuse,
	state,
	streamOf,
	until,
	type Call
} from './support';

let client: SignalingClient | undefined;
afterEach(() => client?.stop());

function harness(...options: Parameters<typeof create>) {
	const made = create(...options);
	client = made.client;
	return made;
}

const position = (call: Call) => call.headers.get(HEADERS.last_event_id);
const id = (item: ReturnType<typeof message>) => (item.body as { msg_id: string }).msg_id;

describe('applying once', () => {
	it('asks again for an item that was cut off before it was applied', async () => {
		const { client, service, log } = harness();
		const item = message(1, 0);
		service.streams.push(
			() => chunks(event(state('state', 0)), event(item).slice(0, -1)),
			() => streamOf(item)
		);
		client.start();
		await until(() => log.applied.length === 1);
		expect(service.to('/signal/stream').slice(0, 2).map(position)).toEqual([null, '0']);
		expect(log.applied).toEqual([id(item)]);
	});

	it('does not apply again an item whose connection dropped just afterwards', async () => {
		const { client, service, log } = harness();
		const [first, second] = [message(1, 0), message(4, 1)];
		service.streams.push(
			() => streamOf(state('state', 0), first),
			() => streamOf(first, second, second)
		);
		client.start();
		await until(() => service.to('/signal/stream').length >= 3);
		expect(log.applied).toEqual([id(first), id(second)]);
		expect(position(service.to('/signal/stream')[2])).toBe('4');
	});

	it('acknowledges a position only once it has been applied', async () => {
		let finish: (() => void) | undefined;
		const { client, service, clock } = harness('sender', {
			onMessage: () => new Promise<void>((resolve) => (finish = resolve))
		});
		service.streams.push((call) => openStreamOf(call, state('state', 0), message(1, 0)));
		client.start();
		await until(() => finish !== undefined);
		await client.send('ping', {});
		expect(service.to('/signal/messages')[0].headers.get(HEADERS.applied)).toBe('0');
		finish!();
		await until(() => client.position === 1);
		clock.runDelayed();
		await until(() => service.sent().length === 2);
		expect(service.sent()[1].type).toBe('ping');
		expect(service.to('/signal/messages')[1].headers.get(HEADERS.applied)).toBe('1');
	});

	it('ignores a repeated message after a resynchronisation', async () => {
		const { client, service, log } = harness();
		const item = message(5, 0);
		const again = { ...message(9, 7), body: item.body } as ReturnType<typeof message>;
		service.streams.push(() => streamOf(state('state', 0), item, state('resync', 7), again));
		client.start();
		await until(() => client.position === 9);
		expect(log.applied).toEqual([id(item)]);
	});
});

describe('sending', () => {
	it('sends in order, one at a time, and keeps the same msg_id', async () => {
		const { client, service } = harness();
		let release = () => {};
		service.messages.push(
			() => Promise.reject(new TypeError('network')),
			() => json({}, 502),
			(call) => new Promise((resolve) => (release = () => resolve(accept(call))))
		);
		const offer = client.send('sdp_offer', { sdp: 'x' });
		const next = client.send('ping', {});
		await until(() => service.sent().length === 3);
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(service.sent().map((sent) => sent.type)).toEqual(['sdp_offer', 'sdp_offer', 'sdp_offer']);
		release();
		expect(await offer).toMatchObject({ status: 'accepted' });
		expect(await next).toMatchObject({ status: 'accepted' });
		expect(new Set(service.sent().slice(0, 3).map((sent) => sent.msg_id)).size).toBe(1);
		expect(service.sent()[3].type).toBe('ping');
	});

	it('stops two minutes after the first try with an unknown outcome', async () => {
		const { client, service, clock, log } = harness();
		service.messages = Array.from({ length: 50 }, () => () => Promise.reject(new TypeError('x')));
		const started = clock.now();
		expect(await client.send('ping', {})).toMatchObject({ status: 'failed' });
		expect(log.errors).toEqual(['outcome_unknown']);
		expect(clock.now() - started).toBeLessThanOrEqual(TIMES.send_deadline_ms);
		expect(clock.now() - started).toBeGreaterThan(TIMES.send_deadline_ms - TIMES.send_retry_max_ms * 1.2);
		expect(service.to('/signal/leave')).toHaveLength(1);
	});

	it('stops at the deadline even if the service keeps asking it to wait', async () => {
		const { client, service, clock, log } = harness();
		service.messages = Array.from({ length: 50 }, () => () =>
			refuse(503, 'capacity', { retryable: true, retry_after_ms: 25_000 })
		);
		const started = clock.now();
		await client.send('ping', {});
		expect(clock.now() - started).toBe(100_000);
		expect(log.errors).toEqual(['not_accepted']);
	});

	it('stops at once if a requested wait would pass the deadline', async () => {
		const { client, service, clock, log } = harness();
		service.messages.push(() => refuse(429, 'limit_exceeded', { limit: 'messages', retryable: true, retry_after_ms: 120_001 }));
		const started = clock.now();
		await client.send('ping', {});
		expect(clock.now()).toBe(started);
		expect(log.errors).toEqual(['not_accepted']);
	});

	it('reports an unknown outcome if any try had no answer', async () => {
		const { client, service, log } = harness();
		service.messages.push(
			() => json({}, 500),
			() => refuse(503, 'capacity', { retryable: true, retry_after_ms: 200_000 })
		);
		await client.send('ping', {});
		expect(log.errors).toEqual(['outcome_unknown']);
	});
});

describe('recovering', () => {
	it('resynchronises when an item is missing', async () => {
		const { client, service, log } = harness();
		service.streams.push(
			() => streamOf(state('state', 0), message(1, 0), message(6, 3)),
			() => streamOf(state('resync', 6))
		);
		client.start();
		await until(() => client.position === 6);
		const [, second] = service.to('/signal/stream');
		expect(second.headers.get(HEADERS.resync)).toBe('1');
		expect(position(second)).toBe('1');
		expect(log.applied).toHaveLength(1);
		expect(log.errors).toEqual([]);
	});

	it('does not treat numbers used by other people as missing', async () => {
		const { client, service } = harness();
		service.streams.push(() => streamOf(state('state', 0), message(3, 0), message(9, 3)));
		client.start();
		await until(() => client.position === 9);
		await until(() => service.to('/signal/stream').length === 2);
		expect(service.to('/signal/stream')[1].headers.get(HEADERS.resync)).toBeNull();
	});

	it('drops a message from an earlier attempt without resynchronising', async () => {
		const { client, service, log } = harness();
		service.streams.push(hang);
		client.start();
		service.messages.push(() => refuse(409, 'state_conflict', { reason: 'old_negotiation' }));
		expect(await client.send('sdp_offer', { sdp: 'x' })).toEqual({ status: 'dropped' });
		expect(await client.send('ping', {})).toMatchObject({ status: 'accepted' });
		expect(service.to('/signal/stream')).toHaveLength(1);
		expect(log.errors).toEqual([]);
	});

	it('makes one new offer however often the restart arrives', async () => {
		const { client, service, log } = harness();
		const approved = { approved_request_id: 'r', negotiation: 2 };
		service.streams.push(
			() => streamOf(state('resync', 4, approved), control(5, 0, { type: 'restart', negotiation: 2 })),
			() => streamOf(control(6, 5, { type: 'restart', negotiation: 2 }), control(7, 6, { type: 'restart', negotiation: 3 }))
		);
		client.start();
		await until(() => client.position === 7);
		expect(log.offers).toEqual([2, 3]);
	});

	it('drops unsent messages of the earlier attempt when setup restarts', async () => {
		const { client, service } = harness();
		service.messages.push(hang);
		const inFlight = client.send('ping', {});
		const queued = client.sendCandidates([{ candidate: 'x' }]);
		service.streams.push(() => streamOf(state('state', 0), control(1, 0, { type: 'restart', negotiation: 2 })));
		client.start();
		expect(await queued).toMatchObject({ status: 'dropped', sent: 0 });
		client.stop();
		expect(await inFlight).toMatchObject({ status: 'failed' });
	});

	it('leaves and reports an error after three failed recoveries in a row', async () => {
		const { client, service, log } = harness();
		const gap = () => streamOf(state('resync', 1), message(9, 5));
		service.streams.push(() => streamOf(state('state', 0), message(6, 3)), gap, gap, gap, gap);
		client.start();
		await until(() => log.errors.length > 0);
		expect(log.errors).toEqual(['recovery_failed']);
		expect(service.to('/signal/stream')).toHaveLength(4);
		const [leave] = service.to('/signal/leave');
		expect(leave.headers.get(HEADERS.leave_reason)).toBe('recovery_failed');
	});

	it('counts only recoveries that fail in a row', async () => {
		const { client, service, log } = harness();
		for (let round = 0; round < 5; round++) {
			const at = round * 10;
			service.streams.push(
				() => streamOf(message(at + 9, at + 5)),
				() => streamOf(state('resync', at + 9), message(at + 10, at + 9))
			);
		}
		client.start();
		await until(() => client.position === 50);
		expect(log.errors).toEqual([]);
	});

	it('resynchronises if a message cannot be applied', async () => {
		let fail = true;
		const { client, service, log } = harness('sender', {
			onMessage: () => {
				if (fail) throw new Error('cannot apply');
			}
		});
		service.streams.push(
			() => streamOf(state('state', 0), message(1, 0)),
			() => {
				fail = false;
				return streamOf(state('resync', 0), message(1, 0));
			}
		);
		client.start();
		await until(() => client.position === 1);
		expect(service.to('/signal/stream')[1].headers.get(HEADERS.resync)).toBe('1');
		expect(log.errors).toEqual([]);
	});
});

describe('choosing a delivery method', () => {
	it('polls after a newer stream replaces it, and streams again only when asked', async () => {
		const { client, service } = harness();
		service.streams.push(() => streamOf(state('state', 0), control(null, null, { type: 'replaced' })));
		service.polls.push(
			() => pollOf([], { held: false, reason: 'already_connected', retry_after_ms: 2000 }),
			() => pollOf([message(1, 0)])
		);
		client.start();
		await until(() => service.to('/signal/poll').length === 3);
		expect(service.to('/signal/stream')).toHaveLength(1);
		client.useThisTab();
		await until(() => service.to('/signal/stream').length === 2);
		expect(position(service.to('/signal/stream')[1])).toBe('1');
	});

	it('polls when streams cannot be opened, from the same position', async () => {
		const { client, service, log } = harness();
		service.streams.push(
			() => streamOf(state('state', 0), message(2, 0)),
			() => Promise.reject(new TypeError('blocked')),
			() => Promise.reject(new TypeError('blocked'))
		);
		client.start();
		await until(() => service.to('/signal/poll').length === 1);
		expect(position(service.to('/signal/poll')[0])).toBe('2');
		expect(log.statuses.at(-1)).toBe('polling');
	});

	it('polls when a stream opens but nothing arrives', async () => {
		const { client, service, clock } = harness();
		client.start();
		for (let attempt = 1; attempt <= 2; attempt++) {
			await until(() => service.to('/signal/stream').length === attempt);
			await new Promise((resolve) => setImmediate(resolve));
			clock.runDelayed();
		}
		await until(() => service.to('/signal/poll').length === 1);
		expect(client.status).toBe('polling');
	});

	it('stops after two minutes without contact', async () => {
		const { client, service, clock, log } = harness();
		const dead = () => Promise.reject(new TypeError('offline'));
		service.streams = Array.from({ length: 99 }, () => dead);
		service.polls = Array.from({ length: 99 }, () => dead);
		const started = clock.now();
		client.start();
		await until(() => log.errors.length > 0);
		expect(log.errors).toEqual(['place_released']);
		expect(clock.now() - started).toBeGreaterThan(TIMES.reconnection_ms);
	});

	it('reports why the session ended and stops', async () => {
		const { client, service, log } = harness('receiver');
		service.streams.push(() => streamOf(control(null, null, { type: 'session_ended', reason: 'superseded' })));
		client.start();
		await until(() => log.ends.length === 1);
		expect(log.ends).toEqual(['superseded']);
		expect(await client.send('ping', {})).toMatchObject({ status: 'failed' });
		expect(service.calls).toHaveLength(1);
	});
});
