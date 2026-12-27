export type Range = [number, number];

/** Sorted disjoint inclusive ranges, compact for ordered transfers. */
export class RangeSet {
	private ranges: Range[] = [];

	has(index: number): boolean {
		return this.ranges.some(([a, b]) => index >= a && index <= b);
	}

	contains(start: number, end: number): boolean {
		return this.ranges.some(([a, b]) => a <= start && b >= end);
	}

	add(index: number): boolean {
		if (!Number.isSafeInteger(index) || index < 0) throw new Error('Invalid chunk index.');
		if (this.has(index)) return false;
		this.addRange(index, index);
		return true;
	}

	addRange(start: number, end: number): void {
		if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start)
			throw new Error('Invalid chunk range.');
		const last = this.ranges.at(-1);
		if (!last) { this.ranges.push([start, end]); return; }
		if (start >= last[0]) {
			if (start <= last[1] + 1) last[1] = Math.max(last[1], end);
			else this.ranges.push([start, end]);
			return;
		}
		const result: Range[] = [];
		let a = start, b = end, inserted = false;
		for (const [x, y] of this.ranges) {
			if (y + 1 < a) result.push([x, y]);
			else if (b + 1 < x) {
				if (!inserted) { result.push([a, b]); inserted = true; }
				result.push([x, y]);
			} else { a = Math.min(a, x); b = Math.max(b, y); }
		}
		if (!inserted) result.push([a, b]);
		this.ranges = result;
	}

	nextMissing(index: number): number {
		const range = this.ranges.find(([a, b]) => a <= index && b >= index);
		return range ? range[1] + 1 : index;
	}

	firstMissing(): number { return this.ranges[0]?.[0] === 0 ? this.ranges[0][1] + 1 : 0; }

	list(): Range[] { return this.ranges.map(([a, b]) => [a, b]); }
	count(): number { return this.ranges.reduce((n, [a, b]) => n + b - a + 1, 0); }
	covers(count: number): boolean { return count === 0 || (this.ranges.length === 1 && this.ranges[0][0] === 0 && this.ranges[0][1] === count - 1); }
}

export function parseAck(value: Record<string, unknown>, count: number): { received: Range[]; missing: number[] } {
	if (!Array.isArray(value.received) || !Array.isArray(value.missing)) throw new Error('Invalid acknowledgement.');
	const received: Range[] = [];
	let previous = -1;
	for (const range of value.received) {
		if (!Array.isArray(range) || range.length !== 2 || !Number.isSafeInteger(range[0]) || !Number.isSafeInteger(range[1]) ||
			range[0] < 0 || range[0] <= previous || range[1] < range[0] || range[1] >= count) throw new Error('Invalid acknowledgement.');
		received.push([range[0], range[1]]);
		previous = range[1];
	}
	const missing: number[] = [];
	previous = -1;
	for (const i of value.missing) {
		if (!Number.isSafeInteger(i) || i < 0 || i >= count || i <= previous ||
			received.some(([a, b]) => i >= a && i <= b)) throw new Error('Invalid acknowledgement.');
		missing.push(i);
		previous = i;
	}
	return { received, missing };
}
