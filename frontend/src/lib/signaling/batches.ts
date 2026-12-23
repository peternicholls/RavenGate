import { createEnvelope } from './envelope';
import { LIMITS, type Candidate } from './protocol';

const encoder = new TextEncoder();
const bytesOf = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

/** A candidate's size as the service measures it: compact UTF-8 JSON. */
export const candidateBytes = (candidate: Candidate): number => bytesOf(candidate);

export interface Split {
	/** One entry for each message, within both the count and the size limit. */
	batches: Candidate[][];
	/** Candidates that the service would refuse whatever message they were in. */
	oversized: Candidate[];
}

/** Splits candidates into as few messages as their order allows. */
export function splitCandidates(candidates: readonly Candidate[], shareId: string, attempt: number): Split {
	const empty = bytesOf(
		createEnvelope('ice_candidate', shareId, { negotiation: attempt, candidates: [] }, Date.now())
	);
	const batches: Candidate[][] = [];
	const oversized: Candidate[] = [];
	let size = Infinity;

	for (const candidate of candidates) {
		const bytes = candidateBytes(candidate);
		if (bytes > LIMITS.candidate_bytes) {
			oversized.push(candidate);
			continue;
		}
		const current = batches.at(-1);
		// Every candidate after the first in a message needs a comma before it.
		if (current && current.length < LIMITS.candidates_per_message && size + 1 + bytes <= LIMITS.message_bytes) {
			current.push(candidate);
			size += 1 + bytes;
		} else {
			batches.push([candidate]);
			size = empty + bytes;
		}
	}
	return { batches, oversized };
}
