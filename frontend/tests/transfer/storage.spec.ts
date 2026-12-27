import { describe, expect, it, vi } from 'vitest';
import { digestBytes, loadTransferManifest, manifestDigest, recoveryKey, saveTransferManifest } from '../../src/lib/transfer/checkpoint';
import type { Manifest } from '../../src/lib/transfer/types';
import { checkpointTarget } from '../../src/lib/transfer/storage';

const binding = {
	shareId: '4114a386-4473-47ae-8f76-12f2793ded7c',
	identity: 'synthetic-account',
	peerBinding: '48b02190-6673-4f0c-9d43-46715341d14e'
};
const manifest: Manifest = {
	type: 'transfer_manifest', version: 1, msg_id: 'f1bb170b-7606-4b04-85ba-b16556c16b1e', timestamp: 1,
	files: [{ file_id: '1', name: 'sample.txt', size: 0, chunk_count: 0, chunk_size: 65536,
		sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' }]
};

describe('local recovery metadata', () => {
	it('binds the key to the account, role, share and approved peer', async () => {
		const key = await recoveryKey(binding, 'receiver');
		expect(key).toMatch(/^receiver:[0-9a-f]{64}$/);
		expect(await recoveryKey(binding, 'receiver')).toBe(key);
		expect(await recoveryKey(binding, 'sender')).not.toBe(key);
		expect(await recoveryKey({ ...binding, identity: 'another-account' }, 'receiver')).not.toBe(key);
		expect(await recoveryKey({ ...binding, shareId: '5114a386-4473-47ae-8f76-12f2793ded7c' }, 'receiver')).not.toBe(key);
		expect(await recoveryKey({ ...binding, peerBinding: '5c4ef1f0-1d84-47ed-b7d5-128bcd85334c' }, 'receiver')).not.toBe(key);
		await expect(recoveryKey({ ...binding, peerBinding: '' }, 'receiver')).rejects.toThrow();
	});

	it('uses standard SHA-256 and validates the complete manifest before fingerprinting', async () => {
		expect(await digestBytes(new Uint8Array())).toBe(manifest.files[0].sha256);
		expect(await manifestDigest(manifest)).toMatch(/^[0-9a-f]{64}$/);
		expect(await manifestDigest({ ...manifest, timestamp: 2 })).not.toBe(await manifestDigest(manifest));
		await expect(manifestDigest({ ...manifest, files: [{ ...manifest.files[0], name: '../outside' }] })).rejects.toThrow();
	});

	it('degrades cleanly when IndexedDB is blocked', async () => {
		vi.stubGlobal('indexedDB', undefined);
		try {
			expect(await saveTransferManifest(manifest, binding, 'sender')).toBe(false);
			expect(await loadTransferManifest(binding, 'sender')).toBeNull();
		} finally { vi.unstubAllGlobals(); }
	});
});

describe('checkpoint sizing', () => {
	const MiB = 1024 ** 2;
	const GiB = 1024 ** 3;
	// Model the actual sequential writer, including the final short batch.
	function closes(size: number, chunk: number): number {
		let bytes = 0, pending = 0, count = 0, batches = 0;
		while (bytes < size) {
			const length = Math.min(chunk, size - bytes);
			bytes += length; pending += length; count++;
			if (pending >= checkpointTarget(size, chunk, batches) || count >= 65536) {
				batches++; pending = 0; count = 0;
			}
		}
		return batches + (count ? 1 : 0);
	}

	it('keeps the first checkpoint responsive and bounds automatic reopen counts', () => {
		expect(checkpointTarget(100 * GiB, MiB, 0)).toBe(16 * MiB);
		expect(checkpointTarget(GiB, MiB, 1)).toBe(64 * MiB);
		expect(checkpointTarget(100 * GiB, MiB, 1)).toBe(6400 * MiB);
		expect(closes(GiB, MiB)).toBe(17);
		expect(closes(100 * GiB, MiB)).toBe(17);
		expect(closes(1024 * GiB, MiB)).toBe(17);
		expect(closes(64 * GiB, 64 * 1024)).toBe(17);
	});

	it('rejects invalid sizes and caps pending metadata by chunk count', () => {
		expect(() => checkpointTarget(-1, MiB, 0)).toThrow();
		expect(() => checkpointTarget(GiB, 0, 0)).toThrow();
		expect(checkpointTarget(1024 * GiB, 64 * 1024, 1)).toBe(4096 * MiB);
	});
});
