import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { VerifiedConnection } from '../../src/lib/connect/controller';
import type { TransferOutput, TransferSnapshot } from '../../src/lib/transfer/types';
import { TransferController } from '../../src/lib/transfer/controller';
import { MemoryOutput } from '../../src/lib/transfer/output';
import { RangeSet, type Range } from '../../src/lib/transfer/ranges';
import type { Manifest, ManifestFile, RecoveryBinding } from '../../src/lib/transfer/types';

const saved = vi.hoisted(() => new Map<string, Manifest>());
vi.mock('../../src/lib/transfer/checkpoint', async (original) => {
	const actual = await original<typeof import('../../src/lib/transfer/checkpoint')>();
	const key = (b: RecoveryBinding, role: string) => JSON.stringify([b.shareId, b.identity, b.peerBinding, role]);
	return { ...actual,
		saveTransferManifest: async (m: Manifest, b: RecoveryBinding, role: string) => { saved.set(key(b, role), structuredClone(m)); return true; },
		loadTransferManifest: async (b: RecoveryBinding, role: string) => saved.get(key(b, role)) ?? null,
		clearTransferManifest: async (b: RecoveryBinding, role: string) => { saved.delete(key(b, role)); }
	};
});

vi.mock('../../src/lib/transfer/hash', () => ({
	hashBlob: async (blob: Blob, signal: AbortSignal, progress?: (bytes: number) => void) => {
		if (signal.aborted) throw new Error('cancelled');
		const bytes = new Uint8Array(await blob.arrayBuffer());
		progress?.(bytes.length);
		return createHash('sha256').update(bytes).digest('hex');
	}
}));

class Channel extends EventTarget {
	readyState: RTCDataChannelState = 'open';
	ordered = true;
	maxRetransmits = null;
	maxPacketLifeTime = null;
	label = 'transfer';
	protocol = 'p2p-transfer-v1';
	binaryType = 'arraybuffer';
	bufferedAmount = 0;
	bufferedAmountLowThreshold = 0;
	peer!: Channel;
	send(data: Uint8Array<ArrayBuffer>) {
		const copy = data.slice().buffer;
		setTimeout(() => {
			if (this.peer.readyState === 'open') this.peer.dispatchEvent(new MessageEvent('message', { data: copy }));
		}, 0);
	}
	close() {
		this.readyState = 'closed';
		this.dispatchEvent(new Event('close'));
	}
}
function pair(negotiation = 1, peerBinding = '12345678-1234-4123-8123-123456789abc'): [VerifiedConnection, VerifiedConnection] {
	const a = new Channel(), b = new Channel();
	a.peer = b; b.peer = a;
	return [a, b].map((channel) => ({ channel: channel as unknown as RTCDataChannel, maxMessageSize: 65536, negotiation, peerBinding })) as [VerifiedConnection, VerifiedConnection];
}
const state = (controller: TransferController): { current: TransferSnapshot; stop: () => void } => {
	const result = { current: null as unknown as TransferSnapshot, stop: () => {} };
	result.stop = controller.subscribe((s) => { result.current = s; });
	return result;
};
function controllers() {
	const [a, b] = pair();
	const accepted = vi.fn(async () => {});
	const complete = vi.fn(async () => {});
	const sender = new TransferController({ role: 'sender', onCompletionStatus: async () => true, connection: a, onManifestAccepted: async () => {}, onComplete: async () => {} });
	const receiver = new TransferController({ role: 'receiver', connection: b, onManifestAccepted: accepted, onComplete: complete });
	return { sender, receiver, s: state(sender), r: state(receiver), accepted, complete };
}
async function until(condition: () => boolean) {
	await vi.waitFor(() => expect(condition()).toBe(true), { timeout: 15_000, interval: 15 });
}

describe('verified-channel transfers', () => {
	it('transfers empty and multi-chunk files only after explicit acceptance and verifies each', async () => {
		const { sender, receiver, s, r, accepted, complete } = controllers();
		const checked: number[] = [];
		receiver.subscribe((snapshot) => {
			for (const file of snapshot.files) {
				if (file.check?.stage === 'received' && file.name === 'rush.mov') checked.push(file.check.bytes);
			}
		});
		try {
			const files = [new File([], 'empty.txt'), new File([new Uint8Array(1024 * 1024 + 97).fill(83)], 'rush.mov')];
			await sender.send(files);
			await until(() => r.current.phase === 'awaiting_acceptance');
			expect(accepted).not.toHaveBeenCalled();
			expect(r.current.files.every((f) => f.bytes === 0)).toBe(true);
			await receiver.accept();
			await until(() => s.current.phase === 'complete' && r.current.phase === 'complete');
			expect(accepted).toHaveBeenCalledOnce(); expect(complete).toHaveBeenCalledOnce();
			expect(r.current.files.map((f) => [f.bytes, f.status, f.available])).toEqual([[0, 'verified', true], [1048673, 'verified', true]]);
			expect(s.current.files.map((f) => f.status)).toEqual(['verified', 'verified']);
			expect(checked).toContain(1_048_673);
			expect(r.current.files.every((file) => file.check === undefined)).toBe(true);
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);

	it('rejects a corrupted local output without reporting completion', async () => {
		const { sender, receiver, s, r, complete } = controllers();
		class Corrupt extends MemoryOutput {
			override async write(...args: Parameters<MemoryOutput['write']>) {
				args[3][0] ^= 255;
				await super.write(...args);
			}
		}
		try {
			await sender.send([new File(['safe bytes'], 'test.txt')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept(new Corrupt() as TransferOutput);
			await until(() => r.current.phase === 'failed');
			expect(r.current.error).toMatch(/SHA-256/);
			expect(complete).not.toHaveBeenCalled();
			expect(r.current.files.every((f) => !f.available)).toBe(true);
			await until(() => s.current.phase === 'failed' || s.current.phase === 'reconnecting');
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);

	it('does not transfer when the receiver declines', async () => {
		const { sender, receiver, s, r, accepted, complete } = controllers();
		try {
			await sender.send([new File(['x'], 'test.txt')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.reject();
			await until(() => s.current.phase === 'failed' || s.current.phase === 'reconnecting');
			expect(accepted).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled();
		} finally { sender.dispose(); receiver.dispose(); }
	});
});

describe('transfer race recovery', () => {
	it('does not skip a chunk when paused during rate pacing', async () => {
		const { sender, receiver, s, r } = controllers();
		try {
			sender.setRateLimit(10);
			await sender.send([new File([new Uint8Array(3 * 1024 * 1024 + 7)], 'paced.bin')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept();
			await until(() => s.current.files[0]?.bytes >= 1024 * 1024);
			sender.pause();
			expect(s.current.phase).toBe('paused');
			await new Promise(resolve => setTimeout(resolve, 1000));
			sender.resume();
			await until(() => s.current.phase === 'complete' && r.current.phase === 'complete');
			expect(r.current.files[0].bytes).toBe(3 * 1024 * 1024 + 7);
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);

	it('accepts repeated completion and acknowledgement for an already verified file', async () => {
		const { sender, receiver, s, r, complete } = controllers();
		try {
			await sender.send([new File(['abc'], 'a.txt'), new File(['def'], 'b.txt')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept();
			await until(() => s.current.phase === 'complete' && r.current.phase === 'complete');
			const senderInternals = sender as unknown as {
				manifest: NonNullable<TransferSnapshot['manifest']>;
				acknowledge: (file: NonNullable<TransferSnapshot['manifest']>['files'][number], payload: object) => Promise<void>;
				fileVerified: (file: NonNullable<TransferSnapshot['manifest']>['files'][number]) => Promise<void>;
			};
			const receiverInternals = receiver as unknown as {
				manifest: NonNullable<TransferSnapshot['manifest']>;
				verifyFile: (file: NonNullable<TransferSnapshot['manifest']>['files'][number], payload: object) => Promise<void>;
			};
			const sent = senderInternals.manifest.files[0], received = receiverInternals.manifest.files[0];
			await senderInternals.acknowledge(sent, { received: [[0, 0]], missing: [] });
			await receiverInternals.verifyFile(received, { sha256: received.sha256 });
			await senderInternals.fileVerified(sent);
			await new Promise(resolve => setTimeout(resolve, 20));
			expect(s.current.phase).toBe('complete');
			expect(r.current.phase).toBe('complete');
			expect(complete).toHaveBeenCalledOnce();
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);
});

describe('live connection recovery', () => {
	it('reconciles accepted ranges after a fresh verified channel, including a completed file', async () => {
		const [oldA, oldB] = pair();
		const accepted = vi.fn(async () => {}), complete = vi.fn(async () => {});
		const sender = new TransferController({ role: 'sender', onCompletionStatus: async () => true, connection: oldA, onManifestAccepted: async () => {}, onComplete: async () => {} });
		const receiver = new TransferController({ role: 'receiver', connection: oldB, onManifestAccepted: accepted, onComplete: complete });
		const s = state(sender), r = state(receiver);
		try {
			sender.setRateLimit(10);
			await sender.send([new File(['first'], 'first.txt'), new File([new Uint8Array(4 * 1024 * 1024 + 7)], 'large.bin')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept();
			await until(() => s.current.files[1]?.bytes >= 1024 * 1024);
			sender.pause();
			oldA.channel.close(); oldB.channel.close();
			expect(s.current.phase).toBe('reconnecting'); expect(r.current.phase).toBe('reconnecting');
			const [newA, newB] = pair(2);
			await Promise.all([sender.replaceConnection(newA), receiver.replaceConnection(newB)]);
			await until(() => s.current.phase === 'paused');
			sender.resume();
			await until(() => s.current.phase === 'complete' && r.current.phase === 'complete');
			expect(r.current.files.map(f => [f.bytes, f.status])).toEqual([[5, 'verified'], [4194311, 'verified']]);
			expect(accepted).toHaveBeenCalledTimes(2); expect(complete).toHaveBeenCalledOnce();
		} finally { sender.dispose(); receiver.dispose(); }
	}, 30_000);

	it('refuses recovery when the approved peer changed', async () => {
		const [oldA] = pair();
		const sender = new TransferController({ role: 'sender', onCompletionStatus: async () => true, connection: oldA, onManifestAccepted: async () => {}, onComplete: async () => {} });
		const s = state(sender);
		try {
			oldA.channel.close();
			const [other] = pair(2, 'abcdef12-1234-4123-8123-123456789abc');
			await expect(sender.replaceConnection(other)).rejects.toThrow(/recipient changed/);
			expect(s.current.phase).toBe('failed');
		} finally { sender.dispose(); }
	});
});

describe('refresh recovery', () => {
	it('requires the same account and approved peer, reselects sources, and resumes only committed ranges', async () => {
		saved.clear();
		const recovery = { shareId: 'aaaaaaaa-1234-4123-8123-123456789abc', identity: 'account' };
		class PersistentMemory extends MemoryOutput {
			private readonly maps = new Map<string, RangeSet>();
			readonly writes: number[] = [];
			override async write(file: ManifestFile, index: number, offset: number, data: Uint8Array<ArrayBuffer>) {
				await super.write(file, index, offset, data);
				const ranges = this.maps.get(file.file_id) ?? new RangeSet();
				ranges.add(index); this.maps.set(file.file_id, ranges); this.writes.push(index);
			}
			ranges(id: string): Range[] { return this.maps.get(id)?.list() ?? []; }
			async checkpoint() {}
			async release() {}
		}
		const output = new PersistentMemory();
		const files = [new File([new Uint8Array(4 * 1024 * 1024 + 11).fill(9)], 'source.bin')];
		const [oldA, oldB] = pair();
		const oldSender = new TransferController({ role: 'sender', onCompletionStatus: async () => true, connection: oldA, recovery, onManifestAccepted: async () => {}, onComplete: async () => {} });
		const oldReceiver = new TransferController({ role: 'receiver', connection: oldB, recovery, onManifestAccepted: async () => {}, onComplete: async () => {} });
		const s = state(oldSender), r = state(oldReceiver);
		let sender: TransferController | undefined, receiver: TransferController | undefined, wrong: TransferController | undefined;
		try {
			oldSender.setRateLimit(10);
			await oldSender.send(files);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await oldReceiver.accept(output);
			await until(() => s.current.files[0]?.bytes >= 1024 * 1024);
			oldA.channel.close(); oldB.channel.close();
			oldSender.dispose(); oldReceiver.dispose();
			const [newA, newB] = pair(2);
			sender = new TransferController({ role: 'sender', onCompletionStatus: async () => true, connection: newA, recovery, onManifestAccepted: async () => {}, onComplete: async () => {} });
			receiver = new TransferController({ role: 'receiver', connection: newB, recovery, onManifestAccepted: async () => {}, onComplete: async () => {} });
			const ns = state(sender), nr = state(receiver);
			expect(await sender.prepareRecovery()).toBe(true); expect(await receiver.prepareRecovery()).toBe(true);
			const [other] = pair(2, 'bbbbbbbb-1234-4123-8123-123456789abc');
			wrong = new TransferController({ role: 'receiver', connection: other, recovery, onManifestAccepted: async () => {}, onComplete: async () => {} });
			expect(await wrong.prepareRecovery()).toBe(false);
			await expect(sender.recover([new File(['wrong'], 'source.bin')])).rejects.toThrow(/does not match/);
			expect(ns.current.phase).toBe('recovery_ready');
			await sender.recover(files); // Receiver may still be choosing its destination.
			await new Promise(resolve => setTimeout(resolve, 50));
			expect(nr.current.phase).toBe('recovery_ready');
			await receiver.recover(undefined, output);
			await until(() => ns.current.phase === 'complete' && nr.current.phase === 'complete');
			expect(output.writes.filter(i => i === 0)).toHaveLength(1);
			expect(nr.current.files[0].bytes).toBe(4194315);
			expect(saved.size).toBe(0);
		} finally { oldSender.dispose(); oldReceiver.dispose(); sender?.dispose(); receiver?.dispose(); wrong?.dispose(); }
	}, 30_000);
});

describe('late output persistence failure', () => {
	it('keeps the storage warning visible after final read and clears the recovery record', async () => {
		saved.clear();
		const recovery = { shareId: 'aaaaaaaa-1234-4123-8123-123456789abc', identity: 'account' };
		const [a, b] = pair();
		const sender = new TransferController({ role: 'sender', onCompletionStatus: async () => true, connection: a, recovery, onManifestAccepted: async () => {}, onComplete: async () => {} });
		const receiver = new TransferController({ role: 'receiver', connection: b, recovery, onManifestAccepted: async () => {}, onComplete: async () => {} });
		class LateFailure extends MemoryOutput {
			persistent = true;
			folderName = 'RavenGate-test';
			warnings: string[] = [];
			async read(file: ManifestFile): Promise<Blob> {
				this.persistent = false;
				this.warnings.push('Recovery storage is unavailable. Keep this page open.');
				return super.read(file);
			}
			async release() {}
		}
		const s = state(sender), r = state(receiver);
		try {
			await sender.send([new File(['bytes'], 'test.bin')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept(new LateFailure());
			await until(() => s.current.phase === 'complete' && r.current.phase === 'complete');
			expect(r.current.persistent).toBe(false);
			expect(r.current.outputFolder).toBe('RavenGate-test');
			expect(r.current.warning).toMatch(/Recovery storage is unavailable/);
			expect(saved.size).toBe(0);
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);
});

describe('authoritative completion', () => {
	it('keeps verified files and recovery state until the service confirms, then retries', async () => {
		saved.clear();
		const recovery = { shareId: 'aaaaaaaa-1234-4123-8123-123456789abc', identity: 'account' };
		const [a, b] = pair();
		let reported = false;
		const sender = new TransferController({ role: 'sender', connection: a, recovery,
			onManifestAccepted: async () => {}, onComplete: async () => {}, onCompletionStatus: async () => reported });
		const receiver = new TransferController({ role: 'receiver', connection: b, recovery,
			onManifestAccepted: async () => {}, onComplete: async () => {
				if (!reported) throw new Error('service unavailable');
			} });
		const s = state(sender), r = state(receiver);
		try {
			await sender.send([new File(['abc'], 'test.txt')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept();
			await until(() => s.current.phase === 'awaiting_completion' && r.current.phase === 'awaiting_completion');
			expect(r.current.files[0].available).toBe(true);
			expect(r.current.files[0].status).toBe('verified');
			expect(saved.size).toBe(2);
			reported = true;
			await Promise.all([sender.retryCompletion(), receiver.retryCompletion()]);
			await until(() => s.current.phase === 'complete' && r.current.phase === 'complete');
			expect(saved.size).toBe(0);
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);

	it('confirms a receiver after an ambiguous report response using service status', async () => {
		const [a, b] = pair();
		const sender = new TransferController({ role: 'sender', connection: a, onManifestAccepted: async () => {},
			onComplete: async () => {}, onCompletionStatus: async () => true });
		const report = vi.fn(async () => { throw new Error('response lost'); });
		const receiver = new TransferController({ role: 'receiver', connection: b, onManifestAccepted: async () => {},
			onComplete: report, onCompletionStatus: async () => true });
		const s = state(sender), r = state(receiver);
		try {
			await sender.send([new File(['abc'], 'test.txt')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept();
			await until(() => s.current.phase === 'complete' && r.current.phase === 'complete');
			expect(report).toHaveBeenCalledOnce();
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);

	it('never completes a sender without an authoritative status callback', async () => {
		const [a, b] = pair();
		const sender = new TransferController({ role: 'sender', connection: a, onManifestAccepted: async () => {}, onComplete: async () => {} });
		const receiver = new TransferController({ role: 'receiver', connection: b, onManifestAccepted: async () => {}, onComplete: async () => {} });
		const s = state(sender), r = state(receiver);
		try {
			await sender.send([new File([], 'empty.txt')]);
			await until(() => r.current.phase === 'awaiting_acceptance');
			await receiver.accept();
			await until(() => r.current.phase === 'complete' && s.current.phase === 'awaiting_completion');
			await sender.retryCompletion();
			expect(s.current.phase).toBe('awaiting_completion');
			expect(s.current.files[0].status).toBe('verified');
		} finally { sender.dispose(); receiver.dispose(); }
	}, 20_000);
});
