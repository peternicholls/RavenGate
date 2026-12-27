import type { VerifiedConnection } from '../connect/controller';
import { hashBlob } from './hash';
import { TransferLog, type LogEvent } from './log';
import { TransferRate } from './rate';
import { chunkLength, makeManifest, preflightFiles, validateManifest } from './manifest';
import { MEMORY_LIMIT, MemoryOutput } from './output';
import { parseAck, RangeSet, type Range } from './ranges';
import { manifestIdentity, ResumeAssembler, resumeParts, type FileRanges } from './resume';
import { DurableOutput, requestRecoveryPermission } from './storage';
import { clearTransferManifest, loadTransferManifest, saveTransferManifest } from './checkpoint';
import { TransferTransport } from './transport';
import type { CheckProgress, CheckStage, Manifest, ManifestFile, RateLimit, RecoveryBinding, TransferOptions, TransferOutput, TransferPhase, TransferSnapshot } from './types';
import { FrameType as T, jsonBytes, parseJson, type Frame } from './wire';
import { TransferWindow } from './window';

const ACK_TIMEOUT = 30_000;
const MAX_ATTEMPTS = 3;
const empty = (): TransferSnapshot => ({
	phase: 'ready', files: [], error: null, warning: null, rateMbps: null, etaSeconds: null, manifest: null, outputFolder: null, persistent: null
});
interface Pending { index: number; length: number; sent: number; attempts: number }

/**
 * Owns the transfer protocol for one verified connection. The caller owns
 * authentication and SAS. File data is sent exclusively over the supplied
 * WebRTC data channel.
 */
export class TransferController {
	private value = empty();
	private readonly listeners = new Set<(state: TransferSnapshot) => void>();
	private connection: VerifiedConnection;
	private transport: TransferTransport;
	private output: TransferOutput = new MemoryOutput();
	private readonly abort = new AbortController();
	private sources: File[] = [];
	private manifest: Manifest | null = null;
	private readonly received = new Map<string, RangeSet>();
	private readonly acknowledged = new Map<string, RangeSet>();
	private readonly pending = new Map<number, Pending>();
	private readonly retries = new Set<number>();
	private current = 0;
	private next = 0;
	private sentThrough = 0;
	private doneSent = false;
	private readonly window: TransferWindow;
	private pumping = false;
	private pumpAgain = false;
	private paused = false;
	private accepted = false;
	private rateLimit: RateLimit = null;
	private nextRateAt = 0;
	private lastPing = Date.now();
	private lastPeerPing = 0;
	private readonly rate = new TransferRate();
	private transferred = 0;
	private readonly log = new TransferLog();
	private timer: ReturnType<typeof setInterval> | undefined;
	private disposed = false;
	private epoch = 0;
	private beforeLoss: TransferSnapshot['phase'] = 'ready';
	private checkpointing: Promise<void> = Promise.resolve();
	private resumeReady = false;
	private pendingOffer: FileRanges | null = null;
	private resumeMap: FileRanges | null = null;
	private assembler: ResumeAssembler | null = null;
	private manifestHash: string | null = null;
	private resumeTimer: ReturnType<typeof setTimeout> | undefined;
	private preparing: Promise<boolean> | null = null;
	private completionCheck: Promise<void> | null = null;
	private completionTimer: ReturnType<typeof setTimeout> | undefined;
	private completionAttempts = 0;
	private recoveryStarted: number | null = null;
	private recoveryAttempts = 0;

	constructor(private readonly options: TransferOptions) {
		this.window = new TransferWindow(options.initialWindow, options.chunkSize);
		this.connection = options.connection;
		this.transport = this.attach(options.connection);
		this.timer = setInterval(() => this.tick(), 1000);
		this.record('start');
	}

	private attach(connection: VerifiedConnection): TransferTransport {
		const transport = new TransferTransport(connection.channel, connection.maxMessageSize, {
			frame: (frame) => this.receive(frame),
			lost: () => this.lost(),
			error: (error) => {
				const storage = this.options.role === 'receiver' && this.output.release &&
					['QuotaExceededError', 'NotAllowedError', 'NoModificationAllowedError', 'NotFoundError'].includes(error.name);
				if (storage) {
					const reason = error.name === 'QuotaExceededError'
						? 'The receiving device has run out of storage. Free up space or choose a different drive.'
						: 'The destination folder is no longer writable. Check its permissions or choose a different drive.';
					this.fail(reason, true, true);
				} else this.fail(error.message);
			}
		});
		connection.releaseBufferedMessages?.();
		return transport;
	}

	subscribe(listener: (state: TransferSnapshot) => void): () => void {
		this.listeners.add(listener);
		listener(this.snapshot());
		return () => this.listeners.delete(listener);
	}

	private phase(): TransferPhase { return this.value.phase; }

	private snapshot(): TransferSnapshot {
		return { ...this.value, files: this.value.files.map((f) => ({ ...f })),
			manifest: this.value.manifest ? { ...this.value.manifest, files: this.value.manifest.files.map((f) => ({ ...f })) } : null };
	}

	private update(change: Partial<TransferSnapshot>): void {
		this.value = { ...this.value, ...change };
		for (const listener of this.listeners) listener(this.snapshot());
	}

	private fileStatus(id: string, change: Partial<TransferSnapshot['files'][number]>): void {
		this.update({ files: this.value.files.map((f) => f.id === id ? { ...f, ...change } : f) });
	}

	private record(event: LogEvent, bytes?: number, count?: number, durationMs?: number): void {
		const fileNumber = ['ack', 'file_verified', 'retransmit', 'duplicate'].includes(event) ? this.current + 1 : undefined;
		this.log.record(event, bytes, count, durationMs, fileNumber);
	}

	private progress(bytes: number): void {
		this.transferred += bytes;
		this.rate.mark(this.transferred);
		this.updateRate();
	}

	private updateRate(): void {
		const total = this.manifest?.files.reduce((n, f) => n + f.size, 0) ?? 0;
		this.update(this.rate.estimate(total));
	}

	async send(files: File[]): Promise<void> {
		if (this.options.role !== 'sender' || this.value.phase !== 'ready') throw new Error('The sender is not ready.');
		try {
			preflightFiles(files, this.window.chunkSize);
			this.sources = [...files];
			this.update({ phase: 'hashing', files: files.map((f, i) => ({
				id: String(i + 1), name: f.webkitRelativePath || f.name, size: f.size, bytes: 0, status: 'pending', available: false
			})) });
			const hashes: string[] = [];
			for (let i = 0; i < files.length; i++) {
				const id = String(i + 1);
				hashes.push(await hashBlob(files[i], this.abort.signal, (bytes) => this.fileStatus(id, { bytes })));
			}
			this.manifest = makeManifest(files, hashes, this.window.chunkSize);
			this.update({ manifest: this.manifest, files: this.value.files.map((f) => ({ ...f, bytes: 0 })) });
			if (this.phase() === 'reconnecting') return;
			this.update({ phase: 'awaiting_acceptance' });
			await this.control(T.manifest, 0n, this.manifest);
			this.record('manifest_sent', undefined, files.length);
		} catch (e) {
			if (this.phase() === 'reconnecting') return;
			this.fail(this.message(e));
			throw e;
		}
	}

	/** Called from an explicit user gesture. A durable adapter can be supplied. */
	async accept(output?: TransferOutput): Promise<void> {
		if (this.options.role !== 'receiver' || this.value.phase !== 'awaiting_acceptance' || !this.manifest)
			throw new Error('There is no manifest to accept.');
		try {
			const total = this.manifest.files.reduce((n, f) => n + f.size, 0);
			if (!output && total > MEMORY_LIMIT) {
				await this.control(T.manifestReject, 0n, { reason: 'insufficient_storage' });
				throw new Error('This transfer needs a writable local destination.');
			}
			if (output) this.output = output;
			this.outputState();
			const epoch = this.epoch;
			await this.options.onManifestAccepted();
			if (this.disposed) throw new Error('The transfer has ended.');
			this.accepted = true;
			await this.saveManifest();
			if (epoch !== this.epoch) return;
			this.rate.reset(this.transferred);
			this.update({ phase: 'transferring' });
			await this.control(T.manifestAck, 0n, {});
			this.record('manifest_accepted', undefined, this.manifest.files.length);
		} catch (e) {
			if (this.phase() === 'reconnecting') return;
			this.fail(this.message(e)); throw e;
		}
	}

	async reject(): Promise<void> {
		if (this.options.role !== 'receiver' || this.value.phase !== 'awaiting_acceptance') return;
		await this.control(T.manifestReject, 0n, { reason: 'invalid_manifest' }).catch(() => {});
		this.cancel();
	}

	pause(): void {
		if (this.options.role !== 'sender' || this.value.phase !== 'transferring') return;
		this.paused = true;
		this.update({ phase: 'paused' });
		this.record('pause');
	}

	resume(): void {
		if (!this.paused || this.value.phase !== 'paused') return;
		this.paused = false;
		this.rate.reset(this.transferred);
		this.update({ phase: 'transferring', rateMbps: null, etaSeconds: null });
		this.record('resume');
		this.requestPump();
	}

	setRateLimit(rate: RateLimit): void {
		if (rate !== null && ![10, 25, 50, 100].includes(rate)) throw new Error('Invalid rate limit.');
		this.rateLimit = rate;
		this.nextRateAt = 0;
	}

	downloadFile(id: string): void {
		const file = this.manifest?.files.find((f) => f.file_id === id);
		if (!file || !this.value.files.find((f) => f.id === id)?.available || !(this.output instanceof MemoryOutput))
			throw new Error('This file is not available to download.');
		this.output.download(file);
	}

	async downloadBatch(): Promise<void> {
		if (this.disposed || !this.manifest || !(this.output instanceof MemoryOutput) ||
			!['complete', 'awaiting_completion'].includes(this.value.phase) ||
			!this.value.files.every((file) => file.status === 'verified' && file.available)) {
			throw new Error('The complete set of files is not ready to download.');
		}
		await this.output.downloadBatch(this.manifest.files);
	}

	downloadLog(): void {
		const url = URL.createObjectURL(new Blob([this.log.json()], { type: 'application/json' }));
		const a = document.createElement('a'); a.href = url; a.download = 'ravengate-transfer-log.json'; a.click();
		setTimeout(() => URL.revokeObjectURL(url), 30_000);
	}

	/** Bound to the approved request, so replacement peers cannot recover this transfer. */
	get recoveryBinding(): RecoveryBinding | undefined {
		const owner = this.options.recovery, peerBinding = this.connection.peerBinding;
		return owner && peerBinding ? { ...owner, peerBinding } : undefined;
	}

	private outputState(): void {
		if (this.options.role !== 'receiver') return;
		const output = this.output;
		if (typeof output.persistent === 'boolean') {
			const warning = output.warnings?.at(-1);
			this.update({ outputFolder: output.folderName ?? null, persistent: output.persistent,
				...(warning ? { warning } : {}) });
		} else this.update({ persistent: false, outputFolder: null });
	}

	/** Load a local checkpoint only after the live share and SAS have been verified. */
	async prepareRecovery(): Promise<boolean> {
		if (!this.preparing) this.preparing = this.prepareRecoveryOnce().finally(() => { this.preparing = null; });
		return this.preparing;
	}

	private async prepareRecoveryOnce(): Promise<boolean> {
		const binding = this.recoveryBinding;
		if (!binding || this.value.phase !== 'ready') return false;
		let manifest: Manifest | null = null;
		try { manifest = await loadTransferManifest(binding, this.options.role); }
		catch { return false; }
		if (!manifest || this.disposed || this.value.phase !== 'ready') return false;
		this.manifest = validateManifest(manifest);
		this.update({ phase: 'recovery_ready', manifest: this.manifest,
			warning: 'A previous transfer was found on this device. Verify the destination or reselect the original source files.',
			files: this.manifest.files.map((f) => ({ id: f.file_id, name: f.name, size: f.size, bytes: 0, status: 'pending', available: false })) });
		return true;
	}

	/** Resume from a saved checkpoint. Receiver permission must be requested by a user gesture. */
	async recover(files?: File[], output?: TransferOutput): Promise<void> {
		const binding = this.recoveryBinding;
		if (this.value.phase !== 'recovery_ready' || !this.manifest || !binding)
			throw new Error('There is no saved transfer to recover.');
		const manifest = this.manifest;
		this.recoveryStarted = Date.now();
		this.recoveryAttempts++;
		this.record('recovery_attempt', undefined, this.recoveryAttempts);
		try {
			if (this.options.role === 'sender') {
				if (!files || files.length !== manifest.files.length) throw new Error('Reselect all of the original source files.');
				preflightFiles(files);
				const byName = new Map(files.map((f) => [f.webkitRelativePath || f.name, f]));
				const ordered: File[] = [];
				for (const expected of manifest.files) {
					const f = byName.get(expected.name);
					if (!f || f.size !== expected.size || await hashBlob(f, this.abort.signal) !== expected.sha256)
						throw new Error('A reselected source file does not match the original transfer.');
					ordered.push(f);
				}
				this.sources = ordered;
				this.accepted = true;
				this.update({ phase: 'reconnecting', error: null, warning: null });
				await this.sendResumeOffer();
			} else {
				if (!output) {
					if (!await requestRecoveryPermission(binding))
						throw new Error('Permission was denied. Choose a new destination to restart the files.');
					output = await DurableOutput.restore(manifest, binding) ?? undefined;
				}
				if (!output) throw new Error('The previous output could not be validated. Choose a new destination to restart.');
				this.output = output;
				this.outputState();
				await this.loadOutputRanges();
				this.accepted = this.resumeReady = true;
				this.update({ phase: 'reconnecting', error: null });
				if (this.pendingOffer) {
					const offer = this.pendingOffer; this.pendingOffer = null;
					await this.acceptResumeOffer(offer);
				}
			}
		} catch (e) {
			if (this.recoveryStarted !== null) {
				this.record('recovery_failed', undefined, this.recoveryAttempts, Date.now() - this.recoveryStarted);
				this.recoveryStarted = null;
			}
			if (!this.disposed && this.phase() !== 'failed') this.update({ phase: 'recovery_ready', error: this.message(e) });
			throw e;
		}
	}

	/** Only a newly verified channel can resume an interrupted live transfer. */
	async replaceConnection(connection: VerifiedConnection): Promise<void> {
		if (this.value.phase !== 'reconnecting' || connection.negotiation <= this.connection.negotiation)
			throw new Error('The transfer is not awaiting a fresh verified connection.');
		if (connection.peerBinding !== this.connection.peerBinding) {
			this.fail('The approved recipient changed. Start a new transfer.');
			throw new Error('The approved recipient changed. Start a new transfer.');
		}
		await this.checkpointing;
		if (this.disposed || this.value.phase !== 'reconnecting') throw new Error('The transfer has ended.');
		this.transport.dispose();
		this.connection = connection;
		this.epoch++;
		this.recoveryAttempts++;
		this.record('recovery_attempt', undefined, this.recoveryAttempts);
		this.transport = this.attach(connection);
		if (!this.accepted) {
			if (this.beforeLoss === 'recovery_ready') {
				this.update({ phase: 'recovery_ready', error: null });
				return;
			}
			if (this.options.role === 'sender') {
				if (this.manifest) {
					this.update({ phase: 'awaiting_acceptance', error: null });
					await this.control(T.manifest, 0n, this.manifest);
				} else this.update({ phase: this.beforeLoss === 'hashing' ? 'hashing' : 'ready', error: null });
			} else this.update({ phase: this.manifest ? 'awaiting_acceptance' : 'ready', error: null });
			this.stopResumeDeadline();
			this.recovered();
			return;
		}
		this.update({ phase: 'reconnecting', error: null });
		if (this.options.role === 'sender') await this.sendResumeOffer();
		else {
			await this.loadOutputRanges(); this.resumeReady = true;
			if (this.pendingOffer) {
				const offer = this.pendingOffer; this.pendingOffer = null;
				await this.acceptResumeOffer(offer);
			}
		}
	}

	private async saveManifest(): Promise<void> {
		const binding = this.recoveryBinding;
		if (!binding || !this.manifest) return;
		try {
			if (!await saveTransferManifest(this.manifest, binding, this.options.role))
				this.update({ warning: 'Local recovery storage is unavailable. Keep this tab open.' });
		} catch { this.update({ warning: 'Local recovery storage is unavailable. Keep this tab open.' }); }
	}

	private async clearManifest(): Promise<void> {
		const binding = this.recoveryBinding;
		if (binding) await clearTransferManifest(binding, this.options.role).catch(() => {});
	}

	private async loadOutputRanges(): Promise<void> {
		if (!this.manifest) throw new Error('The transfer manifest is unavailable.');
		await this.output.checkpoint?.();
		this.outputState();
		if (!this.output.ranges) return; // The live memory output retains its accepted ranges.
		this.received.clear();
		for (const file of this.manifest.files) {
			const set = new RangeSet();
			for (const [a, b] of this.output.ranges(file.file_id)) {
				if (a < 0 || b < a || b >= file.chunk_count) throw new Error('The saved recovery map is invalid.');
				set.addRange(a, b);
			}
			this.received.set(file.file_id, set);
		}
	}

	private async getManifestHash(): Promise<string> {
		if (!this.manifest) throw new Error('The transfer manifest is unavailable.');
		return this.manifestHash ??= await manifestIdentity(this.manifest);
	}

	private maps(source: Map<string, RangeSet>): FileRanges {
		const result: FileRanges = new Map();
		for (const file of this.manifest?.files ?? []) result.set(file.file_id, source.get(file.file_id)?.list() ?? []);
		return result;
	}

	private async sendResumeOffer(): Promise<void> {
		if (!this.manifest) throw new Error('The transfer manifest is unavailable.');
		const parts = resumeParts(this.manifest, await this.getManifestHash(), this.maps(this.acknowledged), 'acknowledged');
		for (const part of parts) await this.control(T.resumeOffer, 0n, part);
	}

	private bytesIn(file: ManifestFile, ranges: Range[]): number {
		return ranges.reduce((n, [a, b]) => n + Math.min(file.size, (b + 1) * file.chunk_size) - a * file.chunk_size, 0);
	}

	private async acceptResumeOffer(_offer: FileRanges): Promise<void> {
		if (!this.manifest || !this.resumeReady) throw new Error('The recovery destination is not ready.');
		await this.options.onManifestAccepted(); // Opens the gate for the new SAS negotiation.
		await this.loadOutputRanges();
		this.current = 0;
		this.accepted = true;
		this.transferred = 0;
		this.update({ phase: 'transferring', error: null, rateMbps: null, etaSeconds: null,
			files: this.value.files.map((f) => {
				const file = this.manifest!.files.find((m) => m.file_id === f.id)!;
				const bytes = this.bytesIn(file, this.received.get(f.id)?.list() ?? []);
				this.transferred += bytes;
				return { ...f, bytes, status: 'pending', available: false };
			}) });
		this.rate.reset(this.transferred);
		const parts = resumeParts(this.manifest, await this.getManifestHash(), this.maps(this.received), 'committed');
		for (const part of parts) await this.control(T.resumeAccept, 0n, part);
		this.stopResumeDeadline();
		this.record('resync_accepted');
		this.recovered();
	}

	private recovered(): void {
		if (this.recoveryStarted === null) return;
		this.record('recovery_succeeded', undefined, this.recoveryAttempts, Date.now() - this.recoveryStarted);
		this.recoveryStarted = null;
		this.recoveryAttempts = 0;
	}

	private startResumeDeadline(): void {
		if (this.resumeTimer !== undefined) return;
		this.resumeTimer = setTimeout(() => this.fail('Recovery did not finish within 30 seconds.', true), 30_000);
	}
	private stopResumeDeadline(): void { clearTimeout(this.resumeTimer); this.resumeTimer = undefined; }

	cancel(): void {
		if (['complete', 'cancelled', 'failed'].includes(this.value.phase)) return;
		this.record('cancel');
		if (this.recoveryStarted !== null) {
			this.record('recovery_cancelled', undefined, this.recoveryAttempts, Date.now() - this.recoveryStarted);
			this.recoveryStarted = null;
		}
		this.stop(true);
		void this.clearManifest();
		void this.output.discard();
		this.update({ phase: 'cancelled', error: 'Transfer cancelled.' });
	}

	dispose(): void {
		this.disposed = true;
		this.stop(false);
		if (!['complete', 'cancelled', 'failed'].includes(this.value.phase)) {
			if (this.output.release) void this.output.release().catch(() => {});
			else void this.output.discard();
		}
		this.listeners.clear();
	}

	private stop(close: boolean): void {
		this.abort.abort();
		clearInterval(this.timer);
		this.stopResumeDeadline();
		clearTimeout(this.completionTimer);
		this.transport.dispose();
		if (close && this.connection.channel.readyState === 'open') this.connection.channel.close();
	}

	private message(error: unknown): string {
		return error instanceof Error ? error.message : 'The transfer could not continue.';
	}

	private fail(error: string, preserve = false, storageBlocked = false): void {
		if (this.disposed || ['failed', 'cancelled', 'complete'].includes(this.value.phase)) return;
		this.record('failure');
		if (this.recoveryStarted !== null) {
			this.record('recovery_failed', undefined, this.recoveryAttempts, Date.now() - this.recoveryStarted);
			this.recoveryStarted = null;
		}
		this.stop(true);
		if (preserve && this.output.release) void this.output.release().catch(() => {});
		else { void this.clearManifest(); void this.output.discard(); }
		this.update({ phase: 'failed', error, storageBlocked, files: this.value.files.map((f) => ({ ...f, available: false })) });
	}

	private lost(): void {
		if (this.disposed || ['complete', 'failed', 'cancelled'].includes(this.value.phase) ||
			(this.options.role === 'sender' && this.value.phase === 'awaiting_completion')) return;
		this.record('connection_lost');
		this.recoveryStarted = Date.now();
		this.epoch++;
		this.beforeLoss = this.value.phase;
		this.stopResumeDeadline();
		this.assembler = null;
		this.resumeReady = false;
		this.pendingOffer = null;
		this.checkpointing = (this.output.checkpoint?.() ?? Promise.resolve()).then(() => {
			this.outputState();
		}).catch(() => {
			this.fail('The partial output could not be saved safely.', true);
		});
		this.update({ phase: 'reconnecting', error: 'The direct connection was interrupted. Confirm the new code to recover.' });
	}

	private control(type: number, fileId: bigint, payload: object): Promise<void> {
		return this.transport.send({ type, fileId, index: 0, offset: 0, payload: jsonBytes(payload) });
	}

	private tick(): void {
		if (['complete', 'failed', 'cancelled', 'reconnecting', 'recovery_ready', 'awaiting_completion', 'ready', 'hashing', 'awaiting_acceptance'].includes(this.value.phase)) return;
		if (this.value.phase === 'transferring' && this.value.rateMbps !== null) this.updateRate();
		const now = Date.now();
		if (now - this.lastPing >= 15_000) {
			this.lastPing = now;
			void this.control(T.ping, 0n, {}).catch((e) => this.fail(this.message(e)));
		}
		if (this.options.role === 'sender' && !this.paused) {
			for (const item of this.pending.values()) {
				// Allow a slow direct path to deliver a whole logical chunk.
				const timeout = Math.max(ACK_TIMEOUT, item.length * 8 * 1000 / 128_000);
				if (now - item.sent >= timeout) {
					if (item.attempts >= MAX_ATTEMPTS) { this.fail('The receiver stopped acknowledging chunks.'); return; }
					this.retries.add(item.index);
				}
			}
			if (this.retries.size) { this.window.backoff(); this.requestPump(); }
		}
	}

	private requestPump(): void {
		if (this.disposed) return;
		if (this.pumping) { this.pumpAgain = true; return; }
		this.pumping = true;
		const epoch = this.epoch;
		void this.pump(epoch).catch((e) => {
			if (epoch === this.epoch && this.phase() !== 'reconnecting') this.fail(this.message(e));
		}).finally(() => {
			this.pumping = false;
			if (this.pumpAgain) { this.pumpAgain = false; this.requestPump(); }
		});
	}

	private async pump(epoch: number): Promise<void> {
		if (!this.manifest || !this.accepted) return;
		const file = this.manifest.files[this.current];
		if (!file) return;
		while (this.value.phase === 'transferring' && !this.paused && !this.disposed && epoch === this.epoch) {
			const retry = this.retries.values().next();
			let index: number;
			if (!retry.done) {
				index = retry.value;
				if (!this.pending.has(index)) { this.retries.delete(index); continue; }
			} else {
				const acknowledged = this.acknowledged.get(file.file_id)!;
				this.next = acknowledged.nextMissing(this.next);
				const inFlight = [...this.pending.values()].reduce((n, p) => n + p.length, 0);
				if (this.next >= file.chunk_count || !this.window.available(
					this.pending.size, inFlight, chunkLength(file, this.next), file.chunk_size, this.rateLimit
				)) return;
				index = this.next;
			}
			const length = chunkLength(file, index), offset = index * file.chunk_size;
			const existing = this.pending.get(index);
			const attempts = (existing?.attempts ?? 0) + 1;
			if (attempts > MAX_ATTEMPTS) throw new Error('A chunk could not be delivered after repeated attempts.');
			if (this.rateLimit) {
				const now = Date.now();
				const wait = Math.max(0, this.nextRateAt - now);
				this.nextRateAt = Math.max(now, this.nextRateAt) + length * 8 / (this.rateLimit * 1000);
				if (wait) await this.delay(wait);
			}
			if (this.value.phase !== 'transferring' || this.disposed || epoch !== this.epoch) return;
			const data = new Uint8Array(await this.sources[this.current].slice(offset, offset + length).arrayBuffer());
			if (data.length !== length) throw new Error('The source file changed while sending.');
			// A pause may have occurred while reading or pacing this chunk.
			if (this.value.phase !== 'transferring' || this.disposed || epoch !== this.epoch) return;
			if (existing) this.retries.delete(index);
			else this.next++;
			this.sentThrough = Math.max(this.sentThrough, index + 1);
			this.pending.set(index, { index, length, sent: Number.POSITIVE_INFINITY, attempts });
			await this.transport.send({ type: T.chunk, fileId: BigInt(file.file_id), index, offset, payload: data });
			const pending = this.pending.get(index);
			if (pending) pending.sent = Date.now();
			if (existing) this.record('retransmit', length);
		}
	}

	private delay(ms: number): Promise<void> {
		return new Promise((resolve, reject) => {
			const signal = this.abort.signal;
			const done = () => { signal.removeEventListener('abort', stop); resolve(); };
			const timer = setTimeout(done, ms);
			const stop = () => { clearTimeout(timer); reject(new Error('Transfer cancelled.')); };
			signal.addEventListener('abort', stop, { once: true });
			if (signal.aborted) stop();
		});
	}

	private scoped(frame: Frame, file: boolean): void {
		if (frame.index !== 0 || frame.offset !== 0 || (file ? frame.fileId === 0n : frame.fileId !== 0n))
			throw new Error('The peer sent an invalid frame scope.');
	}

	private getFile(id: bigint): ManifestFile {
		const file = this.manifest?.files.find((f) => f.file_id === String(id));
		if (!file) throw new Error('The peer named an unknown file.');
		return file;
	}

	private async receive(frame: Frame): Promise<void> {
		if (this.disposed || ['failed', 'cancelled'].includes(this.value.phase)) return;
		if (['reconnecting', 'recovery_ready'].includes(this.value.phase) &&
			frame.type !== T.resumeOffer && frame.type !== T.resumeAccept && frame.type !== T.manifest)
			throw new Error('The peer sent data before recovery was confirmed.');
		if (frame.type !== T.chunk) {
			const payload = parseJson(frame.payload);
			switch (frame.type) {
				case T.ping:
					this.scoped(frame, false);
					if (Object.keys(payload).length) throw new Error('The peer sent an invalid keepalive.');
					// Several valid pings can queue behind a large file verification
					// or a suspended tab. Coalesce their replies on the receiving end.
					if (this.lastPeerPing && Date.now() - this.lastPeerPing < 5000) return;
					this.lastPeerPing = Date.now();
					await this.control(T.pong, 0n, {}); return;
				case T.pong:
					this.scoped(frame, false);
					if (Object.keys(payload).length) throw new Error('The peer sent an invalid keepalive.');
					return;
				case T.manifest:
					this.scoped(frame, false); await this.receiveManifest(payload); return;
				case T.manifestAck:
					this.scoped(frame, false); await this.manifestAccepted(); return;
				case T.resumeOffer:
				case T.resumeAccept:
					this.scoped(frame, false); await this.receiveResume(frame.type, payload); return;
				case T.manifestReject:
					this.scoped(frame, false);
					throw new Error(payload.reason === 'insufficient_storage' ? 'The receiver has insufficient storage.' : 'The receiver declined the file list.');
				case T.ack:
					this.scoped(frame, true); await this.acknowledge(this.getFile(frame.fileId), payload); return;
				case T.done:
					this.scoped(frame, true); await this.verifyFile(this.getFile(frame.fileId), payload); return;
				case T.verified:
					this.scoped(frame, true); await this.fileVerified(this.getFile(frame.fileId)); return;
				case T.mismatch:
					this.scoped(frame, true); throw new Error('The receiver reported a file integrity mismatch.');
				default: throw new Error('The peer sent an unexpected transfer message.');
			}
		}
		await this.chunk(frame);
	}

	private async receiveResume(type: number, payload: Record<string, unknown>): Promise<void> {
		if (!this.manifest) await this.prepareRecovery();
		if (!this.manifest || (type === T.resumeOffer && this.options.role !== 'receiver') ||
			(type === T.resumeAccept && this.options.role !== 'sender')) throw new Error('Unexpected recovery message.');
		const kind = type === T.resumeOffer ? 'acknowledged' : 'committed';
		this.assembler ??= new ResumeAssembler(this.manifest, await this.getManifestHash(), kind);
		const map = this.assembler.push(payload);
		if (!map) { this.startResumeDeadline(); return; }
		this.assembler = null;
		if (type === T.resumeOffer) {
			if (!this.resumeReady) { this.pendingOffer = map; return; }
			await this.acceptResumeOffer(map);
		} else {
			if (!this.accepted || this.value.phase !== 'reconnecting') throw new Error('Unexpected recovery acceptance.');
			this.resumeMap = map;
			this.current = 0;
			this.acknowledged.clear(); this.pending.clear(); this.retries.clear();
			this.transferred = this.manifest.files.reduce((n, file) => n + this.bytesIn(file, map.get(file.file_id) ?? []), 0);
			this.rate.reset(this.transferred);
			this.stopResumeDeadline();
			this.recovered();
			this.update({ phase: this.paused ? 'paused' : 'transferring', error: null, rateMbps: null, etaSeconds: null });
			await this.beginFile();
		}
	}

	private async receiveManifest(payload: object): Promise<void> {
		if (this.options.role === 'receiver' && this.manifest && JSON.stringify(validateManifest(payload)) === JSON.stringify(this.manifest)) {
			if (this.value.phase === 'awaiting_acceptance') return;
			if (this.accepted && ['transferring', 'reconnecting'].includes(this.value.phase)) {
				// The original manifest ACK may have been lost with the old channel.
				await this.options.onManifestAccepted();
				this.update({ phase: 'transferring', error: null });
				await this.control(T.manifestAck, 0n, {});
				return;
			}
		}
		if (this.options.role !== 'receiver' || this.value.phase !== 'ready') throw new Error('Unexpected file list.');
		this.manifest = validateManifest(payload);
		this.update({ phase: 'awaiting_acceptance', manifest: this.manifest,
			warning: null,
			files: this.manifest.files.map((f) => ({ id: f.file_id, name: f.name, size: f.size, bytes: 0, status: 'pending', available: false })) });
		this.record('manifest_received', undefined, this.manifest.files.length);
	}

	private async manifestAccepted(): Promise<void> {
		if (this.options.role !== 'sender' || this.value.phase !== 'awaiting_acceptance' || !this.manifest)
			throw new Error('Unexpected manifest acceptance.');
		const epoch = this.epoch;
		this.accepted = true;
		await this.saveManifest();
		if (epoch !== this.epoch || this.disposed) return;
		this.rate.reset(0);
		this.update({ phase: 'transferring' });
		void this.beginFile().catch((e) => this.fail(this.message(e)));
	}

	private async beginFile(): Promise<void> {
		const file = this.manifest?.files[this.current];
		if (!file) return;
		this.next = this.sentThrough = 0;
		this.doneSent = false;
		this.pending.clear(); this.retries.clear();
		const acknowledged = new RangeSet();
		for (const [a, b] of this.resumeMap?.get(file.file_id) ?? []) acknowledged.addRange(a, b);
		this.acknowledged.set(file.file_id, acknowledged);
		const bytes = this.bytesIn(file, acknowledged.list());
		this.fileStatus(file.file_id, { status: 'transferring', bytes });
		if (acknowledged.covers(file.chunk_count)) {
			this.doneSent = true;
			this.fileStatus(file.file_id, { status: 'verifying' });
			await this.control(T.done, BigInt(file.file_id), { sha256: file.sha256 });
		} else this.requestPump();
	}

	private async chunk(frame: Frame): Promise<void> {
		if (this.options.role !== 'receiver' || !this.accepted || !this.manifest || !['transferring', 'verifying'].includes(this.value.phase))
			throw new Error('File bytes arrived before the transfer was accepted.');
		const file = this.getFile(frame.fileId);
		const fileIndex = this.manifest.files.indexOf(file);
		if (fileIndex > this.current || frame.offset !== frame.index * file.chunk_size || frame.payload.length !== chunkLength(file, frame.index))
			throw new Error('The peer sent an invalid chunk position.');
		let ranges = this.received.get(file.file_id);
		if (!ranges) { ranges = new RangeSet(); this.received.set(file.file_id, ranges); }
		if (frame.index > ranges.firstMissing() + 256) throw new Error('The peer sent an excessive chunk gap.');
		const duplicate = ranges.has(frame.index);
		if (duplicate) {
			if (!await this.output.matches(file, frame.index, frame.offset, frame.payload)) throw new Error('A repeated chunk had different contents.');
			this.log.record('duplicate', frame.payload.length, undefined, undefined, fileIndex + 1);
		} else {
			if (fileIndex !== this.current) throw new Error('The peer sent a chunk for a finished file.');
			const epoch = this.epoch;
			await this.output.write(file, frame.index, frame.offset, frame.payload);
			if (epoch !== this.epoch || this.disposed) return;
			this.outputState();
			ranges.add(frame.index);
			if (ranges.list().length > 4096) throw new Error('The peer sent excessively fragmented chunks.');
			const bytes = this.value.files.find((f) => f.id === file.file_id)!.bytes + frame.payload.length;
			this.fileStatus(file.file_id, { status: 'transferring', bytes });
			this.progress(frame.payload.length);
		}
		// The ordered channel normally has no gaps. Request a bounded set if
		// a peer resumes or retransmits out of order.
		const missing: number[] = [];
		for (let i = ranges.firstMissing(), stop = Math.min(frame.index, ranges.firstMissing() + 256); i < stop; i++) {
			if (!ranges.has(i)) missing.push(i);
		}
		await this.control(T.ack, frame.fileId, { received: [[frame.index, frame.index]], missing });
		if (!duplicate) this.record('ack', frame.payload.length);
	}

	private async acknowledge(file: ManifestFile, payload: Record<string, unknown>): Promise<void> {
		if (this.options.role !== 'sender' || !this.accepted || !this.manifest)
			throw new Error('Unexpected chunk acknowledgement.');
		const fileIndex = this.manifest.files.indexOf(file);
		const { received, missing } = parseAck(payload, file.chunk_count);
		const acknowledged = this.acknowledged.get(file.file_id);
		if (!acknowledged) throw new Error('Unexpected chunk acknowledgement.');
		// A delayed duplicate after the file advanced may only repeat known facts.
		if (fileIndex < this.current || (fileIndex === this.current && this.doneSent)) {
			if (missing.length || received.some(([a, b]) => !acknowledged.contains(a, b)))
				throw new Error('The peer changed a completed acknowledgement.');
			return;
		}
		if (fileIndex !== this.current || !['transferring', 'paused'].includes(this.value.phase))
			throw new Error('Unexpected chunk acknowledgement.');
		const sent = new RangeSet();
		for (const [a, b] of acknowledged.list()) sent.addRange(a, b);
		for (const index of this.pending.keys()) sent.add(index);
		for (const [a, b] of received) {
			if (!sent.contains(a, b)) throw new Error('The peer acknowledged an unsent chunk.');
			acknowledged.addRange(a, b);
			if (acknowledged.list().length > 4096) throw new Error('The peer sent excessively fragmented acknowledgements.');
		}
		const now = Date.now();
		let advanced = 0;
		let measuredRtt = 0;
		for (const [index, pending] of this.pending) {
			if (acknowledged.has(index)) {
				this.pending.delete(index); this.retries.delete(index); advanced += pending.length;
				measuredRtt = Math.max(measuredRtt, Number.isFinite(pending.sent) ? now - pending.sent : 1);
			}
		}
		for (const index of missing) {
			if (!this.pending.has(index) || acknowledged.has(index)) throw new Error('The peer requested an invalid chunk.');
			this.retries.add(index);
		}
		if (missing.length) this.window.backoff();
		else if (advanced) this.window.acknowledge(now, measuredRtt);
		if (advanced) {
			const bytes = this.value.files.find((f) => f.id === file.file_id)!.bytes + advanced;
			this.fileStatus(file.file_id, { bytes });
			this.progress(advanced);
			this.record('ack', advanced);
		}
		if (acknowledged.covers(file.chunk_count) && !this.doneSent) {
			this.doneSent = true;
			this.fileStatus(file.file_id, { status: 'verifying' });
			await this.control(T.done, BigInt(file.file_id), { sha256: file.sha256 });
		} else this.requestPump();
	}

	private async verifyFile(file: ManifestFile, payload: Record<string, unknown>): Promise<void> {
		if (this.options.role === 'receiver' && this.manifest && this.manifest.files.indexOf(file) < this.current) {
			if (payload.sha256 !== file.sha256 || this.value.files.find((f) => f.id === file.file_id)?.status !== 'verified')
				throw new Error('The peer repeated an invalid file completion.');
			await this.control(T.verified, BigInt(file.file_id), {});
			return;
		}
		if (this.options.role !== 'receiver' || !this.accepted || !this.manifest || this.manifest.files[this.current] !== file ||
			!['transferring', 'verifying'].includes(this.value.phase) ||
			!(this.received.get(file.file_id) ?? new RangeSet()).covers(file.chunk_count) || payload.sha256 !== file.sha256)
			throw new Error('The peer reported an incomplete or invalid file.');
		this.update({ phase: 'verifying' });
		this.fileStatus(file.file_id, { status: 'verifying', check: undefined });
		const epoch = this.epoch;
		let lastStage: CheckStage | undefined;
		let lastUpdate = 0;
		const report: CheckProgress = (stage, bytes) => {
			if (epoch !== this.epoch || this.disposed || this.phase() !== 'verifying') return;
			const now = performance.now();
			if (stage === lastStage && bytes < file.size && now - lastUpdate < 150) return;
			lastUpdate = now;
			lastStage = stage;
			this.fileStatus(file.file_id, { check: { stage, bytes } });
		};
		const outputFile = await this.output.read(file);
		this.outputState();
		const actual = await hashBlob(outputFile, this.abort.signal, (bytes) => report('received', bytes));
		if (epoch !== this.epoch || this.disposed) return;
		if (actual !== file.sha256) {
			await this.control(T.mismatch, BigInt(file.file_id), {}).catch(() => {});
			throw new Error('The file failed its SHA-256 integrity check. It was not marked complete.');
		}
		await this.output.finish(file, report);
		this.outputState();
		if (epoch !== this.epoch || this.disposed) return;
		this.fileStatus(file.file_id, { status: 'verified', bytes: file.size, available: this.output instanceof MemoryOutput, check: undefined });
		await this.control(T.verified, BigInt(file.file_id), {});
		this.record('file_verified', file.size);
		this.current++;
		if (this.current < this.manifest.files.length) { this.update({ phase: 'transferring' }); return; }
		// All direct verification messages are queued before the server attestation.
		this.update({ phase: 'awaiting_completion', rateMbps: null, etaSeconds: null,
			warning: 'Files are verified locally. Waiting for the service to record completion.' });
		await this.retryCompletion();
	}

	/** Retry service attestation after all files have been directly verified. */
	async retryCompletion(): Promise<void> {
		if (this.phase() !== 'awaiting_completion' || this.disposed) return;
		if (this.completionCheck) return this.completionCheck;
		clearTimeout(this.completionTimer);
		this.update({ confirming: true });
		this.completionCheck = this.checkCompletion().finally(() => {
			this.completionCheck = null;
			if (!this.disposed) this.update({ confirming: false });
		});
		return this.completionCheck;
	}

	private async checkCompletion(): Promise<void> {
		this.completionAttempts++;
		let confirmed = false;
		try {
			if (this.options.role === 'receiver') {
				await this.options.onComplete();
				confirmed = true;
			} else if (this.options.onCompletionStatus) {
				confirmed = await this.options.onCompletionStatus() === true;
			}
		} catch {
			// The report may have succeeded before its response was lost.
			if (this.options.onCompletionStatus) {
				try { confirmed = await this.options.onCompletionStatus() === true; } catch { /* Still unconfirmed. */ }
			}
		}
		if (this.disposed || this.phase() !== 'awaiting_completion') return;
		if (!confirmed) {
			this.record('completion_report_unconfirmed');
			this.update({ warning: 'Files are verified. The service has not confirmed share completion. You can retry.' });
			if (this.options.role === 'sender' && this.options.onCompletionStatus && this.completionAttempts < 10)
				this.completionTimer = setTimeout(() => { void this.retryCompletion(); }, 2000);
			return;
		}
		try { await this.output.release?.(); } catch { this.record('output_release_failed'); }
		this.outputState();
		await this.clearManifest();
		if (this.disposed) return;
		this.update({ phase: 'complete', warning: this.output.warnings?.at(-1) ?? null, error: null, rateMbps: null, etaSeconds: null });
		this.record('complete');
		clearInterval(this.timer);
	}

	private async fileVerified(file: ManifestFile): Promise<void> {
		if (this.options.role === 'sender' && this.manifest && this.manifest.files.indexOf(file) < this.current &&
			this.value.files.find((f) => f.id === file.file_id)?.status === 'verified') return;
		if (this.options.role !== 'sender' || !this.manifest || this.manifest.files[this.current] !== file ||
			this.value.files.find((f) => f.id === file.file_id)?.status !== 'verifying') throw new Error('Unexpected file verification.');
		this.fileStatus(file.file_id, { status: 'verified', bytes: file.size });
		this.record('file_verified', file.size);
		this.current++;
		if (this.current === this.manifest.files.length) {
			this.update({ phase: 'awaiting_completion', rateMbps: null, etaSeconds: null,
				warning: 'All files were verified by the receiver. Waiting for the service to confirm completion.' });
			void this.retryCompletion();
		} else await this.beginFile();
	}
}
