import { encodeFrame, FrameReader, type Frame } from './wire';

export interface TransportEvents {
	frame: (frame: Frame) => Promise<void>;
	lost: () => void;
	error: (error: Error) => void;
}

/** Serialises logical frames over bounded ordered SCTP messages. */
export class TransferTransport {
	private readonly reader = new FrameReader();
	private sendSeq = 1;
	private sendTail: Promise<void> = Promise.resolve();
	private receiveTail: Promise<void> = Promise.resolve();
	private queuedBytes = 0;
	private disposed = false;
	private readonly pieceSize: number;
	private readonly message: (event: MessageEvent) => void;
	private readonly close: () => void;
	private readonly error: () => void;
	private readonly abort = new AbortController();

	constructor(private readonly channel: RTCDataChannel, maxMessageSize: number, private readonly events: TransportEvents) {
		if (channel.readyState !== 'open' || !channel.ordered || channel.maxRetransmits !== null ||
			channel.maxPacketLifeTime !== null || channel.label !== 'transfer' || channel.protocol !== 'p2p-transfer-v1' ||
			!(maxMessageSize === Infinity || (Number.isSafeInteger(maxMessageSize) && maxMessageSize >= 1)))
			throw new Error('The secure transfer channel is not ready.');
		this.pieceSize = Math.min(16 * 1024, maxMessageSize);
		channel.binaryType = 'arraybuffer';
		channel.bufferedAmountLowThreshold = 256 * 1024;
		this.message = ({ data }) => {
			if (this.disposed) return;
			if (!(data instanceof ArrayBuffer) || data.byteLength < 1 || data.byteLength > 16 * 1024) {
				this.fail(new Error('The peer sent an invalid transport message.'));
				return;
			}
			this.queuedBytes += data.byteLength;
			if (this.queuedBytes > 24 * 1024 * 1024) {
				this.fail(new Error('The peer exceeded the transfer buffer limit.'));
				return;
			}
			this.receiveTail = this.receiveTail.then(async () => {
				if (this.disposed) return;
				for (const frame of this.reader.push(new Uint8Array(data))) {
					if (this.disposed) return;
					await this.events.frame(frame);
				}
			}).catch((e: unknown) => this.fail(e instanceof Error ? e : new Error('The transfer could not be read.')))
				.finally(() => { this.queuedBytes -= data.byteLength; });
		};
		this.close = () => { if (!this.disposed) { this.dispose(); this.events.lost(); } };
		this.error = () => this.close();
		channel.addEventListener('message', this.message);
		channel.addEventListener('close', this.close);
		channel.addEventListener('error', this.error);
	}

	private fail(error: Error): void {
		if (this.disposed) return;
		this.dispose();
		this.events.error(error);
	}

	async send(frame: Omit<Frame, 'seq'>): Promise<void> {
		if (this.disposed) throw new Error('The transfer connection has closed.');
		// Capture the encoded frame before yielding so the caller may release its payload.
		const encoded = encodeFrame({ ...frame, seq: this.sendSeq++ });
		const send = this.sendTail.then(async () => {
			for (let at = 0; at < encoded.length; at += this.pieceSize) {
				if (this.disposed || this.channel.readyState !== 'open') throw new Error('The transfer connection has closed.');
				if (this.channel.bufferedAmount > 1024 * 1024) await this.waitForBuffer();
				if (this.disposed || this.channel.readyState !== 'open') throw new Error('The transfer connection has closed.');
				this.channel.send(encoded.subarray(at, Math.min(encoded.length, at + this.pieceSize)));
			}
		});
		this.sendTail = send.catch(() => {});
		return send;
	}

	private waitForBuffer(): Promise<void> {
		return new Promise((resolve, reject) => {
			const signal = this.abort.signal;
			let previous = this.channel.bufferedAmount;
			let lastProgress = Date.now();
			const clean = () => {
				clearInterval(timer);
				this.channel.removeEventListener('bufferedamountlow', low);
				signal.removeEventListener('abort', abort);
			};
			const low = () => { clean(); resolve(); };
			const abort = () => { clean(); reject(new Error('The transfer connection has closed.')); };
			const timer = setInterval(() => {
				const amount = this.channel.bufferedAmount;
				if (amount < previous) { previous = amount; lastProgress = Date.now(); }
				if (amount <= this.channel.bufferedAmountLowThreshold) { low(); return; }
				if (Date.now() - lastProgress >= 15_000) {
					clean(); reject(new Error('The transfer connection stopped responding.'));
				}
			}, 1000);
			this.channel.addEventListener('bufferedamountlow', low, { once: true });
			signal.addEventListener('abort', abort, { once: true });
			if (signal.aborted) abort();
			else if (this.channel.bufferedAmount <= this.channel.bufferedAmountLowThreshold) low();
		});
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.abort.abort();
		this.channel.removeEventListener('message', this.message);
		this.channel.removeEventListener('close', this.close);
		this.channel.removeEventListener('error', this.error);
		this.reader.reset();
	}
}
