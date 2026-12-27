/** Throughput of newly acknowledged bytes over a rolling 30 seconds. */
export class TransferRate {
	private readonly samples: { time: number; bytes: number }[] = [];
	private static readonly period = 30_000;

	reset(bytes: number, now = performance.now()) {
		this.samples.length = 0;
		this.samples.push({ time: now, bytes });
	}

	mark(bytes: number, now = performance.now()) {
		const last = this.samples.at(-1);
		if (!last || bytes < last.bytes || now < last.time) this.reset(bytes, now);
		// Keep the initial baseline separate. Later measurements share one
		// 100 ms bucket, bounding the 30-second window to at most 302 points.
		else if (this.samples.length > 1 && Math.floor(now / 100) === Math.floor(last.time / 100)) {
			last.bytes = bytes;
			last.time = now;
		}
		else this.samples.push({ time: now, bytes });
		this.trim(now);
	}

	private trim(now: number) {
		// Retain one baseline at or before the cut so every acknowledgement
		// inside the period counts, including the first one after a long gap.
		const cut = now - TransferRate.period;
		while (this.samples.length > 1 && this.samples[1].time <= cut) this.samples.shift();
	}

	estimate(total: number, now = performance.now()) {
		this.trim(now);
		const first = this.samples[0], last = this.samples.at(-1);
		const unavailable = { rateMbps: null, etaSeconds: null };
		if (!first || !last || last.bytes <= first.bytes || last.bytes >= total) return unavailable;
		const elapsed = Math.min(TransferRate.period, now - first.time);
		if (elapsed < 500) return unavailable;
		const rateMbps = (last.bytes - first.bytes) * 8 / elapsed / 1000;
		return { rateMbps, etaSeconds: (total - last.bytes) * 8 / (rateMbps * 1_000_000) };
	}
}
