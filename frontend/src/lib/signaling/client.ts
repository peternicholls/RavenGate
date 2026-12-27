import { splitCandidates } from './batches';
import { systemClock, type Clock } from './clock';
import type { Connection } from './connection';
import { createEnvelope } from './envelope';
import { RefusedError, type ClientError, type ClientWarning, type Refusal } from './errors';
import { poll, type PollResult } from './poll';
import {
	CLIENT,
	LIMITS,
	MESSAGES,
	TIMES,
	type Candidate,
	type ClientMessageType,
	type Control,
	type DirectState,
	type EndReason,
	type Envelope,
	type Item,
	type Payloads,
	type Role,
	type ShareState
} from './protocol';
import { backoff, withRetry, type Attempt } from './retry';
import { postLeave, postMessage, type PostResult } from './send';
import { openStream } from './stream';
import { SeparateTabs, type Tabs } from './tabs';

/** A stream sends something every second, so four seconds of silence means that it is blocked. */
const SILENCE_MS = 4_000;
/** A stream that lasted this long worked, even if the network then dropped it. */
const HELD_MS = 5_000;
const FAILED_STREAMS = 2;
const REQUEST_TIMEOUT_MS = 15_000;
/** The service may count a connection for this long after the client closed it. */
const CLOSING_MS = 3_000;

/** `direct`: this client has stepped back, so it holds no connection to the service. */
export type Status = 'following' | 'streaming' | 'polling' | 'waiting' | 'direct' | 'stopped';

export type SendOutcome =
	| { status: 'accepted'; duplicate: boolean; result: Record<string, unknown> }
	/** Refused, but the exchange continues. Tell the user if the refusal concerns them. */
	| { status: 'refused'; refusal: Refusal }
	/** The message belonged to an earlier setup attempt, which has been replaced. */
	| { status: 'dropped' }
	/** The service may have accepted a completion report. Check authoritative state before retrying. */
	| { status: 'unconfirmed'; outcome: 'outcome_unknown' | 'not_accepted' }
	/** The client has stopped. */
	| { status: 'failed' };

/** What happened to a set of candidates, which may need several messages. */
export interface CandidatesOutcome {
	/** The first outcome that was not `accepted`, if any. */
	status: SendOutcome['status'];
	sent: number;
	/** Too large, or beyond the allowance for the share. */
	refused: number;
}

/** Candidates have their own method, because they must be split first. */
export type SendableType = Exclude<ClientMessageType, 'ice_candidate'>;

/** The client adds the setup attempt number itself. */
export type Outgoing<T extends ClientMessageType> = Omit<Payloads[T], 'negotiation'>;

export interface ClientOptions {
	shareId: string;
	role: Role;
	/** Returns the Authorization header. */
	principal: () => string | Promise<string>;
	baseUrl?: string;
	fetch?: typeof fetch;
	credentials?: RequestCredentials;
	clock?: Clock;
	tabs?: Tabs;
	/** Starts by polling, for networks that are known to block streams. */
	pollOnly?: boolean;
	/** Applies one message. The client acknowledges it only after this has finished without an error. */
	onMessage?: (envelope: Envelope) => void | Promise<void>;
	/**
	 * The sender must create an offer for this setup attempt. Called once for each attempt. It may wait
	 * for `send`. If it fails while the attempt is current, the client leaves and reports `offer_failed`.
	 */
	onOfferNeeded?: (attempt: number) => void | Promise<void>;
	onState?: (state: ShareState) => void;
	onControl?: (control: Control) => void;
	onStatus?: (status: Status) => void;
	onEnd?: (reason: EndReason) => void;
	onError?: (error: ClientError) => void;
	/** An explicit authorization denial remains significant during a direct transfer. */
	onAuthorizationDenied?: (refusal: Refusal) => void;
	/** Something was left out, but the exchange continues. */
	onWarning?: (warning: ClientWarning) => void;
}

interface Queued {
	type: ClientMessageType;
	payload: object;
	attempt: number | null;
	resolve: (outcome: SendOutcome) => void;
	onCandidatesSent?: (count: number) => void;
	/** Set on a ping that reports a lost direct connection. */
	direct?: DirectState;
}

/** Thrown inside the client when it must ask for a resynchronisation. */
class NeedsResync extends Error {}

/** Whether a check-in that was refused may succeed at the next interval. */
function mayPass(refusal: Refusal): boolean {
	return refusal.retryable || refusal.category === 'unauthenticated' || refusal.category === 'limit_exceeded';
}

function untilAborted(signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted) return resolve();
		signal.addEventListener('abort', () => resolve(), { once: true });
	});
}

/**
 * Sends and receives signaling messages for one share. Callers use it in the same way whether
 * items arrive by stream or poll.
 */
export class SignalingClient {
	/** The last applied position, or undefined if this page has none. */
	position: number | undefined;
	/** The current setup attempt. */
	attempt = 1;
	status: Status = 'waiting';

	private readonly options: ClientOptions;
	private readonly clock: Clock;
	private readonly tabs: Tabs;
	private readonly connection: Connection;
	private readonly stopping = new AbortController();
	private readonly seen = new Set<string>();
	private readonly sentAt: number[] = [];
	private readonly queue: Queued[] = [];
	/** The item being applied, whether this tab received it or another one did. */
	private applying: Promise<void> = Promise.resolve();
	private sending = false;
	private started = false;
	private method: 'stream' | 'poll';
	private receiving = new AbortController();

	private approved = false;
	private setupComplete = false;
	private offeredFor = 0;
	private setupStarted = false;
	private hasLed = false;

	private acknowledged = -1;
	private cancelAcknowledge: (() => void) | undefined;
	private needsResync = false;
	private recoveries = 0;
	private failedStreams = 0;
	private failures = 0;
	private lastContact = 0;
	/** Known only after the service has refused a batch. */
	private candidatesLeft: number | undefined;
	/** Keeps this session's place while an older stream closes. Used for the next stream only. */
	private claim: string | undefined;

	private leading = false;
	/** The latest setup attempts that this person and the other one have confirmed. */
	private confirmed = { own: 0, peer: 0 };
	/** The setup attempts for which the application has reported a direct connection, and its loss. */
	private directFor = 0;
	private lostFor = 0;
	private steppedBack = false;
	private reporting = false;
	private cancelReport: (() => void) | undefined;
	private checkInAt = 0;
	/** Items are stored that this client has not collected. */
	private waiting = false;
	private holding: 'stream' | 'poll' | undefined;
	private lastHeld = 0;
	/** Until this time, `replaced` may have meant this client's own closing connection. */
	private unsureUntil = 0;
	/** How to connect if it did. */
	private ownMethod: 'stream' | 'poll' = 'stream';

	constructor(options: ClientOptions) {
		this.options = options;
		this.clock = options.clock ?? systemClock;
		this.tabs = options.tabs ?? new SeparateTabs();
		this.method = options.pollOnly ? 'poll' : 'stream';
		this.connection = {
			baseUrl: options.baseUrl ?? '',
			shareId: options.shareId,
			principal: options.principal,
			credentials: options.credentials,
			fetch: options.fetch ?? ((...request) => fetch(...request))
		};
		this.tabs.listen((note) => {
			switch (note.kind) {
				case 'item':
					// While this tab leads, the service delivers everything to it.
					if (!this.leading) void this.inTurn(() => this.follow(note.item));
					return;
				case 'setup':
					this.setupStarted = true;
					return;
				case 'hello':
					if (this.hasLed) {
						this.tabs.tell({ kind: 'welcome', position: this.position, setup: this.setupStarted });
					}
					return;
				case 'welcome':
					this.position ??= note.position;
					this.setupStarted ||= note.setup;
			}
		});
		this.tabs.tell({ kind: 'hello' });
	}

	/** Begins receiving. A sender calls this after creating the share, and a receiver after joining. */
	start(): void {
		if (this.started || this.stopping.signal.aborted) return;
		this.started = true;
		this.lastContact = this.clock.now();
		this.setStatus('following');
		this.tabs
			.lead(this.stopping.signal, (signal) => this.receive(signal))
			.catch(() => undefined);
	}

	/** Sends one message after every earlier one has been answered. */
	send<T extends SendableType>(type: T, payload: Outgoing<T>): Promise<SendOutcome> {
		return this.enqueue(type, payload);
	}

	/** Sends connection candidates in as many messages as they need. */
	async sendCandidates(candidates: readonly Candidate[]): Promise<CandidatesOutcome> {
		const { batches, oversized } = splitCandidates(candidates, this.options.shareId, this.attempt);
		if (oversized.length > 0) this.options.onWarning?.({ kind: 'candidate_too_large', count: oversized.length });

		let sent = 0;
		const outcomes = await Promise.all(
			batches.map((batch) => this.enqueue('ice_candidate', { candidates: batch }, (count) => (sent += count)))
		);
		return {
			status: outcomes.find((outcome) => outcome.status !== 'accepted')?.status ?? 'accepted',
			sent,
			refused:
				oversized.length +
				(outcomes.some((outcome) => outcome.status === 'refused') ? batches.flat().length - sent : 0)
		};
	}

	/**
	 * Tells the client that the two browsers are connected directly. Once both people have confirmed,
	 * the client closes its connection to the service and only checks in once a minute.
	 *
	 * Name the setup attempt that the direct connection belongs to. News of an earlier one is ignored.
	 */
	directConnected(attempt: number): void {
		if (attempt !== this.attempt) return;
		this.directFor = attempt;
		void this.stepBack();
	}

	/**
	 * Tells the client that the direct connection of this setup attempt is lost. The service then starts
	 * a new attempt. An old connection may close late, so news of an earlier attempt is ignored.
	 */
	async directLost(attempt: number): Promise<void> {
		if (!this.leading || attempt !== this.attempt || this.lostFor === attempt) return;
		this.lostFor = attempt;
		this.directFor = 0;
		this.cancelReport?.();

		const outcome = await this.enqueue('ping', {}, undefined, 'lost');
		if (!this.steppedBack || outcome.status === 'failed') return;
		this.comeBack(outcome.status === 'accepted' && outcome.result.replaced === true);
		this.receiving.abort();
	}

	private enqueue(
		type: ClientMessageType,
		payload: object,
		onCandidatesSent?: (count: number) => void,
		direct?: DirectState
	): Promise<SendOutcome> {
		return new Promise((resolve) => {
			if (this.stopping.signal.aborted) return resolve({ status: 'failed' });
			const attempt = MESSAGES[type].negotiated || type === 'transfer_complete' || direct ? this.attempt : null;
			if (attempt !== null && !this.setupStarted) {
				this.setupStarted = true;
				this.tabs.tell({ kind: 'setup' });
			}
			this.queue.push({ type, payload, attempt, resolve, onCandidatesSent, direct });
			void this.pump();
		});
	}

	/** Takes the stream back from another tab or browser. Call it only when the user asks. */
	useThisTab(): void {
		this.method = 'stream';
		this.unsureUntil = 0;
		this.failedStreams = 0;
		this.tabs.take();
		this.receiving.abort();
	}

	async leave(): Promise<void> {
		if (this.stopping.signal.aborted) return;
		await postLeave(this.connection, 'user', AbortSignal.timeout(REQUEST_TIMEOUT_MS));
		this.stop();
	}

	/** Stops without leaving. The service keeps the place for two minutes. */
	stop(): void {
		if (this.stopping.signal.aborted) return;
		this.stopping.abort(new DOMException('The client has stopped.', 'AbortError'));
		this.cancelAcknowledge?.();
		this.cancelReport?.();
		for (const queued of this.queue.splice(0)) queued.resolve({ status: 'failed' });
		this.tabs.close();
		this.setStatus('stopped');
	}

	// ---- Receiving ----

	private async receive(signal: AbortSignal): Promise<void> {
		if (signal.aborted) return;
		this.leading = true;
		// This happens at once, even if an item is still being applied, so that the tab follows the next leader.
		signal.addEventListener('abort', () => this.stopLeading(), { once: true });
		// An unfinished item would otherwise change the position after this tab has connected.
		await Promise.race([this.applying, untilAborted(signal)]);
		if (this.setupStarted && !this.hasLed) {
			// The direct connection closed with the tab that owned it, so setup must start again.
			this.position = undefined;
		}
		this.hasLed = true;

		while (!signal.aborted) {
			this.receiving = new AbortController();
			const current = AbortSignal.any([signal, this.receiving.signal]);
			try {
				if (this.steppedBack) {
					await this.stayDirect(current);
					continue;
				}
				const wait = this.method === 'stream' ? await this.stream(current) : await this.poll(current);
				this.failures = 0;
				if (wait > 0) {
					this.setStatus('waiting');
					await this.clock.sleep(wait, current);
				}
			} catch (error) {
				if (signal.aborted) break;
				if (this.receiving.signal.aborted) continue;
				if (error instanceof NeedsResync) {
					await this.recover();
				} else if (error instanceof RefusedError) {
					await this.waitAfterRefusal(error.refusal, current);
				} else {
					await this.waitAfterFailure(current);
				}
			}
		}
	}

	/** Another tab leads now. Its first request starts a new setup attempt. */
	private stopLeading(): void {
		this.leading = false;
		this.steppedBack = false;
		this.directFor = 0;
		this.cancelReport?.();
		if (!this.stopping.signal.aborted) this.setStatus('following');
	}

	private async stream(signal: AbortSignal): Promise<number> {
		const silent = new AbortController();
		let cancel = this.clock.after(SILENCE_MS, () => silent.abort());
		const started = this.clock.now();
		let worked = false;

		this.holding = 'stream';
		try {
			const claim = this.claim;
			this.claim = undefined;
			const items = openStream(this.connection, {
				...this.resumeFrom(),
				claim,
				signal: AbortSignal.any([signal, silent.signal]),
				onActivity: () => {
					cancel();
					cancel = this.clock.after(SILENCE_MS, () => silent.abort());
					this.lastContact = this.clock.now();
					this.setStatus('streaming');
				}
			});
			for await (const item of items) {
				worked = true;
				await this.apply(item, true);
				if (signal.aborted || this.method !== 'stream') return 0;
			}
			// The service closes every stream within a minute, so reconnect at once.
			worked = true;
			return 0;
		} finally {
			cancel();
			this.holding = undefined;
			this.lastHeld = this.clock.now();
			if (worked || this.clock.now() - started >= HELD_MS) this.failedStreams = 0;
		}
	}

	private async poll(signal: AbortSignal): Promise<number> {
		this.setStatus('polling');
		const result = await this.pollOnce(signal);
		if (this.unsureUntil > 0) {
			// If this poll was held, or only lacked a place, nobody else is connected as this person.
			if (result.reason !== 'already_connected') {
				this.method = this.ownMethod;
				this.unsureUntil = 0;
			} else if (this.clock.now() >= this.unsureUntil) {
				this.unsureUntil = 0;
				this.options.onControl?.({ type: 'replaced' });
			}
		}
		return result.retry_after_ms;
	}

	private async pollOnce(signal: AbortSignal): Promise<PollResult> {
		const late = new AbortController();
		const cancel = this.clock.after(TIMES.poll_wait_ms + REQUEST_TIMEOUT_MS, () => late.abort());
		this.holding = 'poll';
		try {
			const result = await poll(this.connection, {
				...this.resumeFrom(),
				signal: AbortSignal.any([signal, late.signal])
			});
			this.lastContact = this.clock.now();
			for (const item of result.items) await this.apply(item, result.held);
			return result;
		} finally {
			cancel();
			this.holding = undefined;
			this.lastHeld = this.clock.now();
		}
	}

	private resumeFrom() {
		if (this.position !== undefined) this.noteAcknowledged(this.position);
		return { position: this.position, resync: this.needsResync };
	}

	/** Items are applied one at a time, even while the connection moves from one tab to another. */
	private inTurn(work: () => Promise<void>): Promise<void> {
		const done = this.applying.then(work);
		this.applying = done.catch(() => undefined);
		return done;
	}

	private apply(item: Item, held: boolean): Promise<void> {
		return this.inTurn(() => this.applyNext(item, held));
	}

	/** Applies one item once, in order. */
	private async applyNext(item: Item, held: boolean): Promise<void> {
		if (item.kind === 'control' && (item.body.type === 'state' || item.body.type === 'resync')) {
			this.applyState(item.body.state, item.body.type === 'resync', held);
			this.position = item.position!;
			this.needsResync = false;
		} else if (item.position === null) {
			this.applyUnnumbered(item.body as Control);
			return;
		} else {
			if (this.position !== undefined && item.position <= this.position) return;
			if (item.previous_position! > (this.position ?? -1)) throw new NeedsResync();
			try {
				await (item.kind === 'message' ? this.applyMessage(item.body) : this.applyControl(item.body));
			} catch (error) {
				if (error instanceof NeedsResync) throw error;
				throw new NeedsResync();
			}
			this.position = item.position;
			this.recoveries = 0;
		}
		this.tabs.tell({ kind: 'item', item });
		this.acknowledgeSoon();
		void this.stepBack();
	}

	private async applyMessage(envelope: Envelope): Promise<void> {
		if (this.seen.has(envelope.msg_id)) return;
		if (envelope.type === 'share_approved') this.approved = true;
		if ('negotiation' in envelope.payload) {
			if (envelope.payload.negotiation < this.attempt) return;
			this.moveTo(envelope.payload.negotiation);
			if (envelope.type === 'sas_confirm' && envelope.payload.confirmed) this.confirmed.peer = this.attempt;
			if (!this.setupStarted) {
				this.setupStarted = true;
				this.tabs.tell({ kind: 'setup' });
			}
		}
		await this.options.onMessage?.(envelope);
		this.seen.add(envelope.msg_id);
	}

	private applyState(state: ShareState, isResync: boolean, held: boolean): void {
		this.moveTo(state.negotiation);
		this.approved = state.approved_request_id !== null;
		this.setupComplete = state.setup_complete;
		if (state.setup_complete) this.confirmed = { own: state.negotiation, peer: state.negotiation };
		this.options.onState?.(state);
		if (isResync && held) this.offerIfNeeded();
	}

	private applyControl(control: Control): void {
		switch (control.type) {
			case 'restart':
				// Repeats, and a restart that a resync already described, change nothing.
				if (control.negotiation > this.attempt) {
					this.moveTo(control.negotiation);
					this.setupComplete = false;
				}
				// The page drops the old connection first, and then makes a new one.
				this.options.onControl?.(control);
				return this.offerIfNeeded();
			case 'peer_left':
				if (control.negotiation > this.attempt) {
					this.moveTo(control.negotiation);
					this.approved = false;
					this.setupComplete = false;
					this.setupStarted = false;
				}
				break;
			case 'trust_failed':
				this.moveTo(control.negotiation);
				this.approved = false;
				this.setupComplete = false;
				this.setupStarted = false;
				break;
		}
		this.options.onControl?.(control);
	}

	private applyUnnumbered(control: Control): void {
		if (control.type === 'replaced') {
			this.method = 'poll';
			this.options.onControl?.(control);
		} else if (control.type === 'session_ended') {
			this.stop();
			this.options.onEnd?.(control.reason);
		}
	}

	/** Moves to a later setup attempt and drops messages that belong to an earlier one. */
	private moveTo(attempt: number): void {
		if (attempt <= this.attempt) return;
		this.attempt = attempt;
		// The service gives everyone two minutes to connect again.
		if (this.steppedBack) this.comeBack();
		for (let index = this.queue.length - 1; index >= 0; index--) {
			const queued = this.queue[index];
			if (queued.attempt !== null && queued.attempt < attempt) {
				this.queue.splice(index, 1);
				queued.resolve({ status: 'dropped' });
			}
		}
	}

	/** Does not wait for the offer, because the application may itself be waiting for this client. */
	private offerIfNeeded(): void {
		if (this.options.role !== 'sender' || !this.approved || this.setupComplete) return;
		if (this.attempt <= this.offeredFor) return;
		this.offeredFor = this.attempt;
		void this.requestOffer(this.attempt);
	}

	private async requestOffer(attempt: number): Promise<void> {
		const led = this.leading;
		try {
			await this.options.onOfferNeeded?.(attempt);
		} catch {
			// A later attempt, or the tab that has taken over, makes its own offer.
			if (attempt !== this.attempt || (led && !this.leading) || this.stopping.signal.aborted) return;
			void postLeave(this.connection, 'recovery_failed', AbortSignal.timeout(REQUEST_TIMEOUT_MS));
			this.fail({ kind: 'offer_failed' });
		}
	}

	/** Another tab applied this item. Show it here too, without taking part in connection setup. */
	private async follow(item: Item): Promise<void> {
		if (item.position === null || this.stopping.signal.aborted) return;
		const isState = item.kind === 'control' && (item.body.type === 'state' || item.body.type === 'resync');
		// Only a state may move the position back.
		if (!isState && this.position !== undefined && item.position <= this.position) return;
		try {
			await this.showFollowed(item);
			if (isState) this.needsResync = false;
		} catch {
			// The other tab has already acknowledged it, so only a resynchronisation can make up for it.
			this.needsResync = true;
			this.options.onWarning?.({ kind: 'tab_incomplete' });
		}
		this.position = item.position;
	}

	private async showFollowed(item: Item): Promise<void> {
		if (item.kind === 'message') {
			if (this.seen.has(item.body.msg_id)) return;
			await this.options.onMessage?.(item.body);
			this.seen.add(item.body.msg_id);
		} else if (item.body.type === 'state' || item.body.type === 'resync') {
			this.applyState(item.body.state, false, false);
		} else {
			if ('negotiation' in item.body) this.moveTo(item.body.negotiation);
			this.options.onControl?.(item.body);
		}
	}

	// ---- Acknowledging ----

	private noteAcknowledged(position: number): void {
		this.acknowledged = Math.max(this.acknowledged, position);
	}

	/** Every request acknowledges the position. If none is sent for ten seconds, send a ping. */
	private acknowledgeSoon(): void {
		if (this.cancelAcknowledge) return;
		this.cancelAcknowledge = this.clock.after(TIMES.acknowledge_after_ms, () => {
			this.cancelAcknowledge = undefined;
			// While stepped back, the next check-in acknowledges it.
			if (!this.steppedBack && (this.position ?? -1) > this.acknowledged) void this.send('ping', {});
		});
	}

	// ---- Stepping back ----

	/** Reports the direct connection if everything is ready. Until that succeeds, the connection stays open. */
	private async stepBack(): Promise<void> {
		const attempt = this.attempt;
		const ready = this.directFor === attempt && this.confirmed.own === attempt && this.confirmed.peer === attempt;
		// Waits for the queue, because an unanswered message could still stop the client.
		if (!ready || !this.leading || this.steppedBack || this.reporting || this.sending) return;

		this.reporting = true;
		this.cancelReport?.();
		const answer = await this.checkIn(this.stopping.signal);
		this.reporting = false;
		if (this.stopping.signal.aborted || !this.leading) return;
		if (this.directFor !== attempt || this.attempt !== attempt) return this.stepBack();

		if (answer.kind === 'accepted' && answer.result.direct === true) {
			this.steppedBack = true;
			this.noteCheckIn(answer.result);
			// A poll ends by itself within seconds.
			if (this.method === 'stream') this.receiving.abort();
			return;
		}
		this.cancelReport = this.clock.after(TIMES.direct_ping_ms, () => void this.stepBack());
	}

	/** Sends one check-in, without retrying. A failure here never stops the client. */
	private async checkIn(signal: AbortSignal): Promise<PostResult> {
		const applied = this.position;
		const late = new AbortController();
		const cancel = this.clock.after(REQUEST_TIMEOUT_MS, () => late.abort());
		const answer = await postMessage(
			this.connection,
			createEnvelope('ping', this.options.shareId, {}, this.clock.now()),
			{ applied, negotiation: this.attempt, direct: 'connected', signal: AbortSignal.any([signal, late.signal]) }
		).finally(cancel);

		if (answer.kind === 'accepted') {
			this.sentAt.push(this.clock.now());
			if (applied !== undefined) this.noteAcknowledged(applied);
		} else if (answer.kind === 'refused') this.noticeAuthorization(answer.refusal);
		return answer;
	}

	private noteCheckIn(result: Record<string, unknown>): void {
		this.waiting = result.waiting === true;
		this.checkInAt = this.clock.now() + Number(result.next_ping_ms ?? TIMES.direct_ping_ms);
	}

	/** Holds no connection, and checks in at each interval until this client must connect again. */
	private async stayDirect(signal: AbortSignal): Promise<void> {
		this.setStatus('direct');
		while (this.steppedBack) {
			signal.throwIfAborted();
			// The loss is being reported. Its answer decides how to connect again.
			if (this.directFor !== this.attempt) return untilAborted(signal);
			if (this.waiting) {
				await this.collect(signal);
				continue;
			}
			const wait = this.checkInAt - this.clock.now();
			if (wait > 0) {
				await this.clock.sleep(wait, signal);
				continue;
			}

			const answer = await this.checkIn(signal);
			signal.throwIfAborted();
			if (!this.steppedBack || this.directFor !== this.attempt) continue;
			this.checkInAt = this.clock.now() + TIMES.direct_ping_ms;
			if (answer.kind === 'accepted') {
				this.noteCheckIn(answer.result);
				if (answer.result.direct !== true) {
					this.directFor = 0;
					this.comeBack(answer.result.replaced === true);
				}
			} else if (answer.kind === 'refused' && !mayPass(answer.refusal)) {
				if (this.endedSender(answer.refusal)) return;
				// A poll gives the reason if the session has ended.
				this.waiting = true;
			}
		}
	}

	/** Polls until everything stored has been applied. */
	private async collect(signal: AbortSignal): Promise<void> {
		this.waiting = false;
		try {
			let result: PollResult;
			do result = await this.pollOnce(signal);
			while (this.steppedBack && result.held && result.items.length >= LIMITS.poll_items);
		} catch (error) {
			signal.throwIfAborted();
			// The direct connection still works, so none of these is urgent. The next check-in tries again.
			if (error instanceof NeedsResync) this.needsResync = true;
			else if (error instanceof RefusedError && !mayPass(error.refusal)) {
				this.noticeAuthorization(error.refusal);
				this.fail({ kind: 'refused', refusal: error.refusal });
			} else if (error instanceof RefusedError) this.noticeAuthorization(error.refusal);
		}
	}

	/** Returns to an ordinary connection, with the full time to reconnect. */
	private comeBack(replaced = false): void {
		this.steppedBack = false;
		this.waiting = false;
		this.failures = 0;
		this.failedStreams = 0;
		this.lastContact = this.clock.now();
		if (!replaced) return;
		// The service may still be counting this client's own connection: a stream that has just closed,
		// or a poll, which holds its place until it ends even if this client gives up on it.
		const now = this.clock.now();
		const unsure = this.holding !== undefined || now - this.lastHeld < CLOSING_MS;
		this.ownMethod = this.method;
		this.method = 'poll';
		if (unsure) this.unsureUntil = now + CLOSING_MS + (this.holding === 'poll' ? TIMES.poll_wait_ms : 0);
		else {
			this.unsureUntil = 0;
			this.options.onControl?.({ type: 'replaced' });
		}
	}

	/** Connecting again would start a new session for a sender, so the client ends here instead. */
	private endedSender(refusal: Refusal): boolean {
		const ended =
			this.options.role === 'sender' && refusal.category === 'state_conflict' && refusal.reason === 'no_session';
		if (ended) {
			this.stop();
			this.options.onEnd?.('timed_out');
		}
		return ended;
	}

	// ---- Recovering ----

	private async recover(): Promise<void> {
		if (this.recoveries >= CLIENT.failed_recoveries) {
			await postLeave(this.connection, 'recovery_failed', AbortSignal.timeout(REQUEST_TIMEOUT_MS));
			this.fail({ kind: 'recovery_failed' });
			return;
		}
		this.recoveries++;
		this.needsResync = true;
	}

	private async waitAfterRefusal(refusal: Refusal, signal: AbortSignal): Promise<void> {
		this.noticeAuthorization(refusal);
		this.lastContact = this.clock.now();
		if (refusal.category === 'capacity' && refusal.reason === 'replacing') this.claim = refusal.claim;
		if (refusal.retryable) {
			this.setStatus('waiting');
			await this.clock.sleep(refusal.retry_after_ms, signal).catch(() => undefined);
			return;
		}
		this.fail({ kind: 'refused', refusal });
	}

	private noticeAuthorization(refusal: Refusal): void {
		if (refusal.category === 'unauthenticated' || refusal.category === 'access_denied') {
			this.options.onAuthorizationDenied?.(refusal);
		}
	}

	private async waitAfterFailure(signal: AbortSignal): Promise<void> {
		if (this.clock.now() - this.lastContact > TIMES.reconnection_ms) {
			this.fail({ kind: 'place_released' });
			return;
		}
		if (this.method === 'stream' && ++this.failedStreams >= FAILED_STREAMS) {
			this.method = 'poll';
			return;
		}
		this.setStatus('waiting');
		await this.clock.sleep(backoff(this.failures++, this.clock), signal).catch(() => undefined);
	}

	private fail(error: ClientError): void {
		if (this.stopping.signal.aborted) return;
		this.stop();
		this.options.onError?.(error);
	}

	// ---- Sending ----

	private async pump(): Promise<void> {
		if (this.sending) return;
		this.sending = true;
		try {
			for (let next = this.queue.shift(); next; next = this.queue.shift()) {
				next.resolve(next.type === 'ice_candidate' ? await this.deliverCandidates(next) : await this.deliver(next));
			}
		} catch {
			// Only stopping the client interrupts a delivery.
			for (const queued of this.queue.splice(0)) queued.resolve({ status: 'failed' });
		} finally {
			this.sending = false;
			void this.stepBack();
		}
	}

	/** Once the service has said how many candidates remain, sends that many and then no more. */
	private async deliverCandidates(queued: Queued): Promise<SendOutcome> {
		const { candidates } = queued.payload as { candidates: Candidate[] };
		let refusal: Refusal = { category: 'limit_exceeded', limit: 'candidates', retryable: false, remaining: 0 };

		while (true) {
			const batch = candidates.slice(0, this.candidatesLeft);
			if (batch.length === 0) return { status: 'refused', refusal };

			const outcome = await this.deliver({ ...queued, payload: { candidates: batch } });
			if (outcome.status === 'refused' && outcome.refusal.category === 'limit_exceeded' && outcome.refusal.limit === 'candidates') {
				if (this.candidatesLeft === undefined) this.options.onWarning?.({ kind: 'candidates_used_up' });
				refusal = outcome.refusal;
				// Always fewer than were just refused, so this ends even if the answer is wrong.
				this.candidatesLeft = Math.min(outcome.refusal.remaining, batch.length - 1);
				continue;
			}
			if (outcome.status !== 'accepted') return outcome;

			if (this.candidatesLeft !== undefined) this.candidatesLeft -= batch.length;
			queued.onCandidatesSent?.(batch.length);
			return batch.length === candidates.length ? outcome : { status: 'refused', refusal };
		}
	}

	private async deliver(queued: Queued): Promise<SendOutcome> {
		try {
			await this.paceMessages();
			const negotiated = MESSAGES[queued.type].negotiated;
			const payload = negotiated ? { negotiation: queued.attempt, ...queued.payload } : queued.payload;
			const envelope = createEnvelope(queued.type, this.options.shareId, payload as never, this.clock.now());

			const result = await withRetry<SendOutcome>(
				(signal) => this.post(queued, envelope, signal),
				this.clock,
				this.stopping.signal
			);
			if (result.kind === 'done') return result.value;
			if (this.isOptional(queued)) return { status: 'dropped' };
			if (queued.type === 'transfer_complete' && this.currentCompletion(queued)) {
				// A missing response cannot establish completion. Preserve the live session
				// so the caller can query the service and retry the same active transfer.
				return { status: 'unconfirmed', outcome: result.kind };
			}

			void postLeave(this.connection, 'user', AbortSignal.timeout(REQUEST_TIMEOUT_MS));
			this.fail({ kind: result.kind });
			return { status: 'failed' };
		} catch (error) {
			if (this.stopping.signal.aborted) return { status: 'failed' };
			throw error;
		}
	}

	private async post(queued: Queued, envelope: Envelope, signal: AbortSignal): Promise<Attempt<SendOutcome>> {
		if (queued.attempt !== null && queued.attempt !== this.attempt) {
			return { kind: 'done', value: { status: 'dropped' } };
		}
		const applied = this.position;
		const late = new AbortController();
		const cancel = this.clock.after(REQUEST_TIMEOUT_MS, () => late.abort());
		const answer = await postMessage(this.connection, envelope, {
			applied,
			negotiation: queued.type === 'transfer_complete' || queued.direct ? queued.attempt! : undefined,
			direct: queued.direct,
			signal: AbortSignal.any([signal, late.signal])
		}).finally(cancel);

		if (answer.kind === 'no_response') return answer;
		this.lastContact = this.clock.now();
		if (answer.kind === 'accepted') {
			this.sentAt.push(this.clock.now());
			if (applied !== undefined) this.noteAcknowledged(applied);
			if (queued.type === 'sas_confirm' && (queued.payload as Payloads['sas_confirm']).confirmed) {
				this.confirmed.own = queued.attempt!;
			}
			if (queued.type === 'share_approved') this.approvalAccepted();
			return { kind: 'done', value: { status: 'accepted', duplicate: answer.duplicate, result: answer.result } };
		}
		this.noticeAuthorization(answer.refusal);
		return this.afterRefusal(queued, answer.refusal);
	}

	private approvalAccepted(): void {
		this.approved = true;
		this.setupComplete = false;
		this.offerIfNeeded();
	}

	/** While stepped back, the exchange does not depend on these. */
	private isOptional(queued: Queued): boolean {
		return this.steppedBack && !queued.direct && (queued.type === 'ping' || queued.type === 'ice_candidate');
	}

	/** Follows "Client behaviour" in contracts/http-api.md. */
	private afterRefusal(queued: Queued, refusal: Refusal): Attempt<SendOutcome> {
		const done = (value: SendOutcome): Attempt<SendOutcome> => ({ kind: 'done', value });

		if (queued.direct && refusal.category === 'state_conflict') {
			// Connecting again shows what has changed.
			if (this.steppedBack) this.endedSender(refusal);
			return done({ status: 'refused', refusal });
		}
		if (refusal.category === 'state_conflict') {
			switch (refusal.reason) {
				case 'old_negotiation':
				case 'already_sent':
					return done({ status: 'dropped' });
				case 'already_approved':
				case 'not_pending':
					return done({ status: 'refused', refusal });
				case 'not_ready':
					if (queued.type === 'transfer_complete' && this.currentCompletion(queued)) {
						return done({ status: 'refused', refusal });
					}
					break;
				case 'no_session':
					// A sender's session begins when it connects, which may still be happening.
					if (this.options.role === 'sender' && this.started) return { kind: 'wait', ms: TIMES.send_retry_first_ms };
			}
		}
		if (refusal.category === 'limit_exceeded' && refusal.limit === 'candidates') {
			return done({ status: 'refused', refusal });
		}
		if (refusal.retryable && !(refusal.category === 'limit_exceeded' && refusal.limit === 'join_attempts')) {
			return { kind: 'wait', ms: refusal.retry_after_ms };
		}
		if (this.isOptional(queued)) return done({ status: 'dropped' });
		// The user can correct a refused join, so it does not stop the client.
		if (queued.type !== 'share_join') this.fail({ kind: 'refused', refusal });
		return done({ status: 'refused', refusal });
	}

	/** Only a bilaterally confirmed direct attempt may retry its completion report. */
	private currentCompletion(queued: Queued): boolean {
		return this.options.role === 'receiver' && queued.attempt === this.attempt &&
			this.directFor === this.attempt && this.confirmed.own === this.attempt && this.confirmed.peer === this.attempt;
	}

	/** Spaces messages so that the service's limit is rarely reached. */
	private async paceMessages(): Promise<void> {
		while (true) {
			const cutoff = this.clock.now() - TIMES.rate_window_ms;
			while (this.sentAt.length > 0 && this.sentAt[0] <= cutoff) this.sentAt.shift();
			if (this.sentAt.length < LIMITS.messages_per_minute) return;
			await this.clock.sleep(this.sentAt[0] - cutoff, this.stopping.signal);
		}
	}

	private setStatus(status: Status): void {
		if (this.status === status) return;
		this.status = status;
		this.options.onStatus?.(status);
	}
}
