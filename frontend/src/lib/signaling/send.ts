import type { Connection } from './connection';
import { readRefusal, type Refusal } from './errors';
import { HEADERS, type DirectState, type Envelope } from './protocol';

export type PostResult =
	| { kind: 'accepted'; duplicate: boolean; result: Record<string, unknown> }
	| { kind: 'refused'; refusal: Refusal }
	/** The message may or may not have been accepted. */
	| { kind: 'no_response' };

export interface PostOptions {
	applied?: number;
	/** The setup attempt named by a completion report or a direct connection report. */
	negotiation?: number;
	/** Makes a ping report the direct connection. */
	direct?: DirectState;
	signal?: AbortSignal;
}

/** Sends one message once. Retrying is left to the caller. */
export async function postMessage(
	connection: Connection,
	envelope: Envelope,
	options: PostOptions
): Promise<PostResult> {
	try {
		const response = await connection.fetch(`${connection.baseUrl}/signal/messages`, {
			method: 'POST',
			cache: 'no-store',
			credentials: connection.credentials ?? 'omit',
			signal: options.signal,
			headers: {
				'Content-Type': 'application/json',
				[HEADERS.principal]: await connection.principal(),
				...(options.applied === undefined ? {} : { [HEADERS.applied]: String(options.applied) }),
				...(options.negotiation === undefined
					? {}
					: { [HEADERS.negotiation]: String(options.negotiation) }),
				...(options.direct === undefined ? {} : { [HEADERS.direct]: options.direct })
			},
			body: JSON.stringify(envelope)
		});
		if (response.ok) {
			const body = await response.json();
			return { kind: 'accepted', duplicate: body.duplicate, result: body.result };
		}
		const refusal = await readRefusal(response);
		return refusal ? { kind: 'refused', refusal } : { kind: 'no_response' };
	} catch {
		return { kind: 'no_response' };
	}
}

export async function postLeave(
	connection: Connection,
	reason: 'user' | 'recovery_failed',
	signal?: AbortSignal
): Promise<boolean> {
	try {
		const response = await connection.fetch(`${connection.baseUrl}/signal/leave`, {
			method: 'POST',
			cache: 'no-store',
			credentials: connection.credentials ?? 'omit',
			keepalive: true,
			signal,
			headers: {
				[HEADERS.principal]: await connection.principal(),
				[HEADERS.share]: connection.shareId,
				[HEADERS.leave_reason]: reason
			}
		});
		return response.ok;
	} catch {
		return false;
	}
}
