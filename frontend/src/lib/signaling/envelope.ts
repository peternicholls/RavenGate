import { VERSION, type ClientMessageType, type Envelope, type Payloads } from './protocol';

export function createEnvelope<T extends ClientMessageType>(
	type: T,
	shareId: string,
	payload: Payloads[T],
	now: number
): Envelope<T> {
	return {
		type,
		version: VERSION,
		msg_id: crypto.randomUUID(),
		timestamp: Math.floor(now),
		share_id: shareId,
		payload
	} as Envelope<T>;
}
