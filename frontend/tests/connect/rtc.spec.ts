import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PeerConnection, summarizeConnectionStats } from '../../src/lib/connect/rtc';

class FakeChannel extends EventTarget {
	label = 'transfer';
	protocol = 'p2p-transfer-v1';
	ordered = true;
	maxRetransmits = null;
	maxPacketLifeTime = null;
	readyState = 'connecting';
	binaryType = '';
	onopen = null;
	onclose = null;
	onerror = null;
	close() { this.readyState = 'closed'; }
	message(bytes: number) { this.dispatchEvent(new MessageEvent('message', { data: new ArrayBuffer(bytes) })); }
}

class FakePeer {
	static latest: FakePeer;
	ondatachannel: ((event: { channel: FakeChannel }) => void) | null = null;
	onicecandidate = null;
	onconnectionstatechange = null;
	stats = new Map<string, Record<string, unknown>>();
	constructor() { FakePeer.latest = this; }
	async getStats() { return this.stats; }
	close() {}
}

const events = () => ({
	description: vi.fn(async () => {}), candidates: vi.fn(async () => {}),
	code: vi.fn(), open: vi.fn(), lost: vi.fn(), error: vi.fn()
});
let peer: PeerConnection;
let channel: FakeChannel;
let callbacks: ReturnType<typeof events>;

beforeEach(() => {
	vi.stubGlobal('RTCPeerConnection', FakePeer);
	callbacks = events();
	peer = new PeerConnection('receiver', callbacks, { iceServers: [] });
	channel = new FakeChannel();
	FakePeer.latest.ondatachannel?.({ channel });
});
afterEach(() => { peer.close(); vi.unstubAllGlobals(); });

describe('early channel messages', () => {
	it('rejects messages before the local user confirms the comparison', () => {
		channel.message(10);
		expect(callbacks.error).toHaveBeenCalledOnce();
		expect(channel.readyState).toBe('closed');
	});
	it('holds raw fragments until the verified transport attaches and preserves order', () => {
		peer.allowIncoming();
		channel.message(10);
		channel.message(20);
		const lengths: number[] = [];
		channel.addEventListener('message', (event) => lengths.push((event as MessageEvent<ArrayBuffer>).data.byteLength));
		channel.message(30);
		expect(lengths).toEqual([]);
		peer.releaseBufferedMessages();
		channel.message(40);
		expect(lengths).toEqual([10, 20, 30, 40]);
	});
	it('rejects oversized messages and bounds the pending queue', () => {
		peer.allowIncoming();
		for (let i = 0; i < 33; i++) channel.message(16 * 1024);
		expect(callbacks.error).toHaveBeenCalledOnce();
		expect(channel.readyState).toBe('closed');
	});
});

describe('privacy-safe transport information', () => {
	function report(local: string, remote: string) {
		return new Map([
			['transport', { type: 'transport', selectedCandidatePairId: 'pair', dtlsState: 'connected', bytesSent: 100, bytesReceived: 200 }],
			['pair', { type: 'candidate-pair', localCandidateId: 'local', remoteCandidateId: 'remote' }],
			['local', { type: 'local-candidate', candidateType: local, address: 'private-local-address' }],
			['remote', { type: 'remote-candidate', candidateType: remote, address: 'private-remote-address' }]
		]) as unknown as RTCStatsReport;
	}
	it('returns only aggregate state, path category and byte counts', () => {
		expect(summarizeConnectionStats(report('host', 'host'))).toEqual({
			dtls: 'connected', path: 'host', sentBytes: 100, receivedBytes: 200
		});
		expect(summarizeConnectionStats(report('host', 'srflx')).path).toBe('discovered');
		expect(summarizeConnectionStats(report('prflx', 'host')).path).toBe('discovered');
		expect(summarizeConnectionStats(report('host', 'relay')).path).toBe('relay');
	});
	it('returns unknown when selected-pair information is unavailable', () => {
		expect(summarizeConnectionStats(new Map() as unknown as RTCStatsReport)).toEqual({
			dtls: 'unknown', path: 'unknown', sentBytes: null, receivedBytes: null
		});
	});
	it('rejects TURN configuration and remote relay candidates', async () => {
		expect(() => new PeerConnection('receiver', callbacks, { iceServers: [{ urls: 'turn:example.test' }] })).toThrow();
		await expect(peer.receiveCandidates([{ candidate: 'candidate:1 1 udp 1 192.0.2.1 1234 typ relay' }])).rejects.toThrow('relay');
		expect(callbacks.error).toHaveBeenCalledOnce();
	});
	it('rejects relay candidates embedded in SDP', async () => {
		await expect(peer.receiveDescription('sdp_offer', 'v=0\r\na=candidate:1 1 udp 1 192.0.2.1 1234 typ relay\r\n')).rejects.toThrow('relay');
		expect(callbacks.error).toHaveBeenCalledOnce();
	});
	it('closes immediately if browser statistics report a selected relay', async () => {
		FakePeer.latest.stats = new Map([
			['transport', { type: 'transport', selectedCandidatePairId: 'pair' }],
			['pair', { type: 'candidate-pair', localCandidateId: 'local', remoteCandidateId: 'remote' }],
			['local', { type: 'local-candidate', candidateType: 'host' }],
			['remote', { type: 'remote-candidate', candidateType: 'relay' }]
		]);
		expect((await peer.connectionInfo()).path).toBe('relay');
		expect(callbacks.error).toHaveBeenCalledOnce();
		expect(channel.readyState).toBe('closed');
	});
});
