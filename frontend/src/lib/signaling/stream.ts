import { receiveHeaders, type Connection, type ReceiveOptions } from './connection';
import { NoResponseError, readRefusal, RefusedError } from './errors';
import type { Item } from './protocol';

export interface StreamOptions extends ReceiveOptions {
	/** Called whenever anything arrives, including the comments that keep the stream open. */
	onActivity?: () => void;
}

/**
 * Reads one event stream until the service closes it. Uses fetch because EventSource cannot send
 * headers, and it resumes from the last item received instead of the last one applied.
 */
export async function* openStream(
	connection: Connection,
	options: StreamOptions
): AsyncGenerator<Item, void, void> {
	const response = await connection.fetch(`${connection.baseUrl}/signal/stream`, {
		cache: 'no-store',
		credentials: connection.credentials ?? 'omit',
		signal: options.signal,
		headers: { Accept: 'text/event-stream', ...(await receiveHeaders(connection, options)) }
	});
	if (!response.ok || !response.body) {
		const refusal = await readRefusal(response);
		throw refusal ? new RefusedError(refusal) : new NoResponseError();
	}

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	const lines = new LineReader();
	let data: string[] = [];

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (!done) options.onActivity?.();
			for (const line of lines.read(decoder.decode(value, { stream: !done }), done)) {
				if (line.startsWith('data:')) {
					data.push(line.slice(line[5] === ' ' ? 6 : 5));
				} else if (line === '' && data.length > 0) {
					const item = JSON.parse(data.join('\n')) as Item;
					data = [];
					yield item;
				}
			}
			if (done) return;
		}
	} finally {
		// Also runs when the caller stops early, so that the service notices at once.
		await reader.cancel().catch(() => undefined);
	}
}

/** Splits text into lines that end in LF, CR or CRLF, even when a piece ends between CR and LF. */
class LineReader {
	private rest = '';

	*read(text: string, done: boolean): Generator<string> {
		this.rest += text;
		while (true) {
			const end = this.rest.search(/[\r\n]/);
			if (end === -1) return;
			if (this.rest[end] === '\r' && end === this.rest.length - 1 && !done) return;
			const line = this.rest.slice(0, end);
			this.rest = this.rest.slice(end + (this.rest.startsWith('\r\n', end) ? 2 : 1));
			yield line;
		}
	}
}
