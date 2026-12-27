// Independently computed with Python hashlib and checked with Node/OpenSSL.
// This fixed value refers only to the public synthetic test file.
export const sampleName = 'RavenGate-transfer-test.bin';
export const sampleDigest = '021bacccba2877dda53ce931fa5b9f7c268e7b5fedba425919961bf0281a01f1';

export function sampleFile() {
	const parts: BlobPart[] = [];
	const encoder = new TextEncoder();
	for (let i = 1; i <= 32; i++) {
		const block = new Uint8Array(1024 * 1024);
		block.set(encoder.encode('RavenGate local test file, block ' + i + ' of 32.\n'));
		new DataView(block.buffer).setUint32(block.length - 4, i);
		parts.push(block);
	}
	// The final piece intentionally falls outside a full transfer chunk.
	parts.push('End of RavenGate local transfer test.\n');
	return new Blob(parts, { type: 'application/octet-stream' });
}
