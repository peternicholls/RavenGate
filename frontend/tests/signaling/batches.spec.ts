import { describe, expect, it } from 'vitest';
import { candidateBytes, splitCandidates } from '../../src/lib/signaling/batches';
import type { Candidate } from '../../src/lib/signaling/protocol';
import { SHARE, harness } from './support';

/** A candidate whose compact JSON has exactly this many bytes. */
function candidateOf(bytes: number, character = 'x'): Candidate {
	const size = new TextEncoder().encode(character).length;
	const left = bytes - '{"candidate":""}'.length;
	return { candidate: character.repeat(Math.floor(left / size)) + 'x'.repeat(left % size) };
}

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

describe('splitting candidates', () => {
	it('puts at most 20 in a message and keeps their order', () => {
		const candidates = Array.from({ length: 45 }, (_, index) => ({ candidate: `${index}` }));
		const { batches, oversized } = splitCandidates(candidates, SHARE, 1);
		expect(batches.map((batch) => batch.length)).toEqual([20, 20, 5]);
		expect(batches.flat()).toEqual(candidates);
		expect(oversized).toEqual([]);
	});

	it.each(['x', 'é', '€', '😀'])('keeps each message within 8,192 bytes (%s)', (character) => {
		const candidates = Array.from({ length: 40 }, () => candidateOf(512, character));
		const { batches } = splitCandidates(candidates, SHARE, 1);
		expect(batches.flat()).toHaveLength(40);
		const sizes = batches.map((batch) =>
			bytesOf({
				type: 'ice_candidate',
				version: 1,
				msg_id: crypto.randomUUID(),
				timestamp: Date.now(),
				share_id: SHARE,
				payload: { negotiation: 1, candidates: batch }
			})
		);
		expect(Math.max(...sizes)).toBeLessThanOrEqual(8192);
		// Each message is filled before the next begins.
		expect(batches.map((batch) => batch.length)).toEqual([15, 15, 10]);
	});

	it('fills a message to exactly 8,192 bytes', () => {
		const empty = bytesOf({
			type: 'ice_candidate',
			version: 1,
			msg_id: crypto.randomUUID(),
			timestamp: 1_798_000_000_000,
			share_id: SHARE,
			payload: { negotiation: 1, candidates: [] }
		});
		const last = 8192 - empty - 15 * 513;
		const fits = [...Array.from({ length: 15 }, () => candidateOf(512)), candidateOf(last)];
		expect(splitCandidates(fits, SHARE, 1).batches.map((batch) => batch.length)).toEqual([16]);
		fits[15] = candidateOf(last + 1);
		expect(splitCandidates(fits, SHARE, 1).batches.map((batch) => batch.length)).toEqual([15, 1]);
	});

	it.each(['x', 'é', '😀', '/'])('separates a candidate over 512 bytes (%s)', (character) => {
		expect(candidateBytes(candidateOf(512, character))).toBe(512);
		const [fits, large] = [candidateOf(512, character), candidateOf(513, character)];
		expect(splitCandidates([fits, large, fits], SHARE, 1)).toEqual({ batches: [[fits, fits]], oversized: [large] });
	});

	it('makes no message from nothing', () => {
		expect(splitCandidates([], SHARE, 1)).toEqual({ batches: [], oversized: [] });
	});
});

describe('the client', () => {
	it('sends a large set as several messages, in order', async () => {
		const { client, service } = harness();
		const candidates = Array.from({ length: 45 }, (_, index) => ({ candidate: `${index}` }));
		const [first, second] = await Promise.all([client.sendCandidates(candidates), client.send('ping', {})]);

		expect(first).toEqual({ status: 'accepted', sent: 45, refused: 0 });
		expect(second.status).toBe('accepted');
		const sent = service.sent();
		expect(sent.map((message) => message.type)).toEqual(['ice_candidate', 'ice_candidate', 'ice_candidate', 'ping']);
		expect(sent.slice(0, 3).flatMap((message) => message.payload.candidates)).toEqual(candidates);
		expect(new Set(sent.map((message) => message.msg_id)).size).toBe(4);
	});

	it('refuses a candidate over 512 bytes before sending, reports it and carries on', async () => {
		const { client, service, log } = harness();
		const outcome = await client.sendCandidates([candidateOf(513), candidateOf(512)]);
		expect(outcome).toEqual({ status: 'accepted', sent: 1, refused: 1 });
		expect(service.sent().map((message) => message.payload.candidates)).toEqual([[candidateOf(512)]]);
		expect(log.warnings).toEqual(['candidate_too_large']);
		expect(client.status).not.toBe('stopped');
	});
});
