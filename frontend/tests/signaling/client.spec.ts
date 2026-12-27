import { describe, expect, it } from 'vitest';
import { postMessage } from '../../src/lib/signaling/send';
import { readRefusal } from '../../src/lib/signaling/errors';
import { openStream } from '../../src/lib/signaling/stream';
import { poll } from '../../src/lib/signaling/poll';
import { createEnvelope } from '../../src/lib/signaling/envelope';
import { CONTROLS, HEADERS, MESSAGES, type Item } from '../../src/lib/signaling/protocol';
import type { Connection } from '../../src/lib/signaling/connection';
import { FakeService, SHARE, chunks, control, event, json, message, pollOf, refuse, state } from './support';

function connection(service: FakeService): Connection {
	return { baseUrl: 'https://x.test', shareId: SHARE, principal: () => 'Bearer t', fetch: service.fetch };
}

async function collect(source: AsyncIterable<Item>): Promise<Item[]> {
	const items: Item[] = [];
	for await (const item of source) items.push(item);
	return items;
}

describe('sending', () => {
	it('sends the documented envelope and headers', async () => {
		const service = new FakeService();
		const envelope = createEnvelope('share_join', SHARE, { code: 'ABC' }, 1_798_000_000_000);
		const result = await postMessage(connection(service), envelope, { applied: 7 });

		expect(result).toMatchObject({ kind: 'accepted', duplicate: false });
		const [call] = service.calls;
		expect([call.method, call.path]).toEqual(['POST', 'https://x.test/signal/messages']);
		expect(call.headers.get(HEADERS.principal)).toBe('Bearer t');
		expect(call.headers.get(HEADERS.applied)).toBe('7');
		const body = JSON.parse(call.body);
		expect(Object.keys(body)).toEqual(['type', 'version', 'msg_id', 'timestamp', 'share_id', 'payload']);
		expect(body).toMatchObject({ type: 'share_join', version: 1, share_id: SHARE, payload: { code: 'ABC' } });
		expect(body.msg_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
	});

	it('names the setup attempt only for a completion report', async () => {
		const service = new FakeService();
		await postMessage(connection(service), createEnvelope('transfer_complete', SHARE, {}, 1), { negotiation: 3 });
		await postMessage(connection(service), createEnvelope('ping', SHARE, {}, 1), {});
		expect(service.calls.map((call) => call.headers.get(HEADERS.negotiation))).toEqual(['3', null]);
	});

	it('separates refusals from missing answers', async () => {
		const service = new FakeService();
		service.messages.push(
			() => refuse(409, 'state_conflict', { reason: 'not_ready' }),
			() => json({}, 500),
			() => new Response('<html>', { status: 502 }),
			() => Promise.reject(new TypeError('network')),
			() => new Response('not json', { status: 200 })
		);
		const ping = createEnvelope('ping', SHARE, {}, 1);
		const kinds = [];
		for (let i = 0; i < 5; i++) kinds.push((await postMessage(connection(service), ping, {})).kind);
		expect(kinds).toEqual(['refused', 'no_response', 'no_response', 'no_response', 'no_response']);
	});

	it('reads every field of a refusal', async () => {
		const refusal = await readRefusal(
			refuse(429, 'limit_exceeded', { limit: 'messages', retryable: true, retry_after_ms: 1200 })
		);
		expect(refusal).toEqual({
			category: 'limit_exceeded',
			limit: 'messages',
			retryable: true,
			retry_after_ms: 1200
		});
		expect(await readRefusal(json({ error: { category: 'internal', retryable: true } }, 500))).toBeNull();
	});
});

describe('receiving', () => {
	it('reads stream items that arrive in several pieces', async () => {
		const first = message(3, 0, 'sdp_offer', { negotiation: 1, sdp: 'é 🔒 \r\n' });
		const second = control(5, 3, { type: 'restart', negotiation: 2 });
		const bytes = new TextEncoder().encode(': \n\n' + event(first) + ': \n\n' + event(second));

		for (const size of [1, 2, 7, bytes.length]) {
			const service = new FakeService();
			const parts: Uint8Array[] = [];
			for (let at = 0; at < bytes.length; at += size) parts.push(bytes.slice(at, at + size));
			service.streams.push(() => chunks(...parts));
			expect(await collect(openStream(connection(service), { position: 2 }))).toEqual([first, second]);
			expect(service.calls[0].headers.get(HEADERS.last_event_id)).toBe('2');
			expect(service.calls[0].headers.get(HEADERS.share)).toBe(SHARE);
		}
	});

	it('accepts every line ending and joins an item sent on several lines', async () => {
		const item = message(4, 1);
		const [head, tail] = JSON.stringify(item).split('"kind"');
		for (const end of ['\n', '\r\n', '\r']) {
			const service = new FakeService();
			const text = ['id: 4', 'event: item', `data: ${head}`, `data: "kind"${tail}`, '', ''].join(end);
			service.streams.push(() => chunks(...text));
			expect(await collect(openStream(connection(service), {}))).toEqual([item]);
		}
	});

	it('ignores an item that was cut off when the stream closed', async () => {
		const service = new FakeService();
		const whole = message(1, 0);
		service.streams.push(() => chunks(event(whole), event(message(2, 1)).slice(0, -2)));
		expect(await collect(openStream(connection(service), {}))).toEqual([whole]);
	});

	it('reads poll items in the same format', async () => {
		const service = new FakeService();
		const items = [state('state', 0), message(1, 0)];
		service.polls.push(() => pollOf(items, { held: false, retry_after_ms: 2000, reason: 'already_connected' }));
		expect(await poll(connection(service), { position: 0, resync: true })).toEqual({
			items,
			held: false,
			retry_after_ms: 2000,
			reason: 'already_connected'
		});
		expect(service.calls[0].headers.get(HEADERS.resync)).toBe('1');
		expect(service.calls[0].headers.get(HEADERS.last_event_id)).toBe('0');
	});

	it('knows every documented message and control type', () => {
		expect(Object.keys(MESSAGES)).toHaveLength(12);
		expect(CONTROLS).toEqual([
			'state', 'replaced', 'resync', 'restart', 'peer_left', 'share_locked', 'session_ended', 'trust_failed'
		]);
	});
});
