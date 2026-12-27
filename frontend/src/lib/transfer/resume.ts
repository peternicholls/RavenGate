import type { Manifest } from './types';
import { RangeSet, type Range } from './ranges';

export type ResumeKind = 'acknowledged' | 'committed';
export type FileRanges = Map<string, Range[]>;
const MAX_PARTS = 4096;
const MAX_RANGES = 16_384;
const MAX_PART_BYTES = 64 * 1024;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const encoder = new TextEncoder();

export async function manifestIdentity(manifest: Manifest): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(manifest)));
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Batch sparse maps without exceeding a bounded control frame. */
export function resumeParts(manifest: Manifest, id: string, ranges: FileRanges, kind: ResumeKind): object[] {
	const entries: object[] = [];
	let count = 0;
	for (const file of manifest.files) {
		const list = ranges.get(file.file_id) ?? [];
		count += list.length;
		if (count > MAX_RANGES) throw new Error('The recovery map is too fragmented.');
		if (!list.length) entries.push({ file_id: file.file_id, [kind]: [] });
		for (let at = 0; at < list.length; at += 256)
			entries.push({ file_id: file.file_id, [kind]: list.slice(at, at + 256) });
	}
	const batches: object[][] = [];
	let batch: object[] = [];
	for (const entry of entries) {
		const candidate = [...batch, entry];
		// Reserve room for the fixed envelope fields and part counters.
		if (encoder.encode(JSON.stringify(candidate)).length > MAX_PART_BYTES - 1024) {
			if (!batch.length) throw new Error('The recovery map is too large.');
			batches.push(batch); batch = [entry];
		} else batch = candidate;
	}
	if (batch.length) batches.push(batch);
	if (!batches.length || batches.length > MAX_PARTS) throw new Error('The recovery map is too large.');
	return batches.map((files, part) => ({ manifest_id: id, transfer_id: manifest.msg_id, part, parts: batches.length, files }));
}

/** The ordered channel must deliver all parts in order before a map is used. */
export class ResumeAssembler {
	private next = 0;
	private parts = 0;
	private bytes = 0;
	private count = 0;
	private lastFile = 0;
	private readonly maps: FileRanges = new Map();

	constructor(private readonly manifest: Manifest, private readonly id: string, private readonly kind: ResumeKind) {}

	push(value: Record<string, unknown>): FileRanges | null {
		const bad = (): never => { throw new Error('The peer sent an invalid recovery map.'); };
		if (value.manifest_id !== this.id || value.transfer_id !== this.manifest.msg_id ||
			!Number.isSafeInteger(value.part) || value.part !== this.next ||
			!Number.isSafeInteger(value.parts) || (value.parts as number) < 1 || (value.parts as number) > MAX_PARTS ||
			(this.next && value.parts !== this.parts) || !Array.isArray(value.files) || !value.files.length) return bad();
		this.parts = value.parts as number;
		if (this.next >= this.parts) return bad();
		this.bytes += encoder.encode(JSON.stringify(value)).length;
		if (this.bytes > MAX_TOTAL_BYTES) return bad();
		for (const item of value.files) {
			if (!item || typeof item !== 'object' || Array.isArray(item)) return bad();
			const entry = item as Record<string, unknown>;
			if (typeof entry.file_id !== 'string' || !/^[1-9]\d{0,3}$/.test(entry.file_id) ||
				!Array.isArray(entry[this.kind])) return bad();
			const fileIndex = Number(entry.file_id);
			const file = this.manifest.files[fileIndex - 1];
			if (!file || file.file_id !== entry.file_id || fileIndex < this.lastFile) return bad();
			const list = entry[this.kind] as unknown[];
			let prior = this.maps.get(file.file_id);
			if (prior && !list.length) return bad();
			if (!prior) { prior = []; this.maps.set(file.file_id, prior); }
			this.lastFile = fileIndex;
			for (const range of list) {
				if (!Array.isArray(range) || range.length !== 2 || !Number.isSafeInteger(range[0]) ||
					!Number.isSafeInteger(range[1]) || range[0] < 0 || range[1] < range[0] ||
					range[1] >= file.chunk_count || (prior.length && range[0] <= prior[prior.length - 1][1])) return bad();
				if (++this.count > MAX_RANGES) return bad();
				prior.push([range[0], range[1]]);
			}
		}
		this.next++;
		if (this.next < this.parts) return null;
		if (this.maps.size !== this.manifest.files.length) return bad();
		const result: FileRanges = new Map();
		for (const [file, list] of this.maps) {
			const set = new RangeSet();
			for (const [a, b] of list) set.addRange(a, b);
			result.set(file, set.list());
		}
		return result;
	}
}
