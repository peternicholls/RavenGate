import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { fingerprint, shortCode } from '../../src/lib/connect/sas';
import { rtcConfiguration } from '../../src/lib/connect/rtc';

const a = '0123456789abcdef'.repeat(4);
const b = 'fedcba9876543210'.repeat(4);
const line = (hex: string) => `a=fingerprint:sha-256 ${hex.match(/../g)!.join(':').toUpperCase()}\r\n`;

describe('DTLS short code', () => {
	it('normalizes repeated fingerprints across media sections', () => {
		expect(fingerprint(`v=0\r\n${line(a)}m=application\r\n${line(a)}`)).toBe(a);
	});
	it('rejects missing, malformed or ambiguous fingerprints', () => {
		for (const sdp of ['v=0', line('abcd'), line(a) + line(b)]) {
			expect(() => fingerprint(sdp)).toThrow();
		}
	});
	it('uses role order and the first 40 SHA-256 bits in RFC 4648 base32', async () => {
		const digest = createHash('sha256').update(a + b).digest();
		const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
		const bits = [...digest.subarray(0, 5)].map((byte) => byte.toString(2).padStart(8, '0')).join('');
		const expected = bits.match(/.{5}/g)!.map((part) => alphabet[parseInt(part, 2)]).join('');
		expect(await shortCode(line(a), line(b))).toBe(expected);
		expect(await shortCode(line(b), line(a))).not.toBe(expected);
	});
});

describe('WebRTC configuration', () => {
	it('uses host candidates locally and only STUN on public hosts', () => {
		expect(rtcConfiguration('localhost').iceServers).toEqual([]);
		expect(rtcConfiguration('127.0.0.1').iceServers).toEqual([]);
		expect(rtcConfiguration('beta.example').iceServers).toEqual([{ urls: 'stun:stun.l.google.com:19302' }]);
		expect(rtcConfiguration('beta.example').iceTransportPolicy).toBe('all');
	});
});
