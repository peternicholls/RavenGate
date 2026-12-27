import { describe, expect, it } from 'vitest';
import { TransferWindow } from '../../src/lib/transfer/window';
import { DEFAULT_CHUNK, MAX_CHUNK, MIN_CHUNK } from '../../src/lib/transfer/wire';

describe('transfer window', () => {
	it('respects defaults, explicit boundaries, halves on loss and grows only once per RTT', () => {
		const w = new TransferWindow();
		expect(w.size).toBe(32);
		w.backoff();
		expect(w.size).toBe(16);
		w.acknowledge(100, 10);
		w.acknowledge(109, 10);
		expect(w.size).toBe(18);
		w.acknowledge(110, 10);
		expect(w.size).toBe(20);
		for (let i = 0; i < 10; i++) w.backoff();
		expect(w.size).toBe(4);
		expect(new TransferWindow(256, MIN_CHUNK).size).toBe(256);
		expect(new TransferWindow(4, MAX_CHUNK).size).toBe(4);
		for (const invalid of [-1, 3, 4.2, 257, Infinity, NaN]) expect(() => new TransferWindow(invalid)).toThrow();
		for (const invalid of [MIN_CHUNK - 1, MAX_CHUNK + 1]) expect(() => new TransferWindow(32, invalid)).toThrow();
	});
	it('caps bytes and paced sends independently of the configured window', () => {
		const w = new TransferWindow(256, MIN_CHUNK);
		expect(w.available(255, 255 * MIN_CHUNK, MIN_CHUNK, MIN_CHUNK, null)).toBeTruthy();
		expect(w.available(256, 0, 1, MIN_CHUNK, null)).toBeFalsy();
		expect(w.available(4, 4 * MAX_CHUNK, 1, MAX_CHUNK, null)).toBeFalsy();
		expect(w.available(4, 4 * DEFAULT_CHUNK, DEFAULT_CHUNK, DEFAULT_CHUNK, 10)).toBeFalsy();
		expect(w.available(4, 4 * DEFAULT_CHUNK, DEFAULT_CHUNK, DEFAULT_CHUNK, 100)).toBeTruthy();
	});
});
