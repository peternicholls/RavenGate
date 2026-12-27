/** Extract the single SHA-256 DTLS fingerprint advertised by a WebRTC description. */
export function fingerprint(sdp: string): string {
	const fingerprints = [...sdp.matchAll(/^a=fingerprint:sha-256\s+([0-9a-fA-F:]+)\s*$/gm)]
		.map((match) => match[1].replaceAll(':', '').toLowerCase());
	const unique = [...new Set(fingerprints)];
	if (unique.length !== 1 || !/^[0-9a-f]{64}$/.test(unique[0])) {
		throw new Error('The browser could not establish a valid secure connection.');
	}
	return unique[0];
}

/** The short code is computed locally from both DTLS fingerprints in role order. */
export async function shortCode(senderSdp: string, receiverSdp: string): Promise<string> {
	const input = new TextEncoder().encode(fingerprint(senderSdp) + fingerprint(receiverSdp));
	const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
	let bits = 0;
	let value = 0;
	let result = '';
	for (const byte of hash.slice(0, 5)) {
		value = (value << 8) | byte;
		bits += 8;
		while (bits >= 5) {
			bits -= 5;
			result += alphabet[(value >>> bits) & 31];
		}
	}
	return result;
}
