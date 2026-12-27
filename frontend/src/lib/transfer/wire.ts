/** PRD Appendix B logical frames. All transport messages are binary. */
export const FrameType = {
	chunk: 1, ack: 2, ping: 3, pong: 4, manifest: 5, manifestAck: 6,
	done: 7, verified: 8, resumeOffer: 9, resumeAccept: 10, manifestReject: 11, mismatch: 12
} as const;

export const MAX_CHUNK = 4 * 1024 * 1024;
export const MIN_CHUNK = 64 * 1024;
export const DEFAULT_CHUNK = 1024 * 1024;
export const MAX_FILE = 2 ** 40;
export const MAX_FILES = 1000;
export const MAX_CONTROL = 256 * 1024;
export const MAX_ACK = 4096;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export interface Frame {
	type: number;
	seq: number;
	fileId: bigint;
	index: number;
	offset: number;
	payload: Uint8Array<ArrayBuffer>;
}

function integer(value: number, max: number): boolean {
	return Number.isSafeInteger(value) && value >= 0 && value <= max;
}

function payloadLimit(type: number): number {
	if (type === FrameType.chunk) return MAX_CHUNK;
	if (type === FrameType.ack) return MAX_ACK;
	if (type === FrameType.manifest || type === FrameType.resumeOffer || type === FrameType.resumeAccept) return MAX_CONTROL;
	return MAX_ACK;
}

function checkType(type: number): void {
	if (!integer(type, 12) || type < 1) throw new Error('The peer sent an unknown transfer frame.');
}

export function jsonBytes(value: object): Uint8Array<ArrayBuffer> {
	return textEncoder.encode(JSON.stringify(value));
}

export function parseJson(payload: Uint8Array<ArrayBuffer>): Record<string, unknown> {
	try {
		const value: unknown = JSON.parse(textDecoder.decode(payload));
		if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
		return value as Record<string, unknown>;
	} catch {
		throw new Error('The peer sent an invalid transfer message.');
	}
}

export function encodeFrame(frame: Frame): Uint8Array<ArrayBuffer> {
	const { type, seq, fileId, index, offset, payload } = frame;
	checkType(type);
	if (!integer(seq, 0xffff_ffff) || seq === 0 || fileId < 0n || fileId > 0xffff_ffff_ffff_ffffn ||
		!integer(index, Number.MAX_SAFE_INTEGER) || !integer(offset, Number.MAX_SAFE_INTEGER) ||
		payload.length > payloadLimit(type)) throw new Error('Invalid transfer frame.');
	const header = type === FrameType.chunk ? 68 : 36;
	const bytes = new Uint8Array(header + payload.length);
	const view = new DataView(bytes.buffer);
	view.setUint8(0, type);
	view.setUint8(1, 1);
	view.setUint32(4, seq);
	view.setBigUint64(8, fileId);
	view.setBigUint64(16, BigInt(index));
	view.setBigUint64(24, BigInt(offset));
	view.setUint32(32, payload.length);
	// Flags, CRC, nonce and tag are zero in v1.
	bytes.set(payload, header);
	return bytes;
}

/** Ordered SCTP messages may split a logical frame at any byte boundary. */
export class FrameReader {
	private prefix = new Uint8Array(36);
	private prefixLength = 0;
	private frame: Uint8Array<ArrayBuffer> | null = null;
	private frameLength = 0;
	private nextSeq = 1;

	reset(): void {
		this.prefixLength = this.frameLength = 0;
		this.frame = null;
		this.nextSeq = 1;
	}

	/** At most one completed frame per call when the caller bounds SCTP pieces. */
	push(bytes: Uint8Array<ArrayBuffer>): Frame[] {
		const frames: Frame[] = [];
		let at = 0;
		while (at < bytes.length) {
			if (!this.frame) {
				const count = Math.min(36 - this.prefixLength, bytes.length - at);
				this.prefix.set(bytes.subarray(at, at + count), this.prefixLength);
				at += count;
				this.prefixLength += count;
				if (this.prefixLength !== 36) continue;
				const v = new DataView(this.prefix.buffer);
				const type = v.getUint8(0);
				checkType(type);
				if (v.getUint8(1) !== 1 || v.getUint16(2) !== 0 || v.getUint32(4) !== this.nextSeq)
					throw new Error('The peer sent an invalid transfer header.');
				const length = v.getUint32(32);
				if (length > payloadLimit(type)) throw new Error('The peer sent an oversized transfer frame.');
				this.frame = new Uint8Array((type === FrameType.chunk ? 68 : 36) + length);
				this.frame.set(this.prefix);
				this.frameLength = 36;
				this.prefixLength = 0;
			}
			const count = Math.min(this.frame.length - this.frameLength, bytes.length - at);
			this.frame.set(bytes.subarray(at, at + count), this.frameLength);
			this.frameLength += count;
			at += count;
			if (this.frameLength === this.frame.length) {
				const raw = this.frame;
				const v = new DataView(raw.buffer);
				const type = v.getUint8(0);
				const index = v.getBigUint64(16);
				const offset = v.getBigUint64(24);
				if (index > BigInt(Number.MAX_SAFE_INTEGER) || offset > BigInt(Number.MAX_SAFE_INTEGER))
					throw new Error('The peer sent an unsafe file position.');
				if (type === FrameType.chunk && raw.subarray(36, 68).some((b) => b !== 0))
					throw new Error('The peer sent unsupported chunk options.');
				frames.push({ type, seq: this.nextSeq++, fileId: v.getBigUint64(8), index: Number(index),
					offset: Number(offset), payload: raw.subarray(type === FrameType.chunk ? 68 : 36) });
				this.frame = null;
				this.frameLength = 0;
			}
		}
		return frames;
	}
}
