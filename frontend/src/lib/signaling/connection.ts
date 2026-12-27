import { HEADERS } from './protocol';

/** What every request needs. */
export interface Connection {
	/** Empty for the page's own address. */
	baseUrl: string;
	shareId: string;
	/** Returns the Authorization header. It is asked for before each request, so it can be renewed. */
	principal: () => string | Promise<string>;
	fetch: typeof fetch;
	/** The beta binds grants to a same-origin login session. Synthetic clients omit cookies. */
	credentials?: RequestCredentials;
}

export interface ReceiveOptions {
	/** The last applied position. Absent means that this page has no position. */
	position?: number;
	resync?: boolean;
	claim?: string;
	signal?: AbortSignal;
}

export async function receiveHeaders(
	connection: Connection,
	options: ReceiveOptions
): Promise<Record<string, string>> {
	return {
		[HEADERS.principal]: await connection.principal(),
		[HEADERS.share]: connection.shareId,
		...(options.position === undefined ? {} : { [HEADERS.last_event_id]: String(options.position) }),
		...(options.resync ? { [HEADERS.resync]: '1' } : {}),
		...(options.claim ? { [HEADERS.claim]: options.claim } : {})
	};
}
