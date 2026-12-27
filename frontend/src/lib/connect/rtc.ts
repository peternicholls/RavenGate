import { shortCode } from './sas';
import type { Candidate, Role } from '../signaling/protocol';

export interface ConnectionInfo {
	dtls: 'connected' | 'unknown';
	path: 'host' | 'discovered' | 'relay' | 'unknown';
	sentBytes: number | null;
	receivedBytes: number | null;
}

type Stat = Record<string, unknown>;
const relayCandidate = (candidate: string) => /(?:^|\s)typ\s+relay(?:\s|$)/i.test(candidate);
const count = (value: unknown): number | null =>
	typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

/** Extract only aggregate information. Candidate addresses and identifiers never leave this function. */
export function summarizeConnectionStats(report: RTCStatsReport, dtlsState?: RTCDtlsTransportState): ConnectionInfo {
	let transport: Stat | undefined;
	let fallback: Stat | undefined;
	report.forEach((raw) => {
		const stat = raw as Stat;
		if (stat.type === 'transport' && typeof stat.selectedCandidatePairId === 'string') transport = stat;
		if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && (stat.nominated === true || stat.selected === true)) fallback = stat;
	});
	const pair = transport && typeof transport.selectedCandidatePairId === 'string'
		? report.get(transport.selectedCandidatePairId) as Stat | undefined : fallback;
	const local = pair && typeof pair.localCandidateId === 'string' ? report.get(pair.localCandidateId) as Stat | undefined : undefined;
	const remote = pair && typeof pair.remoteCandidateId === 'string' ? report.get(pair.remoteCandidateId) as Stat | undefined : undefined;
	const types = [local?.candidateType, remote?.candidateType];
	const path = types.includes('relay') ? 'relay'
		: types.every((type) => type === 'host') ? 'host'
		: types.every((type) => ['host', 'srflx', 'prflx'].includes(String(type))) && types.some((type) => type !== 'host') ? 'discovered'
		: 'unknown';
	return {
		dtls: dtlsState === 'connected' || transport?.dtlsState === 'connected' ? 'connected' : 'unknown',
		path,
		sentBytes: count(transport?.bytesSent) ?? count(pair?.bytesSent),
		receivedBytes: count(transport?.bytesReceived) ?? count(pair?.bytesReceived)
	};
}

/** Only STUN is permitted. Local development uses host candidates by default. */
export function rtcConfiguration(hostname = typeof location === 'undefined' ? 'localhost' : location.hostname): RTCConfiguration {
	const configured = import.meta.env.VITE_STUN_URL as string | undefined;
	const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
	const url = configured === undefined ? (local ? '' : 'stun:stun.l.google.com:19302') : configured.trim();
	if (url && !/^stuns?:[^\s,]+$/i.test(url)) throw new Error('The network configuration is invalid.');
	return { iceServers: url ? [{ urls: url }] : [], iceTransportPolicy: 'all' };
}

export interface PeerEvents {
	description(type: 'sdp_offer' | 'sdp_answer', sdp: string): Promise<void>;
	candidates(candidates: Candidate[]): Promise<void>;
	code(code: string): void;
	open(): void;
	lost(): void;
	error(message: string): void;
}

/** One connection belongs to exactly one negotiation. It never sends application data. */
export class PeerConnection {
	private readonly peer: RTCPeerConnection;
	private channelValue: RTCDataChannel | null = null;
	private pendingLocal: Candidate[] = [];
	private pendingRemote: RTCIceCandidateInit[] = [];
	private announced = false;
	private closed = false;
	private opened = false;
	private incomingAllowed = false;
	private holdingMessages = true;
	private heldBytes = 0;
	private heldMessages: ArrayBuffer[] = [];
	private lossTimer: ReturnType<typeof setTimeout> | undefined;
	private setupTimer: ReturnType<typeof setTimeout> | undefined;
	private monitor: ReturnType<typeof setInterval> | undefined;
	private iceTransport: EventTarget | undefined;
	private readonly selectedPairChanged = (): void => { void this.connectionInfo(); };

	constructor(private readonly role: Role, private readonly events: PeerEvents, config = rtcConfiguration()) {
		if (config.iceTransportPolicy === 'relay' || (config.iceServers ?? []).some((server) =>
			(Array.isArray(server.urls) ? server.urls : [server.urls]).some((url) => !/^stuns?:[^\s,]+$/i.test(url))
		)) throw new Error('Only STUN network discovery is permitted.');
		this.peer = new RTCPeerConnection(config);
		this.peer.onicecandidate = ({ candidate }) => {
			if (!candidate || this.closed) return;
			if (candidate.type === 'relay' || relayCandidate(candidate.candidate)) {
				this.fail('A relay connection was refused.');
				return;
			}
			const item = candidate.toJSON() as Candidate;
			if (!this.announced) this.pendingLocal.push(item);
			else void this.events.candidates([item]).catch(() => this.fail('Connection details could not be sent.'));
		};
		this.peer.ondatachannel = ({ channel }) => {
			if (role !== 'receiver' || channel.label !== 'transfer' || channel.protocol !== 'p2p-transfer-v1' || !channel.ordered || channel.maxRetransmits !== null || channel.maxPacketLifeTime !== null || this.channelValue) {
				channel.close();
				this.fail('The connection used an unexpected data channel.');
				return;
			}
			this.attach(channel);
		};
		this.peer.onconnectionstatechange = () => {
			if (this.closed) return;
			switch (this.peer.connectionState) {
				case 'failed':
					this.lose();
					break;
				case 'disconnected':
					this.lossTimer ??= setTimeout(() => this.lose(), 8_000);
					break;
				case 'connected':
					clearTimeout(this.lossTimer);
					this.lossTimer = undefined;
			}
		};
		this.setupTimer = setTimeout(() => this.lose(), 60_000);
	}

	get channel(): RTCDataChannel | null { return this.channelValue; }
	get maxMessageSize(): number {
		const size = this.peer.sctp?.maxMessageSize;
		return size === 0 ? Number.MAX_SAFE_INTEGER : size || 65_536;
	}

	/** The user has compared the code. The peer may already have received our confirmation. */
	allowIncoming(): void { this.incomingAllowed = true; }

	/** Called after the verified transfer transport installs its message listener. */
	releaseBufferedMessages(): void {
		if (this.closed || !this.channelValue || !this.holdingMessages || !this.incomingAllowed) return;
		this.holdingMessages = false;
		this.channelValue.removeEventListener('message', this.holdMessage, true);
		const messages = this.heldMessages.splice(0);
		this.heldBytes = 0;
		for (const data of messages) this.channelValue.dispatchEvent(new MessageEvent('message', { data }));
	}

	private readonly holdMessage = (event: MessageEvent): void => {
		event.stopImmediatePropagation();
		if (!this.incomingAllowed || !(event.data instanceof ArrayBuffer) ||
			event.data.byteLength < 1 || event.data.byteLength > 16 * 1024 ||
			this.heldBytes + event.data.byteLength > 512 * 1024) {
			this.fail('The peer sent data before the secure transfer was ready.');
			return;
		}
		this.heldBytes += event.data.byteLength;
		this.heldMessages.push(event.data);
	};

	async offer(): Promise<void> {
		if (this.role !== 'sender') throw new Error('Only the sender can start a connection.');
		this.attach(this.peer.createDataChannel('transfer', { ordered: true, protocol: 'p2p-transfer-v1' }));
		const offer = await this.peer.createOffer();
		await this.peer.setLocalDescription(offer);
		await this.announce('sdp_offer');
	}

	async receiveDescription(type: 'sdp_offer' | 'sdp_answer', sdp: string): Promise<void> {
		if (this.closed) return;
		if ((this.role === 'receiver') !== (type === 'sdp_offer')) throw new Error('Unexpected connection description.');
		if (sdp.split(/\r?\n/).some((line) => line.startsWith('a=candidate:') && relayCandidate(line))) {
			this.fail('A relay connection was refused.');
			throw new Error('A relay connection was refused.');
		}
		await this.peer.setRemoteDescription({ type: type === 'sdp_offer' ? 'offer' : 'answer', sdp });
		for (const candidate of this.pendingRemote.splice(0)) await this.peer.addIceCandidate(candidate);
		if (type === 'sdp_offer') {
			await this.peer.setLocalDescription(await this.peer.createAnswer());
			await this.announce('sdp_answer');
		}
	}

	async receiveCandidates(candidates: Candidate[]): Promise<void> {
		if (this.closed) return;
		for (const candidate of candidates) {
			const value = candidate as RTCIceCandidateInit;
			if (typeof value.candidate === 'string' && relayCandidate(value.candidate)) {
				this.fail('A relay connection was refused.');
				throw new Error('A relay connection was refused.');
			}
			if (!this.peer.remoteDescription) this.pendingRemote.push(value);
			else await this.peer.addIceCandidate(value);
		}
	}

	private async announce(type: 'sdp_offer' | 'sdp_answer'): Promise<void> {
		const sdp = this.peer.localDescription?.sdp;
		if (!sdp) throw new Error('The browser did not create a connection description.');
		await this.events.description(type, sdp);
		if (this.closed) return;
		this.announced = true;
		const candidates = this.pendingLocal.splice(0);
		if (candidates.length) await this.events.candidates(candidates);
	}

	private attach(channel: RTCDataChannel): void {
		this.channelValue = channel;
		channel.binaryType = 'arraybuffer';
		channel.addEventListener('message', this.holdMessage, true);
		channel.onopen = () => void this.onOpen();
		channel.onclose = () => this.lose();
		channel.onerror = () => this.lose();
		if (channel.readyState === 'open') void this.onOpen();
	}

	private async onOpen(): Promise<void> {
		if (this.closed || this.opened) return;
		this.opened = true;
		clearTimeout(this.setupTimer);
		try {
			await this.connectionInfo();
			if (this.closed) return;
			const local = this.peer.localDescription?.sdp;
			const remote = this.peer.remoteDescription?.sdp;
			if (!local || !remote) throw new Error('The secure connection has no fingerprints.');
			const code = await (this.role === 'sender' ? shortCode(local, remote) : shortCode(remote, local));
			if (this.closed) return;
			this.events.code(code);
			this.events.open();
			if (!this.closed) {
				this.iceTransport = this.peer.sctp?.transport?.iceTransport;
				this.iceTransport?.addEventListener('selectedcandidatepairchange', this.selectedPairChanged);
				this.monitor = setInterval(() => { void this.connectionInfo(); }, 5_000);
			}
		} catch {
			this.fail('The browser could not verify the secure connection.');
		}
	}

	/** Browser-reported transport information, without candidate addresses or IDs. */
	async connectionInfo(): Promise<ConnectionInfo> {
		const unknown: ConnectionInfo = { dtls: 'unknown', path: 'unknown', sentBytes: null, receivedBytes: null };
		if (this.closed) return unknown;
		try {
			const report = await this.peer.getStats();
			const info = summarizeConnectionStats(report, this.peer.sctp?.transport?.state);
			if (info.path === 'relay') this.fail('A relay connection was refused.');
			return info;
		} catch {
			return unknown;
		}
	}

	private lose(): void {
		if (this.closed) return;
		this.close();
		this.events.lost();
	}

	private fail(message: string): void {
		if (this.closed) return;
		this.close();
		this.events.error(message);
	}

	close(): void {
		if (this.closed) return;
		this.closed = true;
		clearTimeout(this.lossTimer);
		clearTimeout(this.setupTimer);
		clearInterval(this.monitor);
		this.iceTransport?.removeEventListener('selectedcandidatepairchange', this.selectedPairChanged);
		this.peer.onicecandidate = null;
		this.peer.ondatachannel = null;
		this.peer.onconnectionstatechange = null;
		if (this.channelValue) {
			this.channelValue.removeEventListener('message', this.holdMessage, true);
			this.channelValue.onopen = null;
			this.channelValue.onclose = null;
			this.channelValue.onerror = null;
			this.channelValue.close();
		}
		this.heldMessages = [];
		this.heldBytes = 0;
		this.peer.close();
	}
}
