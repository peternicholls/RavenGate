/** Local diagnostic events. Keep filenames, accounts, codes, identifiers, hashes and payloads out. */
export type LogEvent =
	| 'start' | 'manifest_sent' | 'manifest_received' | 'manifest_accepted' | 'ack' | 'duplicate' | 'retransmit'
	| 'pause' | 'resume' | 'connection_lost' | 'recovery_attempt' | 'recovery_cancelled' | 'resync_accepted'
	| 'recovery_succeeded' | 'recovery_failed' | 'file_verified' | 'completion_report_unconfirmed'
	| 'output_release_failed' | 'complete' | 'failure' | 'cancel';

interface Entry {
	time: number;
	event: LogEvent;
	bytes?: number;
	count?: number;
	durationMs?: number;
	fileNumber?: number;
}

const LIMIT = 2_000;
const GROUP = 128;

export class TransferLog {
	private readonly entries: Entry[] = [];
	private readonly started = performance.now();
	private omitted = 0;

	record(event: LogEvent, bytes?: number, count?: number, durationMs?: number, fileNumber?: number) {
		const time = Math.round(performance.now() - this.started);
		const previous = this.entries.at(-1);
		if (event === 'ack' && previous?.event === event && previous.fileNumber === fileNumber && (previous.count ?? 1) < GROUP) {
			previous.count = (previous.count ?? 1) + 1;
			previous.bytes = (previous.bytes ?? 0) + (bytes ?? 0);
			previous.durationMs = time - previous.time;
			return;
		}
		if (this.entries.length === LIMIT) {
			// Preserve the start and prefer long-lived lifecycle events over
			// individual acknowledgement groups, even on very large transfers.
			const index = this.entries.findIndex((item) => ['ack', 'duplicate', 'retransmit'].includes(item.event));
			this.entries.splice(Math.max(1, index), 1);
			this.omitted++;
		}
		this.entries.push({ time, event, bytes, count: event === 'ack' ? 1 : count, durationMs, fileNumber });
	}

	json() {
		return JSON.stringify({ version: 1, omittedEntries: this.omitted, events: this.entries }, null, 2);
	}
}
