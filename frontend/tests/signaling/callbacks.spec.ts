import { afterEach, describe, expect, it } from 'vitest';
import type { SignalingClient } from '../../src/lib/signaling/client';
import type { Item } from '../../src/lib/signaling/protocol';
import type { TabNote, Tabs } from '../../src/lib/signaling/tabs';
import { control, harness as create, message, openStreamOf, state, until } from './support';

let client: SignalingClient | undefined;
afterEach(() => client?.stop());

function harness(...options: Parameters<typeof create>) {
	const made = create(...options);
	client = made.client;
	return made;
}

const turns = async (count = 20) => {
	for (let turn = 0; turn < count; turn++) await new Promise((resolve) => setImmediate(resolve));
};
const position = (made: ReturnType<typeof create>, call = 0) =>
	made.service.to('/signal/stream')[call].headers.get('Last-Event-ID');

/** A promise that the test settles. */
function gate() {
	let open = () => {};
	let fail = () => {};
	const passed = new Promise<void>((resolve, reject) => {
		open = resolve;
		fail = () => reject(new Error('The application failed.'));
	});
	return { passed, open, fail };
}

describe('creating an offer', () => {
	it('lets the callback wait until its offer has been sent after an approval', async () => {
		const outcomes: string[] = [];
		const made = harness('sender', {
			onOfferNeeded: async () => void outcomes.push((await made.client.send('sdp_offer', { sdp: 'o' })).status)
		});
		const approval = await Promise.race([made.client.send('share_approved', { request_id: 'r' }), turns(100)]);
		await turns();
		expect(approval).toMatchObject({ status: 'accepted' });
		expect(outcomes).toEqual(['accepted']);
		expect(made.service.sent().map((sent) => sent.type)).toEqual(['share_approved', 'sdp_offer']);
	});

	it('keeps receiving while the offer is being made, and tells the page to drop the old connection first', async () => {
		const making = gate();
		const order: string[] = [];
		const made = harness('sender', {
			onOfferNeeded: (attempt) => {
				order.push(`offer ${attempt}`);
				return making.passed;
			},
			onControl: (body) => void order.push(body.type)
		});
		made.service.streams.push((call) =>
			openStreamOf(
				call,
				state('state', 0, { approved_request_id: 'r' }),
				control(1, 0, { type: 'restart', negotiation: 2 }),
				message(2, 1, 'sas_confirm', { negotiation: 2, confirmed: false })
			)
		);
		made.client.start();
		await until(() => made.client.position === 2);
		expect(order).toEqual(['restart', 'offer 2']);
		making.open();
	});

	it.each(['throws', 'rejects'])('stops with an explanation if the callback %s', async (how) => {
		const made = harness('sender', {
			onOfferNeeded: () => {
				if (how === 'throws') throw new Error('no offer');
				return Promise.reject(new Error('no offer'));
			}
		});
		const outcome = await Promise.race([made.client.send('share_approved', { request_id: 'r' }), turns(100)]);
		// The service accepted the approval, but the client has stopped.
		expect(outcome).toEqual({ status: 'failed' });
		await until(() => made.log.errors.length > 0);
		expect(made.log.errors).toEqual(['offer_failed']);
		expect(made.service.to('/signal/leave')).toHaveLength(1);
	});

	it('ignores a failed offer that a later attempt has replaced', async () => {
		const first = gate();
		const made = harness('sender', {
			onOfferNeeded: (attempt) => (attempt === 2 ? first.passed : undefined)
		});
		made.service.streams.push((call) =>
			openStreamOf(
				call,
				state('state', 0, { approved_request_id: 'r' }),
				control(1, 0, { type: 'restart', negotiation: 2 }),
				control(2, 1, { type: 'restart', negotiation: 3 })
			)
		);
		made.client.start();
		await until(() => made.client.position === 2);
		first.fail();
		await turns();
		expect(made.log.errors).toEqual([]);
	});
});

/** Stands in for the browser's own tab coordination, so that a test decides which tab leads. */
class TestTabs implements Tabs {
	told: TabNote[] = [];
	private listener: (note: TabNote) => void = () => {};
	private begin: () => void = () => {};
	private leading = new AbortController();

	async lead(signal: AbortSignal, task: (signal: AbortSignal) => Promise<void>): Promise<void> {
		while (!signal.aborted) {
			await new Promise<void>((resolve) => (this.begin = resolve));
			this.leading = new AbortController();
			await task(AbortSignal.any([signal, this.leading.signal]));
		}
	}
	take(): void {
		this.begin();
	}
	lose(): void {
		this.leading.abort(new DOMException('taken', 'AbortError'));
	}
	hear(...items: Item[]): void {
		for (const item of items) this.listener({ kind: 'item', item });
	}
	tell(note: TabNote): void {
		this.told.push(note);
	}
	listen(listener: (note: TabNote) => void): void {
		this.listener = listener;
	}
	close(): void {}
}

describe('a tab that follows another', () => {
	const joins = (at: number, id: string) => message(at, at - 1, 'share_request', { request_id: id }, id);

	/** The callback for message `a` waits for the gate. */
	function follower() {
		const tabs = new TestTabs();
		const waiting = gate();
		const seen: string[] = [];
		const made = harness('sender', {
			tabs,
			onMessage: async (envelope) => {
				seen.push(`${envelope.msg_id} begins`);
				if (envelope.msg_id === 'a') await waiting.passed;
				seen.push(`${envelope.msg_id} ends`);
			}
		});
		made.client.start();
		tabs.hear(state('state', 0));
		return { ...made, tabs, waiting, seen, made };
	}

	it('applies items one at a time and never moves back', async () => {
		const { client, tabs, waiting, seen } = follower();
		tabs.hear(joins(1, 'a'), joins(2, 'b'));
		await turns();
		expect(seen).toEqual(['a begins']);
		waiting.open();
		await until(() => client.position === 2);
		expect(seen).toEqual(['a begins', 'a ends', 'b begins', 'b ends']);
	});

	it('reports a message that it cannot apply, carries on, and resynchronises if it takes over', async () => {
		const { client, tabs, waiting, log, made } = follower();
		tabs.hear(joins(1, 'a'), joins(2, 'b'));
		waiting.fail();
		await until(() => client.position === 2);
		expect(log.warnings).toEqual(['tab_incomplete']);
		tabs.take();
		await until(() => made.service.to('/signal/stream').length === 1);
		expect(made.service.to('/signal/stream')[0].headers.get('Raven-Resync')).not.toBeNull();
	});

	it('finishes what it is applying before it takes over', async () => {
		const { tabs, waiting, made } = follower();
		tabs.hear(joins(1, 'a'));
		await turns();
		tabs.take();
		await turns();
		expect(made.service.to('/signal/stream')).toHaveLength(0);
		waiting.open();
		await until(() => made.service.to('/signal/stream').length === 1);
		expect(position(made)).toBe('1');
	});

	it('forgets its position if it takes over after setup began, even with an item unfinished', async () => {
		const { tabs, waiting, made } = follower();
		tabs.hear(joins(1, 'a'));
		await made.client.send('sdp_offer', { sdp: 'o' });
		tabs.take();
		await turns();
		waiting.open();
		await until(() => made.service.to('/signal/stream').length === 1);
		expect(position(made)).toBeNull();
	});

	it('leaves late news from the earlier tab to the service once it has taken over', async () => {
		const { client, tabs, waiting, seen, made } = follower();
		waiting.open();
		tabs.take();
		await until(() => made.service.to('/signal/stream').length === 1);
		tabs.hear(joins(1, 'c'));
		await turns();
		expect(seen).toEqual([]);
		expect(client.position).toBe(0);
	});

	it('does not apply an item twice if it loses the connection while applying it', async () => {
		const { client, tabs, waiting, seen, made } = follower();
		made.service.streams.push((call) => openStreamOf(call, joins(1, 'a')));
		tabs.take();
		await until(() => seen.length === 1);
		tabs.lose();
		tabs.hear(joins(1, 'a'), joins(2, 'b'));
		await turns();
		expect(seen).toEqual(['a begins']);
		waiting.open();
		await until(() => client.position === 2);
		expect(seen).toEqual(['a begins', 'a ends', 'b begins', 'b ends']);
	});

	it('does not leave the share if its offer fails after another tab has taken the connection', async () => {
		const tabs = new TestTabs();
		const making = gate();
		let asked = false;
		const made = harness('sender', {
			tabs,
			onOfferNeeded: () => {
				asked = true;
				return making.passed;
			}
		});
		made.client.start();
		tabs.take();
		await until(() => made.service.to('/signal/stream').length === 1);
		await made.client.send('share_approved', { request_id: 'r' });
		await until(() => asked);
		tabs.lose();
		making.fail();
		await turns();
		expect(made.service.to('/signal/leave')).toHaveLength(0);
		expect(made.log.errors).toEqual([]);
	});

	it('goes back when a resynchronisation says so', async () => {
		const { client, tabs } = follower();
		tabs.hear(joins(1, 'b'), state('resync', 0));
		await turns();
		expect(client.position).toBe(0);
	});
});
