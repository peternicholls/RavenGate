import {
	LIMITS,
	REFUSALS,
	type ConflictReason,
	type EndReason,
	type LimitName,
	type RefusalCategory
} from './protocol';

interface Plain<C extends RefusalCategory> {
	category: C;
	retryable: false;
}

/** Every refusal that the service can give. */
export type Refusal =
	| Plain<
			| 'malformed'
			| 'unsupported_version'
			| 'unauthenticated'
			| 'insecure_transport'
			| 'access_denied'
			| 'share_ended'
			| 'oversized'
	  >
	| (Plain<'state_conflict'> & { reason: ConflictReason })
	| {
			category: 'limit_exceeded';
			limit: Extract<LimitName, 'messages' | 'stream_openings' | 'join_attempts'>;
			retryable: true;
			retry_after_ms: number;
	  }
	| (Plain<'limit_exceeded'> & { limit: 'sessions' | 'shares' })
	| (Plain<'limit_exceeded'> & { limit: 'candidates'; remaining: number })
	| { category: 'capacity'; retryable: true; retry_after_ms: number; reason?: undefined }
	| {
			category: 'capacity';
			retryable: true;
			retry_after_ms: number;
			reason: 'replacing';
			claim: string;
	  };

/** Thrown when a request to receive items is refused. */
export class RefusedError extends Error {
	constructor(readonly refusal: Refusal) {
		super(`Refused: ${refusal.category}`);
		this.name = 'RefusedError';
	}
}

/** Thrown when there was no usable answer, so the request may or may not have been handled. */
export class NoResponseError extends Error {
	constructor() {
		super('The service did not answer.');
		this.name = 'NoResponseError';
	}
}

/** Reads a refusal, or returns null if the answer is not one that the service documents. */
export async function readRefusal(response: Response): Promise<Refusal | null> {
	try {
		const { error } = await response.json();
		const status: number | undefined = REFUSALS[error?.category as RefusalCategory];
		return status === response.status ? (error as Refusal) : null;
	} catch {
		return null;
	}
}

/** Why the client stopped. Each one must be shown to the user. */
export type ClientError =
	| { kind: 'outcome_unknown' }
	| { kind: 'not_accepted' }
	| { kind: 'recovery_failed' }
	| { kind: 'offer_failed' }
	| { kind: 'place_released' }
	| { kind: 'refused'; refusal: Refusal };

/** Something was left out, but the exchange continues. */
export type ClientWarning =
	| { kind: 'candidate_too_large'; count: number }
	| { kind: 'candidates_used_up' }
	/** This tab follows another, and could not apply something that the other tab received. */
	| { kind: 'tab_incomplete' };

export function describeWarning(warning: ClientWarning): string {
	switch (warning.kind) {
		case 'candidate_too_large':
			return 'Some connection details were too large to send. The exchange continues without them.';
		case 'candidates_used_up':
			return 'No more connection details can be sent for this share. The exchange continues.';
		case 'tab_incomplete':
			return 'This tab may be out of date. Your other tab is still connected.';
	}
}

export function describeError(error: ClientError): string {
	switch (error.kind) {
		case 'outcome_unknown':
			return 'The service stopped answering, so we do not know whether your last message arrived. The exchange has stopped.';
		case 'not_accepted':
			return 'The service did not accept your last message in time. The exchange has stopped.';
		case 'recovery_failed':
			return 'The connection could not be repaired after three attempts. You have left the share.';
		case 'offer_failed':
			return 'This browser could not prepare the connection. You have left the share.';
		case 'place_released':
			return 'You were disconnected for more than two minutes, so your place was released.';
		case 'refused':
			return describeRefusal(error.refusal);
	}
}

export function describeRefusal(refusal: Refusal): string {
	switch (refusal.category) {
		case 'unauthenticated':
			return 'Your sign-in has expired. Sign in again to continue.';
		case 'access_denied':
			return 'You do not have access to this share, or the code is not valid.';
		case 'share_ended':
			return 'This share has ended.';
		case 'insecure_transport':
			return 'This page must be opened over HTTPS.';
		case 'capacity':
			return 'The service is busy. Trying again shortly.';
		case 'limit_exceeded':
			switch (refusal.limit) {
				case 'shares':
					return `You can have ${LIMITS.active_shares_per_principal} active invitations and create up to ${LIMITS.creations_per_hour} per hour. Close an unused invitation in Recent transfers or try again later.`;
				case 'sessions':
					return 'You already have three shares open. Close one and try again.';
				case 'candidates':
					return 'No more connection details can be sent for this share.';
				case 'join_attempts':
					return `Too many attempts to join. Try again in ${Math.ceil(refusal.retry_after_ms / 1000)} seconds.`;
				default:
					return 'Too many requests. Trying again shortly.';
			}
		case 'state_conflict':
			switch (refusal.reason) {
				case 'already_approved':
					return 'Another person already holds the place in this share.';
				case 'not_pending':
					return 'This request has already been decided or has ended.';
				case 'no_session':
					return 'Your place in this share has ended. Ask to join again.';
				default:
					return 'The exchange is out of step and has stopped.';
			}
		default:
			return 'The service refused a message from this page. The exchange has stopped.';
	}
}

export function describeEnd(reason: EndReason): string {
	switch (reason) {
		case 'left':
			return 'You left the share.';
		case 'timed_out':
			return 'You were out of contact for too long, so your place was released.';
		case 'rejected':
			return 'The sender did not approve your request.';
		case 'superseded':
			return 'The sender approved someone else.';
		case 'failed':
			return 'The connection could not be repaired. You have left the share.';
		case 'sender_left':
			return 'The sender left the share.';
		case 'sender_timed_out':
			return 'The sender was disconnected for too long.';
		case 'sender_failed':
			return "The sender's connection failed.";
		case 'closed':
			return 'The share was closed.';
		case 'expired':
			return 'The share has expired.';
	}
}
