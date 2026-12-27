import { expect, it } from 'vitest';
import { TransferLog } from '../../src/lib/transfer/log';

it('keeps pauses and file boundaries visible during a multi-gigabyte transfer', () => {
	const log = new TransferLog();
	log.record('start');
	log.record('ack', 77, undefined, undefined, 1);
	log.record('pause');
	log.record('resume');
	for (let i = 0; i < 4_097; i++) log.record('ack', 1_048_576, undefined, undefined, 1);
	log.record('ack', 37, undefined, undefined, 2);
	log.record('complete');
	const result = JSON.parse(log.json());
	expect(result.omittedEntries).toBe(0);
	expect(result.events[0].event).toBe('start');
	expect(result.events[2].event).toBe('pause');
	expect(result.events[3].event).toBe('resume');
	expect(result.events.at(-1).event).toBe('complete');
	expect(result.events.at(-2)).toMatchObject({ count: 1, bytes: 37, fileNumber: 2 });
	expect(result.events).toHaveLength(39);
	expect(result.events.reduce((total: number, row: {bytes?: number}) => total + (row.bytes || 0), 0)).toBe(4_097 * 1_048_576 + 114);
});

it('bounds the exported log and tells the reader when details were omitted', () => {
	const log = new TransferLog();
	log.record('start');
	log.record('pause');
	for (let i = 0; i < 2_400; i++) log.record('duplicate', 1);
	log.record('cancel');
	const result = JSON.parse(log.json());
	expect(result.omittedEntries).toBe(403);
	expect(result.events).toHaveLength(2_000);
	expect(result.events.slice(0, 2).map((entry: {event: string}) => entry.event)).toEqual(['start', 'pause']);
	expect(result.events.at(-1).event).toBe('cancel');
});
