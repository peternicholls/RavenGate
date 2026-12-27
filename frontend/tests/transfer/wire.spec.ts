import { describe, expect, it } from 'vitest';
import vectors from '../../../specs/004-direct-transfer/contracts/vectors.json';
import { encodeFrame, FrameReader, FrameType, jsonBytes, parseJson, type Frame } from '../../src/lib/transfer/wire';
import { chunkLength, preflightFiles, safeName, validateManifest } from '../../src/lib/transfer/manifest';
import { parseAck, RangeSet } from '../../src/lib/transfer/ranges';

const fromHex = (hex: string): Uint8Array<ArrayBuffer> => Uint8Array.from(hex.match(/../g)!.map((v) => parseInt(v, 16)));
const hex = (bytes: Uint8Array) => Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');

describe('PRD wire format', () => {
	it('matches the independent byte vectors and decodes every split position', () => {
		const frames: Frame[] = [
			{ type: FrameType.chunk, seq: 1, fileId: 1n, index: 0, offset: 0, payload: new TextEncoder().encode('abc') },
			{ type: FrameType.ping, seq: 2, fileId: 0n, index: 0, offset: 0, payload: jsonBytes({}) },
			{ type: FrameType.verified, seq: 3, fileId: 1n, index: 0, offset: 0, payload: jsonBytes({}) }
		];
		for (let i = 0; i < frames.length; i++) {
			const frame = frames[i];
			expect(hex(encodeFrame(frame))).toBe(vectors.vectors[i].hex);
			const bytes = fromHex(vectors.vectors[i].hex);
			for (let split = 0; split <= bytes.length; split++) {
				const reader = new FrameReader();
				// Advance the sequence with valid preceding frames.
				for (let j = 0; j < i; j++) reader.push(fromHex(vectors.vectors[j].hex));
				const result = [...reader.push(bytes.slice(0, split)), ...reader.push(bytes.slice(split))];
				expect(result).toEqual([frame]);
			}
		}
	});

	it('rejects invalid headers, unsafe positions, oversized payloads and malformed UTF-8', () => {
		for (const change of [
			(b: Uint8Array) => b[0] = 99,
			(b: Uint8Array) => b[1] = 2,
			(b: Uint8Array) => b[2] = 1,
			(b: Uint8Array) => b[7] = 2,
			(b: Uint8Array) => b[32] = 255,
			(b: Uint8Array) => b[36] = 1,
			(b: Uint8Array) => b[16] = 255
		]) {
			const bytes = fromHex(vectors.vectors[0].hex);
			change(bytes);
			expect(() => new FrameReader().push(bytes)).toThrow();
		}
		expect(() => parseJson(new Uint8Array([0xff]))).toThrow();
		expect(() => parseJson(new TextEncoder().encode('[]'))).toThrow();
	});

	it('parses coalesced frames and rejects replay', () => {
		const reader = new FrameReader();
		const first = fromHex(vectors.vectors[0].hex), second = fromHex(vectors.vectors[1].hex);
		const combined = new Uint8Array(first.length + second.length);
		combined.set(first); combined.set(second, first.length);
		expect(reader.push(combined).map((f) => f.type)).toEqual([1, 3]);
		expect(() => reader.push(first)).toThrow();
	});
});

describe('manifest and ranges', () => {
	const manifest = { type: 'transfer_manifest', version: 1, msg_id: '12345678-1234-4123-8123-123456789abc', timestamp: 1,
		files: [{ file_id: '1', name: 'rushes/day1.mov', size: 65537, sha256: 'a'.repeat(64), chunk_size: 65536, chunk_count: 2 }] };
	it('validates file bounds and safe relative paths', () => {
		expect(validateManifest(manifest).files[0].chunk_count).toBe(2);
		expect(chunkLength(manifest.files[0], 1)).toBe(1);
		expect(() => chunkLength(manifest.files[0], 2)).toThrow();
		for (const name of ['../secret', '/etc/passwd', 'a\\b', 'C:/x', 'a/../b', 'CON', 'x\u0000y', 'x\u202ey', 'x\u2066y', 'x?y', 'a/ /b']) expect(safeName(name)).toBe(false);
		expect(() => validateManifest({ ...manifest, files: [{ ...manifest.files[0], chunk_count: 1 }] })).toThrow();
		expect(() => validateManifest({ ...manifest, files: [{ ...manifest.files[0], file_id: '2' }] })).toThrow();
		for (const names of [['foo', 'foo/bar'], ['foo/bar', 'FOO'], ['Café', 'Cafe\u0301']]) {
			const files = names.map((name, i) => ({ ...manifest.files[0], file_id: String(i + 1), name }));
			expect(() => validateManifest({ ...manifest, files })).toThrow();
		}
		expect(() => preflightFiles([new File(['x'], 'same'), new File(['y'], 'SAME')])).toThrow();
		const oversized = Array.from({ length: 1000 }, (_, i) => new File([], String(i).padStart(4, '0') + 'a'.repeat(240)));
		expect(() => preflightFiles(oversized)).toThrow();
	});
	it('merges ranges and validates acknowledgement overlap and bounds', () => {
		const ranges = new RangeSet();
		for (const i of [3, 1, 0, 2, 7, 6, 5, 4]) ranges.add(i);
		expect(ranges.list()).toEqual([[0, 7]]);
		expect(ranges.covers(8)).toBe(true);
		expect(ranges.add(3)).toBe(false);
		expect(parseAck({ received: [[0, 2], [4, 5]], missing: [3] }, 6).missing).toEqual([3]);
		expect(() => parseAck({ received: [[0, 2]], missing: [1] }, 4)).toThrow();
		expect(() => parseAck({ received: [[0, 4]], missing: [] }, 4)).toThrow();
	});
});
