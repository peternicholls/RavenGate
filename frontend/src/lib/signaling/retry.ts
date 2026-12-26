import type { Clock } from './clock';
import { CLIENT, TIMES } from './protocol';

export type Attempt<T> =
	| { kind: 'done'; value: T }
	/** Nothing usable came back, so the message may have been accepted. */
	| { kind: 'no_response' }
	/** The service answered and asked for a wait. */
	| { kind: 'wait'; ms: number };

export type RetryResult<T> =
	{ kind: 'done'; value: T } | { kind: 'outcome_unknown' } | { kind: 'not_accepted' };

/** Doubles from the first delay to the longest, varied by up to 20% either way. */
export function backoff(failures: number, clock: Clock): number {
	const base = Math.min(TIMES.send_retry_first_ms * 2 ** failures, TIMES.send_retry_max_ms);
	return Math.round(base * (1 + CLIENT.send_retry_jitter * (clock.random() * 2 - 1)));
}

/**
 * Repeats one message until it is answered. The two minutes run from the first try and include any
 * wait that the service asks for. That matches how long the service keeps a place.
 */
export async function withRetry<T>(
	attempt: (signal: AbortSignal) => Promise<Attempt<T>>,
	clock: Clock,
	signal: AbortSignal
): Promise<RetryResult<T>> {
	const deadline = clock.now() + TIMES.send_deadline_ms;
	let failures = 0;
	let unanswered = false;

	while (true) {
		signal.throwIfAborted();
		const limit = new AbortController();
		const cancel = clock.after(deadline - clock.now(), () => limit.abort());
		const result = await attempt(AbortSignal.any([signal, limit.signal])).finally(cancel);
		signal.throwIfAborted();
		if (result.kind === 'done') return result;

		unanswered ||= result.kind === 'no_response';
		const wait = result.kind === 'wait' ? result.ms : backoff(failures++, clock);
		if (clock.now() + wait >= deadline) {
			return { kind: unanswered ? 'outcome_unknown' : 'not_accepted' };
		}
		await clock.sleep(wait, signal);
	}
}
