export function hashBlob(blob: Blob, signal: AbortSignal, progress?: (bytes: number) => void): Promise<string> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) { reject(new Error('Transfer cancelled.')); return; }
		const worker = new Worker(new URL('./hash.worker.ts', import.meta.url), { type: 'module' });
		const finish = (error?: Error, digest?: string) => {
			worker.terminate();
			signal.removeEventListener('abort', abort);
			if (error) reject(error);
			else resolve(digest!);
		};
		const abort = () => finish(new Error('Transfer cancelled.'));
		signal.addEventListener('abort', abort, { once: true });
		worker.onmessage = ({ data }: MessageEvent<{ type: string; bytes?: number; digest?: string }>) => {
			if (data.type === 'progress' && typeof data.bytes === 'number') progress?.(data.bytes);
			else if (data.type === 'done' && data.digest && /^[0-9a-f]{64}$/.test(data.digest)) finish(undefined, data.digest);
			else if (data.type === 'error') finish(new Error('The file could not be verified.'));
		};
		worker.onerror = () => finish(new Error('The file could not be verified.'));
		worker.postMessage(blob);
	});
}
