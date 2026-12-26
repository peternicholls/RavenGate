import type { Clock } from '../../src/lib/signaling/clock';
import { SignalingClient, type ClientOptions } from '../../src/lib/signaling/client';
import type { Item, Role, ShareState } from '../../src/lib/signaling/protocol';

export const SHARE = '0b0c1c2e-5a64-4d43-8a4e-0f6d8ff1a002';

/** Time moves only when the code under test waits, so two minutes pass at once. */
export class FakeClock implements Clock {
	time = 1_000_000;
	waits: number[] = [];

	now(): number {
		return this.time;
	}

	random(): number {
		return 0.5;
	}

	private tasks = new Set<() => void>();

	after(_ms: number, task: () => void): () => void {
		this.tasks.add(task);
		return () => this.tasks.delete(task);
	}

	/** Runs every delayed task that has not been cancelled. */
	runDelayed(): void {
		const due = [...this.tasks];
		this.tasks.clear();
		for (const task of due) task();
	}

	async sleep(ms: number, signal?: AbortSignal): Promise<void> {
		signal?.throwIfAborted();
		this.waits.push(ms);
		this.time += ms;
		// Let other work run, as a real wait would.
		await new Promise((resolve) => setImmediate(resolve));
		signal?.throwIfAborted();
	}
}

export interface Call {
	method: string;
	path: string;
	headers: Headers;
	body: string;
	signal?: AbortSignal | null;
}

export type Reply = (call: Call) => Response | Promise<Response>;

/** Answers requests in order from separate queues for sending, streams, polls and leaving. */
export class FakeService {
	calls: Call[] = [];
	messages: Reply[] = [];
	streams: Reply[] = [];
	polls: Reply[] = [];

	fetch: typeof fetch = async (input, init) => {
		const call: Call = {
			method: init?.method ?? 'GET',
			path: String(input),
			headers: new Headers(init?.headers),
			body: String(init?.body ?? ''),
			signal: init?.signal
		};
		this.calls.push(call);
		if (call.path.endsWith('/signal/leave')) return json({ left: true });
		const queue = call.path.endsWith('/signal/messages')
			? this.messages
			: call.path.endsWith('/signal/stream')
				? this.streams
				: this.polls;
		const reply = queue.shift();
		if (reply) return reply(call);
		if (queue === this.messages) return accept(call);
		return hang(call);
	};

	to(path: string): Call[] {
		return this.calls.filter((call) => call.path.endsWith(path));
	}

	sent(): { type: string; msg_id: string; payload: Record<string, unknown> }[] {
		return this.to('/signal/messages').map((call) => JSON.parse(call.body));
	}
}

export function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), { status });
}

export function accept(call: Call, result: unknown = {}): Response {
	return json({ accepted: true, msg_id: JSON.parse(call.body).msg_id, duplicate: false, result });
}

export function refuse(status: number, category: string, fields: object = {}): Response {
	return json({ error: { category, retryable: false, ...fields } }, status);
}

/** A request that stays open until it is aborted. */
export function hang(call: Call): Promise<Response> {
	return new Promise((_, reject) => {
		call.signal?.addEventListener('abort', () => reject(call.signal!.reason));
	});
}

export function chunks(...parts: (string | Uint8Array)[]): Response {
	const encoder = new TextEncoder();
	return new Response(
		new ReadableStream({
			start(controller) {
				for (const part of parts) {
					controller.enqueue(typeof part === 'string' ? encoder.encode(part) : part);
				}
				controller.close();
			}
		})
	);
}

export function event(item: Item): string {
	const id = item.position === null ? '' : `id: ${item.position}\n`;
	return `${id}event: item\ndata: ${JSON.stringify(item)}\n\n`;
}

export function streamOf(...items: Item[]): Response {
	return chunks(': \n\n', ...items.map(event));
}

/** A stream that stays open after these items, until the client aborts it. */
export function openStreamOf(call: Call, ...items: Item[]): Response {
	return new Response(
		new ReadableStream({
			start(controller) {
				controller.enqueue(new TextEncoder().encode(': \n\n' + items.map(event).join('')));
				call.signal?.addEventListener('abort', () => controller.error(call.signal!.reason));
			}
		})
	);
}

export function pollOf(items: Item[], fields: object = {}): Response {
	return json({ items, held: true, retry_after_ms: 0, reason: null, ...fields });
}

/** A client on a fake service, with a record of everything it reports. */
export function harness(role: Role = 'sender', options: Partial<ClientOptions> = {}) {
	const service = new FakeService();
	const clock = new FakeClock();
	const log = {
		applied: [] as string[],
		offers: [] as number[],
		controls: [] as string[],
		errors: [] as string[],
		warnings: [] as string[],
		ends: [] as string[],
		statuses: [] as string[]
	};
	const client = new SignalingClient({
		baseUrl: '',
		shareId: SHARE,
		role,
		principal: () => 'Bearer t',
		fetch: service.fetch,
		clock,
		onMessage: (envelope) => void log.applied.push(envelope.msg_id),
		onOfferNeeded: (attempt) => void log.offers.push(attempt),
		onControl: (body) => void log.controls.push(body.type),
		onError: (error) => void log.errors.push(error.kind),
		onWarning: (warning) => void log.warnings.push(warning.kind),
		onEnd: (reason) => void log.ends.push(reason),
		onStatus: (status) => void log.statuses.push(status),
		...options
	});
	return { client, service, clock, log };
}

let nextId = 0;

export function message(
	position: number,
	previous: number,
	type = 'sdp_answer',
	payload: object = { negotiation: 1, sdp: `answer ${position}` },
	msgId?: string
): Item {
	const id = msgId ?? `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`;
	return {
		position,
		previous_position: previous,
		kind: 'message',
		body: { type, version: 1, msg_id: id, timestamp: 1, share_id: SHARE, payload }
	} as Item;
}

export function control(position: number | null, previous: number | null, body: object): Item {
	return { position, previous_position: previous, kind: 'control', body } as Item;
}

export function state(
	type: 'state' | 'resync',
	position: number,
	changes: Partial<ShareState> = {}
): Item {
	return control(position, null, {
		type,
		position,
		state: {
			share_status: 'open',
			role: 'sender',
			own_status: 'active',
			peer_present: true,
			approved_request_id: null,
			pending_request_ids: [],
			negotiation: 1,
			setup_complete: false,
			locked: false,
			...changes
		}
	});
}

export async function until(condition: () => boolean): Promise<void> {
	for (let turn = 0; turn < 5000; turn++) {
		if (condition()) return;
		await new Promise((resolve) => setImmediate(resolve));
	}
	throw new Error('The expected state was not reached.');
}
