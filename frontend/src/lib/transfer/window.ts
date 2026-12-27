import type { RateLimit } from './types';
import { DEFAULT_CHUNK, MAX_CHUNK, MIN_CHUNK } from './wire';

export const DEFAULT_WINDOW = 32;
const MIN_WINDOW = 4;
const MAX_WINDOW = 256;
// A second cap bounds queue memory even for unusually large windows and chunks.
const BYTE_BUDGET = 16 * 1024 * 1024;

export class TransferWindow {
	readonly chunkSize: number;
	readonly ceiling: number;
	private current: number;
	private lastGrowth = 0;

	constructor(initial = DEFAULT_WINDOW, chunkSize = DEFAULT_CHUNK) {
		if (!Number.isSafeInteger(initial) || initial < MIN_WINDOW || initial > MAX_WINDOW)
			throw new RangeError('The initial window must contain 4 to 256 chunks.');
		if (!Number.isSafeInteger(chunkSize) || chunkSize < MIN_CHUNK || chunkSize > MAX_CHUNK)
			throw new RangeError('Choose a chunk size between 64 KiB and 4 MiB.');
		this.chunkSize = chunkSize;
		this.current = initial;
		this.ceiling = Math.max(initial, DEFAULT_WINDOW);
	}

	get size() { return this.current; }

	available(pending: number, inFlight: number, nextBytes: number, chunkSize: number, rate: RateLimit) {
		// Pace individual sends as well as limiting the window to roughly a
		// second's worth of acknowledgements on a capped upload.
		const rateWindow = rate ? Math.max(MIN_WINDOW, Math.ceil(rate * 1_000_000 / 8 / chunkSize)) : MAX_WINDOW;
		return pending < Math.min(this.current, rateWindow) && inFlight + nextBytes <= BYTE_BUDGET;
	}

	acknowledge(now: number, rtt: number) {
		if (now - this.lastGrowth < Math.max(1, rtt)) return;
		this.current = Math.min(this.ceiling, this.current + 2);
		this.lastGrowth = now;
	}

	backoff() { this.current = Math.max(MIN_WINDOW, Math.floor(this.current / 2)); }
}
