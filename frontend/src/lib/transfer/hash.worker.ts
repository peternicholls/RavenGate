import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

// One worker handles one file and is terminated by its owner on cancellation.
self.onmessage = async (event: MessageEvent<Blob>) => {
	try {
		const file = event.data;
		if (!(file instanceof Blob)) throw new Error('Invalid file.');
		const hash = sha256.create();
		const sliceSize = 4 * 1024 * 1024;
		for (let at = 0; at < file.size; at += sliceSize) {
			hash.update(new Uint8Array(await file.slice(at, at + sliceSize).arrayBuffer()));
			self.postMessage({ type: 'progress', bytes: Math.min(file.size, at + sliceSize) });
			// Yield between slices to keep scheduling and cancellation responsive.
			await new Promise((resolve) => setTimeout(resolve, 0));
		}
		self.postMessage({ type: 'done', digest: bytesToHex(hash.digest()) });
	} catch {
		self.postMessage({ type: 'error' });
	}
};
