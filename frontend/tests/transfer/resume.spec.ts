import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { manifestIdentity, ResumeAssembler, resumeParts } from '../../src/lib/transfer/resume';
import type { Manifest } from '../../src/lib/transfer/types';

const manifest: Manifest = {
	type: 'transfer_manifest', version: 1, msg_id: '12345678-1234-4123-8123-123456789abc', timestamp: 1,
	files: [
		{ file_id: '1', name: 'a.bin', size: 65536 * 20000, sha256: 'a'.repeat(64), chunk_size: 65536, chunk_count: 20000 },
		{ file_id: '2', name: 'b.bin', size: 0, sha256: 'b'.repeat(64), chunk_size: 65536, chunk_count: 0 }
	]
};
const object = (v: object) => v as Record<string, unknown>;

describe('bounded resume exchange', () => {
	it('matches an independent manifest digest and round-trips sparse maps', async () => {
		const id = await manifestIdentity(manifest);
		expect(id).toBe(createHash('sha256').update(JSON.stringify(manifest)).digest('hex'));
		const ranges = Array.from({ length: 9000 }, (_, i): [number, number] => [2 * i, 2 * i]);
		const parts = resumeParts(manifest, id, new Map([['1', ranges], ['2', []]]), 'committed');
		expect(parts.length).toBeGreaterThan(1);
		const reader = new ResumeAssembler(manifest, id, 'committed');
		let result = null;
		for (const part of parts) result = reader.push(object(part));
		expect(result?.get('1')).toEqual(ranges);
		expect(result?.get('2')).toEqual([]);
	});

	it('rejects stale identity, reordered parts, overlap and out-of-range chunks', () => {
		const id = 'a'.repeat(64);
		const part = { manifest_id: id, transfer_id: manifest.msg_id, part: 0, parts: 1,
			files: [{ file_id: '1', committed: [[0, 2], [2, 3]] }, { file_id: '2', committed: [] }] };
		expect(() => new ResumeAssembler(manifest, 'b'.repeat(64), 'committed').push(part)).toThrow();
		expect(() => new ResumeAssembler(manifest, id, 'committed').push({ ...part, part: 1 })).toThrow();
		expect(() => new ResumeAssembler(manifest, id, 'committed').push(part)).toThrow();
		expect(() => new ResumeAssembler(manifest, id, 'committed').push({ ...part,
			files: [{ file_id: '1', committed: [[0, 20000]] }, { file_id: '2', committed: [] }] })).toThrow();
		expect(() => new ResumeAssembler(manifest, id, 'committed').push({ ...part,
			files: [{ file_id: '1', committed: [] }] })).toThrow();
	});
});
