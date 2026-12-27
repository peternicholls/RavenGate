import { receiveHeaders, type Connection, type ReceiveOptions } from './connection';
import { NoResponseError, readRefusal, RefusedError } from './errors';
import type { Item } from './protocol';

export interface PollResult {
	items: Item[];
	/** Whether this request held the session's connection. */
	held: boolean;
	retry_after_ms: number;
	reason: 'already_connected' | 'capacity' | null;
}

/** Asks once for items. The service waits up to 8 seconds before answering. */
export async function poll(connection: Connection, options: ReceiveOptions): Promise<PollResult> {
	const response = await connection.fetch(`${connection.baseUrl}/signal/poll`, {
		cache: 'no-store',
		credentials: connection.credentials ?? 'omit',
		signal: options.signal,
		headers: await receiveHeaders(connection, options)
	});
	if (!response.ok) {
		const refusal = await readRefusal(response);
		throw refusal ? new RefusedError(refusal) : new NoResponseError();
	}
	return (await response.json()) as PollResult;
}
