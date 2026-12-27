import { api, ApiError, getSession } from '../account';
import { siteBase } from '../site/base';
import { SignalingClient, type Status } from '../signaling/client';
import { describeEnd, describeError, describeRefusal, describeWarning } from '../signaling/errors';
import { createTabs } from '../signaling/tabs';
import type { Candidate, Control, Envelope, Role, ShareState } from '../signaling/protocol';
import { PeerConnection, type ConnectionInfo } from './rtc';
export type { ConnectionInfo } from './rtc';

export interface RequestIdentity { requestId: string; email: string }
export interface ShareDetails {
	pending: RequestIdentity[];
	approved: RequestIdentity | null;
	locked: boolean;
	status: 'open' | 'closed' | 'expired';
	completed: boolean;
	tailnet: boolean;
	senderEmail: string;
}
interface Grant { shareId: string; authorization: string; tailnet?: boolean; senderEmail?: string }
export type ConnectPhase = 'idle' | 'creating' | 'waiting' | 'approval' | 'connecting' | 'compare' | 'verified' | 'rejected' | 'closed' | 'failed';
export interface ConnectSnapshot {
	phase: ConnectPhase;
	shareId: string | null;
	role: Role | null;
	joinCode: string | null;
	requests: RequestIdentity[];
	peer: string | null;
	sas: string | null;
	status: Status;
	locked: boolean;
	tailnet: boolean;
	localConfirmed: boolean;
	peerConfirmed: boolean;
	transferCompleted: boolean;
	approvalId: string | null;
	error: string | null;
}
export interface VerifiedConnection {
	channel: RTCDataChannel;
	maxMessageSize: number;
	negotiation: number;
	peerBinding: string;
	releaseBufferedMessages?: () => void;
}

const initial = (): ConnectSnapshot => ({
	phase: 'idle', shareId: null, role: null, joinCode: null, requests: [], peer: null, sas: null,
	status: 'waiting', locked: false, tailnet: false, localConfirmed: false, peerConfirmed: false, transferCompleted: false, approvalId: null, error: null
});

/** Owns one share and its trust gates. No SAS or file data passes through the service. */
export class ConnectController {
	private value = initial();
	private readonly listeners = new Set<(state: ConnectSnapshot) => void>();
	private client: SignalingClient | null = null;
	private peerConnection: PeerConnection | null = null;
	private peerAttempt = 0;
	private authorization = '';
	private grantAt = 0;
	private grantRefresh: Promise<string> | null = null;
	private prepared: { shareId: string; code: string; grant: Grant } | null = null;
	private ownConfirmed = false;
	private peerConfirmed = false;
	private channelOpen = false;
	private generation = 0;
	private refreshSequence = 0;
	private reconnectStarted: number | null = null;
	private reconnectAttempts = 0;
	private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
	private replacing = false;

	subscribe(listener: (state: ConnectSnapshot) => void): () => void {
		this.listeners.add(listener);
		listener(this.snapshot());
		return () => this.listeners.delete(listener);
	}

	snapshot(): ConnectSnapshot { return { ...this.value, requests: [...this.value.requests] }; }

	private update(change: Partial<ConnectSnapshot>): void {
		this.value = { ...this.value, ...change };
		for (const listener of this.listeners) listener(this.snapshot());
	}

	private clear(): void {
		this.generation++;
		this.client?.stop();
		this.client = null;
		this.peerConnection?.close();
		this.peerConnection = null;
		this.peerAttempt = 0;
		this.authorization = '';
		this.grantRefresh = null;
		this.prepared = null;
		this.ownConfirmed = this.peerConfirmed = this.channelOpen = false;
		this.replacing = false;
		this.stopReconnect();
	}

	dispose(): void {
		this.clear();
		this.value = initial();
		this.listeners.clear();
	}

	private async begin(grant: Grant, role: Role, change: Partial<ConnectSnapshot>, expectedGeneration: number): Promise<void> {
		const session = await getSession();
		if (expectedGeneration !== this.generation) throw new Error('This connection has ended.');
		if (!session.user) throw new Error('Sign in to open this share.');
		this.clear();
		this.authorization = grant.authorization;
		this.grantAt = Date.now();
		this.value = initial();
		this.update({ shareId: grant.shareId, role, phase: 'waiting', ...change });
		const generation = this.generation;
		this.client = new SignalingClient({
			shareId: grant.shareId, role, baseUrl: siteBase, credentials: 'same-origin',
			principal: () => this.principal(generation),
			tabs: createTabs(`${session.user.id}:${grant.shareId}:${role}`),
			onStatus: (status) => {
				if (generation !== this.generation) return;
				if (status === 'following' && this.peerConnection) this.dropPeer();
				this.update({ status });
			},
			onState: (state) => { if (generation === this.generation) this.state(state); },
			onControl: (control) => { if (generation === this.generation) this.control(control); },
			onMessage: (envelope) => generation === this.generation ? this.message(envelope) : undefined,
			onOfferNeeded: (attempt) => generation === this.generation ? this.offer(attempt) : undefined,
			onEnd: (reason) => {
				if (generation !== this.generation) return;
				if (this.getVerifiedChannel()) {
					if (reason === 'closed') void this.confirmClosed(generation);
					else if (['left', 'sender_left', 'rejected', 'superseded', 'expired'].includes(reason)) {
						this.endDirect(describeEnd(reason), reason === 'rejected' ? 'rejected' : 'closed');
					}
					return;
				}
				this.stopReconnect();
				this.dropPeer();
				this.update({ phase: reason === 'rejected' ? 'rejected' : 'closed', error: describeEnd(reason) });
			},
			onError: (error) => {
				if (generation !== this.generation) return;
				if (error.kind === 'refused' && ['unauthenticated', 'access_denied'].includes(error.refusal.category)) {
					this.revoke(describeError(error));
					return;
				}
				if (this.getVerifiedChannel()) {
					if (error.kind === 'refused' && error.refusal.category === 'share_ended') void this.confirmClosed(generation);
					return;
				}
				this.stopReconnect();
				this.dropPeer();
				this.update({ phase: 'failed', error: describeError(error) });
			},
			onAuthorizationDenied: (refusal) => {
				if (generation === this.generation && this.getVerifiedChannel()) this.revoke(describeRefusal(refusal));
			},
			onWarning: (warning) => { if (generation === this.generation) this.update({ error: describeWarning(warning) }); }
		});
	}

	private async principal(generation: number): Promise<string> {
		if (generation !== this.generation) throw new Error('This connection has ended.');
		if (Date.now() - this.grantAt < 10 * 60_000) return this.authorization;
		if (!this.grantRefresh) {
			const { shareId, role } = this.value;
			this.grantRefresh = api<Grant>(`/api/shares/${shareId}/grant`, { role }).then((grant) => {
				if (generation !== this.generation) throw new Error('This connection has ended.');
				this.authorization = grant.authorization;
				this.grantAt = Date.now();
				return this.authorization;
			}).catch((error: unknown) => {
				if (generation === this.generation && this.authorizationDenied(error)) this.revoke(this.asError(error).message);
				throw error;
			}).finally(() => { if (generation === this.generation) this.grantRefresh = null; });
		}
		return this.grantRefresh;
	}

	async create(tailnet = false): Promise<void> {
		this.clear();
		const generation = this.generation;
		this.value = initial();
		this.update({ phase: 'creating', tailnet });
		try {
			const grant = await api<Grant>('/api/shares', { tailnet });
			await this.begin(grant, 'sender', { tailnet }, generation);
			const result = await this.send('share_created', {});
			const code = result.code;
			if (typeof code !== 'string') throw new Error('The service did not return a join code. Create a new share.');
			this.update({ joinCode: code });
			this.client?.start();
			await this.refresh();
		} catch (error) { this.failure(error); throw this.asError(error); }
	}

	/** Validate the invitation and show the sender and Tailnet setting before asking to join. */
	async prepareJoin(shareId: string, code: string): Promise<{ tailnet: boolean; senderEmail: string }> {
		const generation = this.generation;
		const normalized = code.trim();
		if (this.prepared?.shareId === shareId && this.prepared.code === normalized) {
			return { tailnet: !!this.prepared.grant.tailnet, senderEmail: this.prepared.grant.senderEmail ?? '' };
		}
		const grant = await api<Grant>('/api/shares/join', { shareId, code: normalized });
		if (generation !== this.generation) throw new Error('This connection has ended.');
		this.prepared = { shareId, code: normalized, grant };
		return { tailnet: !!grant.tailnet, senderEmail: grant.senderEmail ?? '' };
	}

	async join(shareId: string, code: string, tailnetConsent = false): Promise<void> {
		const generation = this.generation;
		try {
			const details = await this.prepareJoin(shareId, code);
			if (details.tailnet && !tailnetConsent) throw new Error('Please review and accept the Tailnet disclosure before joining.');
			const grant = this.prepared!.grant;
			await this.begin(grant, 'receiver', { tailnet: details.tailnet, peer: details.senderEmail }, generation);
			await this.send('share_join', { code: code.trim() });
			this.client?.start();
			await this.refresh();
		} catch (error) { this.failure(error); throw this.asError(error); }
	}

	/** Restores membership after a page refresh. The service negotiates a fresh connection. */
	async restore(shareId: string, role: Role): Promise<void> {
		const generation = this.generation;
		try {
			const grant = await api<Grant>(`/api/shares/${shareId}/grant`, { role });
			await this.begin(grant, role, { phase: 'connecting' }, generation);
			this.client?.start();
			await this.refresh();
		} catch (error) { this.failure(error); throw this.asError(error); }
	}

	/** Rejoin the existing share after a connection failure. Fresh SAS is always required. */
	async retry(): Promise<void> {
		const { shareId, role } = this.value;
		if (!shareId || !role) throw new Error('Open a share first.');
		await this.restore(shareId, role);
	}

	private async send(type: Parameters<SignalingClient['send']>[0], payload: object): Promise<Record<string, unknown>> {
		if (!this.client) throw new Error('Open a share first.');
		const result = await this.client.send(type, payload as never);
		if (result.status === 'accepted') return result.result;
		throw new Error(result.status === 'refused' ? describeRefusal(result.refusal) : 'The connection changed. Try again.');
	}

	async approve(requestId: string): Promise<void> {
		await this.send('share_approved', { request_id: requestId });
		if (!this.setApproval(requestId)) throw new Error('The approved receiver changed.');
		this.update({ phase: 'connecting', requests: [], error: null });
		await this.refresh();
	}

	async reject(requestId: string): Promise<void> {
		await this.send('share_rejected', { request_id: requestId });
		await this.refresh();
	}

	async confirm(matches: boolean): Promise<void> {
		if (!this.value.sas || !this.channelOpen || !this.client) throw new Error('Wait for the secure connection first.');
		if (this.ownConfirmed) return;
		const attempt = this.peerAttempt;
		if (!matches) {
			// Prevent application use immediately, while keeping the peer alive until the
			// server records the mismatch. Closing it first can race a peer's loss report.
			this.channelOpen = false;
			this.ownConfirmed = this.peerConfirmed = false;
			this.update({ phase: 'connecting', sas: null, localConfirmed: false, peerConfirmed: false,
				error: 'The codes did not match. A fresh approval is required.' });
			try {
				await this.send('sas_confirm', { confirmed: false });
			} catch (error) {
				if (this.peerAttempt === attempt) throw error;
			} finally {
				if (this.peerAttempt === attempt) this.dropPeer();
			}
			await this.refresh();
			return;
		}
		this.peerConnection?.allowIncoming();
		await this.send('sas_confirm', { confirmed: true });
		if (this.peerAttempt !== attempt) return;
		this.ownConfirmed = true;
		this.update({ localConfirmed: true, error: null });
		this.checkVerified();
	}

	async close(): Promise<void> {
		const shareId = this.value.shareId;
		if (!shareId) return;
		if (this.value.role === 'sender') await this.authorized(`/api/shares/${shareId}/action`, { action: 'close' });
		await this.client?.leave();
		this.clear();
		this.update({ phase: 'closed', sas: null, error: null });
	}

	async unlock(): Promise<void> {
		if (!this.value.shareId) throw new Error('Open a share first.');
		await this.authorized(`/api/shares/${this.value.shareId}/action`, { action: 'unlock' });
		await this.refresh();
	}

	/** Remove the approved receiver, retaining the invitation for a new request. */
	async replace(): Promise<void> {
		if (!this.value.shareId || this.value.role !== 'sender') throw new Error('Open a sender share first.');
		this.replacing = true;
		try {
			await this.authorized(`/api/shares/${this.value.shareId}/action`, { action: 'replace' });
			this.dropPeer();
			this.update({ phase: 'waiting', peer: null, approvalId: null, error: null });
			await this.refresh();
		} finally { this.replacing = false; }
	}

	async regenerate(): Promise<void> {
		if (!this.value.shareId) throw new Error('Open a share first.');
		const tailnet = this.value.tailnet;
		const generation = this.generation;
		const grant = await this.authorized<Grant>(`/api/shares/${this.value.shareId}/action`, { action: 'regenerate' });
		await this.begin(grant, 'sender', { tailnet }, generation);
		const result = await this.send('share_created', {});
		if (typeof result.code !== 'string') throw new Error('The service did not return a join code.');
		this.update({ joinCode: result.code });
		this.client?.start();
		await this.refresh();
	}

	useThisTab(): void { this.client?.useThisTab(); }

	getVerifiedChannel(): VerifiedConnection | null {
		const peer = this.peerConnection;
		const channel = peer?.channel;
		if (!peer || !channel || !this.value.approvalId || channel.readyState !== 'open' || !this.channelOpen || !this.ownConfirmed || !this.peerConfirmed) return null;
		return {
			channel, maxMessageSize: peer.maxMessageSize, negotiation: this.peerAttempt, peerBinding: this.value.approvalId,
			releaseBufferedMessages: () => peer.releaseBufferedMessages()
		};
	}

	/** A live, privacy-safe view of this verified WebRTC transport. */
	async connectionInfo(): Promise<ConnectionInfo | null> {
		const peer = this.peerConnection;
		const verified = this.getVerifiedChannel();
		if (!peer || !verified) return null;
		const info = await peer.connectionInfo();
		if (peer !== this.peerConnection || !this.getVerifiedChannel() || info.path === 'relay') return null;
		return info;
	}

	async acceptManifest(): Promise<void> {
		const connection = this.getVerifiedChannel();
		if (this.value.role !== 'receiver' || !this.value.shareId || !connection) throw new Error('The secure connection is not ready.');
		await this.authorized(`/api/shares/${this.value.shareId}/gate`, { negotiation: connection.negotiation });
	}

	async complete(): Promise<void> {
		const connection = this.getVerifiedChannel();
		const client = this.client;
		const generation = this.generation;
		if (this.value.role !== 'receiver' || !connection || !client) throw new Error('The secure connection is not ready.');
		const outcome = await client.send('transfer_complete', {});
		if (generation !== this.generation || this.getVerifiedChannel()?.negotiation !== connection.negotiation) {
			throw new Error('The secure connection changed before completion was confirmed.');
		}
		if (outcome.status !== 'accepted') {
			const confirmed = (outcome.status === 'unconfirmed' || outcome.status === 'failed') && await this.completionStatus();
			if (!confirmed || generation !== this.generation || this.getVerifiedChannel()?.negotiation !== connection.negotiation) {
				throw new Error('The service has not confirmed completion. Try again while the connection remains active.');
			}
		}
		this.update({ phase: 'closed', transferCompleted: true, error: null });
	}

	/** Confirm the receiver's attestation for this exact approval before reporting success. */
	async completionStatus(): Promise<boolean> {
		const { shareId, approvalId, role } = this.value;
		const generation = this.generation;
		if (!shareId || !approvalId || !role) return false;
		const deadline = Date.now() + 5_000;
		while (generation === this.generation && this.value.approvalId === approvalId) {
			const remaining = deadline - Date.now();
			if (remaining <= 0) return false;
			let timer: ReturnType<typeof setTimeout> | undefined;
			try {
				const detail = await Promise.race([
					this.authorized<ShareDetails>(`/api/shares/${shareId}`),
					new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Confirmation timed out.')), remaining); })
				]);
				if (generation !== this.generation || this.value.approvalId !== approvalId) return false;
				if (detail.approved?.requestId !== approvalId) return false;
				if (detail.status !== 'open') {
					if (detail.status !== 'closed' || detail.completed !== true) return false;
					// A stepped-back sender may learn of completion from this
					// status request before the next signaling check-in.
					this.update({ phase: 'closed', transferCompleted: true, error: null });
					return true;
				}
			} catch {
				// A missing response or an authorization denial never establishes completion.
				return false;
			} finally { clearTimeout(timer); }
			await new Promise<void>((resolve) => setTimeout(resolve, Math.min(500, Math.max(0, deadline - Date.now()))));
		}
		return false;
	}

	private async refresh(): Promise<void> {
		const { shareId } = this.value;
		const generation = this.generation;
		const sequence = ++this.refreshSequence;
		if (!shareId) return;
		let detail: ShareDetails;
		try {
			detail = await api<ShareDetails>(`/api/shares/${shareId}`);
		} catch (error) {
			if (generation === this.generation && this.authorizationDenied(error)) this.revoke(this.asError(error).message);
			throw error;
		}
		if (generation !== this.generation || sequence !== this.refreshSequence) return;
		const peer = this.value.role === 'sender' ? detail.approved?.email ?? null : detail.senderEmail;
		if (detail.approved?.requestId && !this.setApproval(detail.approved.requestId)) return;
		const phase = this.value.role === 'sender' && (this.value.phase === 'waiting' || this.value.phase === 'approval')
			? (detail.pending.length ? 'approval' : 'waiting') : this.value.phase;
		this.update({ requests: detail.pending, peer, locked: detail.locked, tailnet: !!detail.tailnet, phase });
		this.checkVerified();
		if (detail.status !== 'open') {
			if (this.getVerifiedChannel() && detail.completed) {
				this.update({ phase: 'closed', transferCompleted: true });
			} else {
				this.endDirect('This share has ended.');
			}
		}
	}

	private state(state: ShareState): void {
		if (state.approved_request_id && !this.setApproval(state.approved_request_id)) return;
		if (state.share_status !== 'open') {
			if (this.getVerifiedChannel()) {
				if (state.share_status === 'closed') void this.confirmClosed(this.generation);
				else this.endDirect('This share has expired.');
			} else {
				this.dropPeer();
				this.update({ phase: 'closed' });
			}
		} else if (!this.getVerifiedChannel() && this.value.phase !== 'compare') {
			// A signaling ID alone is insufficient for the person deciding who
			// gets access. Only offer approval with a current verified identity.
			const requests = this.value.requests.filter((request) => state.pending_request_ids?.includes(request.requestId));
			const phase = state.own_status === 'pending' ? 'waiting'
				: state.approved_request_id ? 'connecting'
				: requests.length ? 'approval' : 'waiting';
			this.update({ phase, requests, locked: !!state.locked });
		}
		void this.refresh().catch(() => undefined);
		this.checkVerified();
	}

	private control(control: Control): void {
		if (control.type === 'restart') {
			if (this.peerAttempt >= control.negotiation) return;
			if (this.peerAttempt && this.peerAttempt < control.negotiation) {
				this.startReconnect();
				this.dropPeer();
			}
			this.update({ phase: 'connecting', error: null });
		} else if (control.type === 'peer_left') {
			if (this.getVerifiedChannel()) {
				if (control.request_id && this.value.approvalId && control.request_id !== this.value.approvalId) {
					void this.refresh().catch(() => undefined);
					return;
				}
				if (control.reason === 'timed_out' || control.reason === 'failed') return;
				if (this.replacing && control.reason === 'left') {
					this.dropPeer();
					this.update({ phase: 'waiting', peer: null, approvalId: null, error: null });
					return;
				}
				this.endDirect('The other person left or was removed from this share.');
				return;
			}
			this.dropPeer();
			this.update({ phase: 'waiting', peer: null, approvalId: null, error: 'The other person left the share.' });
			void this.refresh().catch(() => undefined);
		} else if (control.type === 'trust_failed') {
			this.stopReconnect();
			this.dropPeer();
			this.update({ phase: 'waiting', approvalId: null, requests: [], peer: this.value.role === 'sender' ? null : this.value.peer, locked: control.locked,
				error: control.reason === 'mismatch' ? 'The codes did not match. A fresh approval is required.' : 'The comparison timed out.' });
			void this.refresh().catch(() => undefined);
		} else if (control.type === 'share_locked') {
			this.update({ locked: true });
		} else if (control.type === 'replaced') {
			if (this.getVerifiedChannel()) {
				this.endDirect('Another tab or browser is using this share.');
				return;
			}
			this.dropPeer();
			this.update({ phase: 'waiting', error: 'Another tab or browser is using this share.' });
		}
	}

	private async message(envelope: Envelope): Promise<void> {
		if (envelope.type === 'transfer_complete') {
			// Keep the channel alive until the transfer engine has drained its final messages.
			this.update({ phase: 'closed', transferCompleted: true, error: null });
			return;
		}
		if (envelope.type === 'share_request' || envelope.type === 'share_approved' || envelope.type === 'share_rejected') {
			if (envelope.type === 'share_rejected' && this.value.role === 'receiver') {
				this.dropPeer();
				this.update({ phase: 'rejected', error: 'The sender did not approve your request.' });
				return;
			}
			if (envelope.type === 'share_approved' && this.value.role === 'receiver') {
				if (!this.setApproval(envelope.payload.request_id)) return;
				this.update({ phase: 'connecting', error: null });
			}
			await this.refresh();
			return;
		}
		if (this.client?.status === 'following') return;
		if (envelope.type === 'sdp_offer') {
			const attempt = envelope.payload.negotiation;
			const peer = this.forAttempt(attempt);
			await peer.receiveDescription('sdp_offer', envelope.payload.sdp);
		} else if (envelope.type === 'sdp_answer') {
			if (this.peerAttempt === envelope.payload.negotiation) await this.peerConnection?.receiveDescription('sdp_answer', envelope.payload.sdp);
		} else if (envelope.type === 'ice_candidate') {
			if (this.peerAttempt === envelope.payload.negotiation) await this.peerConnection?.receiveCandidates(envelope.payload.candidates);
		} else if (envelope.type === 'sas_confirm' && this.peerAttempt === envelope.payload.negotiation) {
			if (envelope.payload.confirmed) {
				this.peerConfirmed = true;
				this.update({ peerConfirmed: true });
				this.checkVerified();
			} else {
				this.dropPeer();
				this.update({ phase: 'waiting', approvalId: null, requests: [], error: 'The codes did not match.' });
				await this.refresh();
			}
		}
	}

	private async offer(attempt: number): Promise<void> {
		const peer = this.forAttempt(attempt);
		await peer.offer();
	}

	private forAttempt(attempt: number): PeerConnection {
		if (this.peerConnection && this.peerAttempt === attempt) return this.peerConnection;
		if (this.reconnectStarted !== null && ++this.reconnectAttempts > 3) {
			this.failReconnect();
			throw new Error('The direct connection could not be restored.');
		}
		this.dropPeer();
		const role = this.value.role;
		if (!role) throw new Error('Open a share first.');
		this.peerAttempt = attempt;
		const current = () => this.peerAttempt === attempt && this.peerConnection === peer;
		const peer = new PeerConnection(role, {
			description: async (type, sdp) => {
				if (!current()) return;
				await this.send(type, { sdp });
			},
			candidates: async (candidates: Candidate[]) => {
				if (!current()) return;
				const result = await this.client!.sendCandidates(candidates);
				if (result.status !== 'accepted') throw new Error('Connection details could not be sent.');
			},
			code: (sas) => { if (current()) this.update({ sas, phase: 'compare', error: null }); },
			open: () => {
				if (!current()) return;
				this.channelOpen = true;
				// The network deadline ends at DTLS establishment. Human comparison can take longer.
				this.stopReconnect();
				this.client?.directConnected(attempt);
				this.checkVerified();
			},
			lost: () => { if (current()) void this.lost(attempt); },
			error: (error) => { if (current()) this.revoke(error); }
		});
		this.peerConnection = peer;
		this.update({ phase: 'connecting', error: null });
		return peer;
	}

	private checkVerified(): void {
		if (!this.value.transferCompleted && this.getVerifiedChannel()) {
			this.update({ phase: 'verified', error: null });
		}
	}

	/** A replacement approval must never inherit the previous peer's direct channel. */
	private setApproval(id: string): boolean {
		if (this.value.approvalId && this.value.approvalId !== id) {
			this.endDirect('The approved receiver changed. Start a new transfer.');
			return false;
		}
		if (this.value.approvalId !== id) this.update({ approvalId: id });
		return true;
	}

	private dropPeer(): void {
		this.peerConnection?.close();
		this.peerConnection = null;
		this.peerAttempt = 0;
		this.ownConfirmed = this.peerConfirmed = this.channelOpen = false;
		if (this.value.sas || this.value.localConfirmed || this.value.peerConfirmed) {
			this.update({ sas: null, localConfirmed: false, peerConfirmed: false });
		}
	}

	private async lost(attempt: number): Promise<void> {
		this.dropPeer();
		if (this.value.transferCompleted) {
			// The other person can leave as soon as their copy is complete.
			// Do not ask the service to reopen an already closed share.
			this.stopReconnect();
			this.client?.stop();
			return;
		}
		this.startReconnect();
		if (this.reconnectAttempts >= 3) { this.failReconnect(); return; }
		this.update({ phase: 'connecting', error: 'The direct connection was lost. Retrying requires a new code comparison.' });
		await this.client?.directLost(attempt);
	}

	private startReconnect(): void {
		if (this.reconnectStarted !== null) return;
		this.reconnectStarted = Date.now();
		const generation = this.generation;
		this.reconnectTimer = setTimeout(() => {
			if (generation === this.generation && this.reconnectStarted !== null) this.failReconnect();
		}, 30_000);
	}

	private stopReconnect(): void {
		clearTimeout(this.reconnectTimer);
		this.reconnectTimer = undefined;
		this.reconnectStarted = null;
		this.reconnectAttempts = 0;
	}

	private failReconnect(): void {
		this.stopReconnect();
		this.dropPeer();
		// Keep the server's short-lived place for a user-initiated retry.
		this.client?.stop();
		this.update({ phase: 'failed', error: 'Direct connection could not be established. Your network may be blocking peer-to-peer connections.' });
	}

	private asError(error: unknown): Error { return error instanceof Error ? error : new Error('The share could not be opened.'); }
	private failure(error: unknown): void { this.update({ phase: 'failed', error: this.asError(error).message }); }
	private authorizationDenied(error: unknown): boolean {
		return error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 419);
	}
	/** A denial from a current share operation invalidates its direct channel too. */
	private async authorized<T>(path: string, body?: object): Promise<T> {
		const generation = this.generation;
		try {
			const result = await api<T>(path, body);
			if (generation !== this.generation) throw new Error('This connection has ended.');
			return result;
		} catch (error) {
			if (generation === this.generation && this.authorizationDenied(error)) this.revoke(this.asError(error).message);
			throw error;
		}
	}
	/** A closed share may be a successful completion. Confirm that distinction before
	 * retaining the direct channel to drain the final protocol messages. */
	private async confirmClosed(generation: number): Promise<void> {
		if (this.value.transferCompleted) return;
		const shareId = this.value.shareId;
		if (!shareId) return;
		try {
			const detail = await api<ShareDetails>(`/api/shares/${shareId}`);
			if (generation !== this.generation) return;
			if (detail.status === 'closed' && detail.completed) {
				this.update({ phase: 'closed', transferCompleted: true, error: null });
				return;
			}
		} catch {
			if (generation !== this.generation) return;
		}
		if (this.value.transferCompleted) return;
		if (generation === this.generation) this.endDirect('This share has ended.');
	}
	private endDirect(message: string, phase: 'closed' | 'rejected' = 'closed'): void {
		this.clear();
		this.update({ phase, sas: null, approvalId: null, localConfirmed: false, peerConfirmed: false, status: 'stopped', error: message });
	}
	private revoke(message: string): void {
		this.clear();
		this.update({ phase: 'failed', sas: null, approvalId: null, localConfirmed: false, peerConfirmed: false, status: 'stopped', error: message });
	}
}
