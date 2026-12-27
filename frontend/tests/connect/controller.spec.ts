import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	api: vi.fn(), options: null as unknown, sent: [] as { type: string; payload: object }[],
	peerEvents: null as unknown, channel: { readyState: 'open' }, stopped: false,
	info: { dtls: 'connected', path: 'host', sentBytes: 12, receivedBytes: 34 },
	completionOutcome: null as null | { status: string }
}));
vi.mock('../../src/lib/account', () => ({
	api: mocks.api,
	ApiError: class extends Error {
		constructor(readonly status: number) { super('Request failed.'); }
	},
	getSession: async () => ({ user: { id: 'user-1', email: 'user@example.test' } })
}));
vi.mock('../../src/lib/signaling/tabs', () => ({ createTabs: () => ({}) }));
vi.mock('../../src/lib/signaling/client', () => ({
	SignalingClient: class {
		status = 'streaming';
		constructor(options: unknown) { mocks.options = options; }
		start() {}
		stop() { mocks.stopped = true; }
		async leave() {}
		directConnected() {}
		async directLost() {}
		async send(type: string, payload: object) {
			mocks.sent.push({ type, payload });
			if (type === 'transfer_complete' && mocks.completionOutcome) return mocks.completionOutcome;
			return { status: 'accepted', result: type === 'share_created' ? { code: '1234567890' } : {} };
		}
		async sendCandidates() { return { status: 'accepted' }; }
	}
}));
vi.mock('../../src/lib/connect/rtc', () => ({
	PeerConnection: class {
		channel = mocks.channel;
		maxMessageSize = 65536;
		constructor(_role: unknown, events: unknown) { mocks.peerEvents = events; }
		async offer() {}
		async receiveDescription() {}
		async receiveCandidates() {}
		allowIncoming() {}
		releaseBufferedMessages() {}
		async connectionInfo() { return mocks.info; }
		close() {}
	}
}));

import { ConnectController } from '../../src/lib/connect/controller';
import { ApiError } from '../../src/lib/account';

type Callbacks = {
	onOfferNeeded(attempt: number): Promise<void>;
	onMessage(envelope: unknown): Promise<void>;
	onControl(control: unknown): void;
	onError(error: unknown): void;
	onState(state: unknown): void;
	onEnd(reason: string): void;
	onAuthorizationDenied(refusal: unknown): void;
	principal(): Promise<string>;
};
type PeerEvents = { code(code: string): void; open(): void; lost(): void };
const callbacks = () => mocks.options as Callbacks;
const peer = () => mocks.peerEvents as PeerEvents;

beforeEach(() => {
	vi.clearAllMocks();
	mocks.sent.length = 0;
	mocks.stopped = false;
	mocks.info = { dtls: 'connected', path: 'host', sentBytes: 12, receivedBytes: 34 };
	mocks.completionOutcome = null;
	mocks.api.mockImplementation(async (path: string) => {
		if (path === '/api/shares') return { shareId: 'share', authorization: 'Bearer token' };
		if (path.endsWith('/gate')) return { ready: true };
		if (path === '/api/shares/join') return { shareId: 'share', authorization: 'Bearer token', tailnet: true, senderEmail: 'sender@example.test' };
		return { pending: [], approved: { requestId: 'approved', email: 'receiver@example.test' }, locked: false, status: 'open', tailnet: false, senderEmail: 'sender@example.test' };
	});
});

async function verified() {
	const controller = new ConnectController();
	await controller.create();
	await callbacks().onOfferNeeded(1);
	peer().code('ABCDEFGH');
	peer().open();
	await controller.confirm(true);
	await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
	return controller;
}

describe('connection trust gates', () => {
	it('exposes privacy-safe connection information only after bilateral verification', async () => {
		const controller = new ConnectController();
		await controller.create();
		expect(await controller.connectionInfo()).toBeNull();
		controller.dispose();
		const connected = await verified();
		expect(await connected.connectionInfo()).toEqual(mocks.info);
		mocks.info.path = 'relay';
		expect(await connected.connectionInfo()).toBeNull();
		connected.dispose();
	});
	it('requires the current approval binding and revokes a changed approval', async () => {
		mocks.api.mockImplementation(async (path: string) => path === '/api/shares'
			? { shareId: 'share', authorization: 'Bearer token' }
			: { pending: [], approved: null, locked: false, status: 'open', completed: false, tailnet: false, senderEmail: 'sender@example.test' });
		const controller = await verified();
		expect(controller.getVerifiedChannel()).toBeNull();
		callbacks().onState({ share_status: 'open', own_status: 'active', approved_request_id: 'first' });
		expect(controller.getVerifiedChannel()?.peerBinding).toBe('first');
		callbacks().onState({ share_status: 'open', own_status: 'active', approved_request_id: 'second' });
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().phase).toBe('closed');
		controller.dispose();
	});
	it('waits briefly for a matching authoritative completion and rejects other approvals', async () => {
		vi.useFakeTimers();
		try {
			const controller = await verified();
			mocks.api.mockResolvedValueOnce({ status: 'open', completed: false, approved: { requestId: 'approved' } });
			mocks.api.mockResolvedValueOnce({ status: 'closed', completed: true, approved: { requestId: 'approved' } });
			const completion = controller.completionStatus();
			await vi.advanceTimersByTimeAsync(500);
			expect(await completion).toBe(true);
			mocks.api.mockResolvedValueOnce({ status: 'closed', completed: true, approved: { requestId: 'other' } });
			expect(await controller.completionStatus()).toBe(false);
			controller.dispose();
		} finally { vi.useRealTimers(); }
	});
	it('never infers completion from closure, an outage or denied access', async () => {
		const controller = await verified();
		mocks.api.mockResolvedValueOnce({ status: 'closed', completed: false, approved: { requestId: 'approved' } });
		expect(await controller.completionStatus()).toBe(false);
		mocks.api.mockRejectedValueOnce(new Error('Offline'));
		expect(await controller.completionStatus()).toBe(false);
		expect(controller.getVerifiedChannel()).not.toBeNull();
		mocks.api.mockRejectedValueOnce(new ApiError(403));
		expect(await controller.completionStatus()).toBe(false);
		expect(controller.getVerifiedChannel()).toBeNull();
		controller.dispose();
	});
	it('does not reconnect a completed transfer when the other device signs out', async () => {
		const controller = await verified();
		mocks.api.mockResolvedValueOnce({ status: 'closed', completed: true, approved: { requestId: 'approved' } });
		expect(await controller.completionStatus()).toBe(true);
		peer().lost();
		expect(controller.snapshot()).toMatchObject({ phase: 'closed', transferCompleted: true, error: null });
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(mocks.stopped).toBe(true);
		controller.dispose();
	});
	it('accepts an ambiguous receiver report only after matching authoritative completion', async () => {
		const controller = new ConnectController();
		await controller.join('share', 'code', true);
		await callbacks().onMessage({ type: 'sdp_offer', payload: { negotiation: 1, sdp: 'offer' } });
		peer().code('ABCDEFGH');
		peer().open();
		await controller.confirm(true);
		await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
		mocks.completionOutcome = { status: 'unconfirmed' };
		mocks.api.mockResolvedValueOnce({ status: 'closed', completed: false, approved: { requestId: 'approved' } });
		await expect(controller.complete()).rejects.toThrow('not confirmed');
		expect(controller.snapshot().transferCompleted).toBe(false);
		mocks.api.mockResolvedValueOnce({ status: 'closed', completed: true, approved: { requestId: 'approved' } });
		mocks.completionOutcome = { status: 'failed' };
		await controller.complete();
		expect(controller.snapshot().transferCompleted).toBe(true);
		controller.dispose();
	});
	it('does not expose the channel until both people confirm the current code', async () => {
		const controller = new ConnectController();
		await controller.create();
		await callbacks().onOfferNeeded(1);
		peer().code('ABCDEFGH');
		peer().open();
		expect(controller.getVerifiedChannel()).toBeNull();
		await controller.confirm(true);
		expect(controller.getVerifiedChannel()).toBeNull();
		await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
		expect(controller.getVerifiedChannel()).toMatchObject({ channel: mocks.channel, negotiation: 1 });
		expect(mocks.sent.map((item) => item.type)).toEqual(['share_created', 'sas_confirm']);
		controller.dispose();
	});
	it('invalidates the code and channel on mismatch and on a later attempt', async () => {
		const controller = new ConnectController();
		await controller.create();
		await callbacks().onOfferNeeded(1);
		peer().code('ABCDEFGH');
		peer().open();
		await controller.confirm(false);
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().sas).toBeNull();
		expect(mocks.sent.at(-1)).toEqual({ type: 'sas_confirm', payload: { confirmed: false } });
		controller.dispose();
	});
	it('requires explicit consent before joining a Tailnet share', async () => {
		const controller = new ConnectController();
		expect(await controller.prepareJoin('share', '123')).toEqual({ tailnet: true, senderEmail: 'sender@example.test' });
		await expect(controller.join('share', '123')).rejects.toThrow('Tailnet disclosure');
		expect(mocks.sent).toEqual([]);
		await controller.join('share', '123', true);
		expect(mocks.sent.at(-1)?.type).toBe('share_join');
		controller.dispose();
	});
	it('waits for a verified pending identity before showing approval after a mismatch', async () => {
		const controller = new ConnectController();
		await controller.create();
		await callbacks().onOfferNeeded(1);
		peer().code('ABCDEFGH');
		peer().open();
		const detail = Promise.withResolvers<object>();
		mocks.api.mockReturnValue(detail.promise);
		const premature: boolean[] = [];
		controller.subscribe((snapshot) => {
			if (snapshot.phase === 'approval' && !snapshot.requests.length) premature.push(true);
		});
		callbacks().onControl({ type: 'trust_failed', reason: 'mismatch', locked: false });
		callbacks().onState({ share_status: 'open', pending_request_ids: ['next'], approved_request_id: null });
		expect(controller.snapshot()).toMatchObject({ phase: 'waiting', approvalId: null, requests: [], sas: null });
		expect(controller.getVerifiedChannel()).toBeNull();
		const pending = [{ requestId: 'next', email: 'recipient@example.test' }];
		detail.resolve({ pending, approved: null, locked: false, status: 'open', tailnet: false });
		await vi.waitFor(() => expect(controller.snapshot()).toMatchObject({ phase: 'approval', requests: pending }));
		expect(premature).toEqual([]);
		controller.dispose();
	});
	it('retains a verified connection during a network outage but revokes it on an explicit denial', async () => {
		const controller = new ConnectController();
		await controller.create();
		await callbacks().onOfferNeeded(1);
		peer().code('ABCDEFGH');
		peer().open();
		await controller.confirm(true);
		await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
		mocks.api.mockRejectedValueOnce(new Error('Offline'));
		callbacks().onState({ share_status: 'open', own_status: 'active', approved_request_id: 'approved' });
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(controller.getVerifiedChannel()).not.toBeNull();
		mocks.api.mockRejectedValueOnce(new ApiError(403));
		callbacks().onState({ share_status: 'open', own_status: 'active', approved_request_id: 'approved' });
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().phase).toBe('failed');
		controller.dispose();
	});
	it('revokes the channel when grant renewal is explicitly denied', async () => {
		const now = vi.spyOn(Date, 'now');
		const controller = new ConnectController();
		await controller.create();
		await callbacks().onOfferNeeded(1);
		peer().code('ABCDEFGH');
		peer().open();
		await controller.confirm(true);
		await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
		now.mockReturnValue(Date.now() + 11 * 60_000);
		mocks.api.mockRejectedValueOnce(new ApiError(401));
		await expect(callbacks().principal()).rejects.toThrow();
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().phase).toBe('failed');
		now.mockRestore();
		controller.dispose();
	});
	it('revokes the channel when a current manifest gate is denied', async () => {
		const controller = new ConnectController();
		await controller.join('share', 'code', true);
		await callbacks().onMessage({ type: 'sdp_offer', payload: { negotiation: 1, sdp: 'offer' } });
		peer().code('ABCDEFGH');
		peer().open();
		await controller.confirm(true);
		await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
		mocks.api.mockRejectedValueOnce(new ApiError(403));
		await expect(controller.acceptManifest()).rejects.toThrow();
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().phase).toBe('failed');
		controller.dispose();
	});
	it('revokes a verified channel on an explicit signaling authorization error', async () => {
		const controller = new ConnectController();
		await controller.create();
		await callbacks().onOfferNeeded(1);
		peer().code('ABCDEFGH');
		peer().open();
		await controller.confirm(true);
		await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
		callbacks().onError({ kind: 'refused', refusal: { category: 'unauthenticated', retryable: false } });
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().phase).toBe('failed');
		controller.dispose();
	});
	it('retains a direct connection after a peer timeout and revokes it on explicit removal', async () => {
		const controller = await verified();
		callbacks().onControl({ type: 'peer_left', reason: 'timed_out', negotiation: 2 });
		expect(controller.getVerifiedChannel()).not.toBeNull();
		callbacks().onControl({ type: 'peer_left', reason: 'left', negotiation: 2, request_id: 'approved' });
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().phase).toBe('closed');
		controller.dispose();
	});
	it('ignores a different pending receiver leaving while the approved peer remains connected', async () => {
		const controller = await verified();
		mocks.api.mockResolvedValueOnce({
			pending: [], approved: { requestId: 'approved', email: 'receiver@example.test' },
			locked: false, status: 'open', completed: false, tailnet: false, senderEmail: 'sender@example.test'
		});
		callbacks().onState({ share_status: 'open', own_status: 'active', approved_request_id: 'approved' });
		await new Promise((resolve) => setTimeout(resolve, 0));
		callbacks().onControl({ type: 'peer_left', reason: 'left', negotiation: 1, request_id: 'other' });
		expect(controller.getVerifiedChannel()).not.toBeNull();
		controller.dispose();
	});
	it('keeps the owner share usable when its replacement notice arrives before the action response', async () => {
		const controller = await verified();
		let finish!: (value: unknown) => void;
		mocks.api.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
		const replacing = controller.replace();
		callbacks().onControl({ type: 'peer_left', reason: 'left', negotiation: 2, request_id: 'approved' });
		expect(controller.getVerifiedChannel()).toBeNull();
		expect(controller.snapshot().phase).toBe('waiting');
		finish({ ok: true });
		await replacing;
		expect(controller.snapshot().shareId).toBe('share');
		expect(controller.snapshot().phase).toBe('waiting');
		controller.dispose();
	});
	it.each([['sender_left', 'closed'], ['rejected', 'rejected'], ['superseded', 'closed'], ['expired', 'closed']] as const)(
		'revokes on explicit %s', async (reason, phase) => {
			const controller = await verified();
			callbacks().onEnd(reason);
			expect(controller.getVerifiedChannel()).toBeNull();
			expect(controller.snapshot().phase).toBe(phase);
			controller.dispose();
		}
	);
	it('drains an attested completion and revokes a manually closed share', async () => {
		const controller = await verified();
		mocks.api.mockResolvedValueOnce({ status: 'closed', completed: true });
		callbacks().onEnd('closed');
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(controller.getVerifiedChannel()).not.toBeNull();
		expect(controller.snapshot().transferCompleted).toBe(true);
		callbacks().onEnd('closed');
		expect(controller.getVerifiedChannel()).not.toBeNull();
		controller.dispose();
		const manual = await verified();
		mocks.api.mockResolvedValueOnce({ status: 'closed', completed: false });
		callbacks().onEnd('closed');
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(manual.getVerifiedChannel()).toBeNull();
		manual.dispose();
	});
	it('ignores authorization errors from an older connection generation', async () => {
		const controller = await verified();
		const old = callbacks();
		await controller.create();
		await callbacks().onOfferNeeded(1);
		peer().code('ABCDEFGH');
		peer().open();
		await controller.confirm(true);
		await callbacks().onMessage({ type: 'sas_confirm', payload: { negotiation: 1, confirmed: true } });
		old.onAuthorizationDenied({ category: 'unauthenticated', retryable: false });
		old.onEnd('closed');
		await old.onOfferNeeded(99);
		expect(controller.getVerifiedChannel()).not.toBeNull();
		controller.dispose();
	});
	it('stops local reconnection after 30 seconds without a new DTLS channel', async () => {
		vi.useFakeTimers();
		try {
			const controller = await verified();
			peer().lost();
			expect(controller.snapshot().phase).toBe('connecting');
			await vi.advanceTimersByTimeAsync(29_999);
			expect(controller.snapshot().phase).toBe('connecting');
			await vi.advanceTimersByTimeAsync(1);
			expect(controller.snapshot().phase).toBe('failed');
			expect(mocks.stopped).toBe(true);
			controller.dispose();
		} finally { vi.useRealTimers(); }
	});
	it('ends the network deadline at DTLS open and allows time for human comparison', async () => {
		vi.useFakeTimers();
		try {
			const controller = await verified();
			peer().lost();
			await vi.advanceTimersByTimeAsync(29_000);
			await callbacks().onOfferNeeded(2);
			peer().code('BCDEFGHI');
			peer().open();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(controller.snapshot().phase).toBe('compare');
			expect(controller.getVerifiedChannel()).toBeNull();
			controller.dispose();
		} finally { vi.useRealTimers(); }
	});
	it('stops after three failed reconnect attempts', async () => {
		const controller = await verified();
		peer().lost();
		for (const attempt of [2, 3, 4]) {
			await callbacks().onOfferNeeded(attempt);
			peer().lost();
		}
		expect(controller.snapshot().phase).toBe('failed');
		controller.dispose();
	});
});
