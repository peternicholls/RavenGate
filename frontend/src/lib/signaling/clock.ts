/** Time and randomness, replaceable in tests. */
export interface Clock {
	now(): number;
	/** A number from 0 up to 1. */
	random(): number;
	/** Rejects with the signal's reason if it is aborted. */
	sleep(ms: number, signal?: AbortSignal): Promise<void>;
	/** Runs a task later. Returns a function that cancels it. */
	after(ms: number, task: () => void): () => void;
}

export const systemClock: Clock = {
	now: () => Date.now(),
	random: () => Math.random(),
	sleep: (ms, signal) =>
		new Promise((resolve, reject) => {
			if (signal?.aborted) return reject(signal.reason);
			const stop = () => {
				clearTimeout(timer);
				reject(signal!.reason);
			};
			const timer = setTimeout(() => {
				signal?.removeEventListener('abort', stop);
				resolve();
			}, ms);
			signal?.addEventListener('abort', stop, { once: true });
		}),
	after: (ms, task) => {
		const timer = setTimeout(task, ms);
		return () => clearTimeout(timer);
	}
};
