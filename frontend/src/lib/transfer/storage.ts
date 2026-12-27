import {
	clearTransferManifest, digestBytes, loadTransferManifest, makeTransfer, manifestDigest, putTransfer,
	readChunks, readTransfer, recoveryKey, removeChunks, removeTransfer,
	type RecoveryBinding, type StoredChunk, type StoredFile, type StoredTransfer
} from './checkpoint';
import { hashBlob } from './hash';
import { chunkLength, safeName, validateManifest } from './manifest';
import { RangeSet, type Range } from './ranges';
import type { CheckProgress, Manifest, ManifestFile, TransferOutput } from './types';

const MIB = 1024 * 1024;
const FIRST_BATCH_BYTES = 16 * MIB;
// At most 65,536 digests are retained while a writer is open.
const MAX_PENDING_CHUNKS = 65_536;
const METADATA_PAGE = 256;
const MAX_CHUNKS = 1_048_576;
const MARKER_TEXT = 'RavenGate transfer incomplete. Do not use files in this folder until RavenGate confirms completion.\n';
type PermissionHandle = FileSystemDirectoryHandle & {
	queryPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
	requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
};
type ExclusiveOptions = FileSystemCreateWritableOptions & { mode: 'exclusive' };
type Stream = { writer: FileSystemWritableFileStream; pending: StoredChunk[]; bytes: number };

/** Grow the checkpoint batch after the first close, with bounded metadata. */
export function checkpointTarget(fileSize: number, chunkSize: number, closedBatches: number): number {
	if (!Number.isSafeInteger(fileSize) || fileSize < 0 || !Number.isSafeInteger(chunkSize) || chunkSize < 1 ||
		!Number.isSafeInteger(closedBatches) || closedBatches < 0) throw new Error('Invalid checkpoint size.');
	if (!closedBatches) return Math.min(FIRST_BATCH_BYTES, MAX_PENDING_CHUNKS * chunkSize);
	const desired = Math.max(FIRST_BATCH_BYTES, Math.ceil(fileSize / 16 / MIB) * MIB);
	return Math.min(desired, MAX_PENDING_CHUNKS * chunkSize);
}

function missing(error: unknown): boolean {
	return error instanceof Error && error.name === 'NotFoundError';
}
async function permission(handle: PermissionHandle, request: boolean): Promise<boolean> {
	try {
		if (!handle.queryPermission) return true; // OPFS handles do not expose permission methods.
		if (await handle.queryPermission({ mode: 'readwrite' }) === 'granted') return true;
		return request && !!handle.requestPermission && await handle.requestPermission({ mode: 'readwrite' }) === 'granted';
	} catch { return false; }
}
async function acquire(key: string): Promise<() => void> {
	if (typeof navigator === 'undefined' || !navigator.locks) throw new Error('This browser cannot protect the output from another tab.');
	return new Promise((resolve, reject) => {
		let release!: () => void;
		const held = new Promise<void>((done) => { release = done; });
		void navigator.locks.request('ravengate-output:' + key, { mode: 'exclusive', ifAvailable: true }, async (lock) => {
			if (!lock) { reject(new Error('Another tab is writing this transfer.')); return; }
			resolve(release);
			await held;
		}).catch(reject);
	});
}
async function fileIfPresent(directory: FileSystemDirectoryHandle, name: string): Promise<FileSystemFileHandle | null> {
	try { return await directory.getFileHandle(name); }
	catch (error) { if (missing(error)) return null; throw error; }
}
async function directoryIfPresent(directory: FileSystemDirectoryHandle, name: string): Promise<FileSystemDirectoryHandle | null> {
	try { return await directory.getDirectoryHandle(name); }
	catch (error) { if (missing(error)) return null; throw error; }
}
function validateOutputFile(manifest: Manifest, file: ManifestFile): ManifestFile {
	const found = manifest.files.find((candidate) => candidate.file_id === file.file_id);
	if (!found || JSON.stringify(found) !== JSON.stringify(file) || !safeName(file.name)) throw new Error('Invalid local output file.');
	return found;
}
function checkChunk(file: ManifestFile, index: number, offset: number, length: number): void {
	if (!Number.isSafeInteger(index) || index < 0 || index >= file.chunk_count ||
		offset !== index * file.chunk_size || length !== chunkLength(file, index)) throw new Error('Invalid local file range.');
}
function checkCapacity(manifest: Manifest): void {
	if (manifest.files.reduce((count, f) => count + f.chunk_count, 0) > MAX_CHUNKS)
		throw new Error('This transfer has too many chunks for durable recovery. Use a larger chunk size or split the transfer.');
}

/** Request permission only from an explicit user gesture. */
export async function requestRecoveryPermission(binding: RecoveryBinding): Promise<boolean> {
	try {
		const record = await readTransfer(await recoveryKey(binding, 'receiver'));
		return !!record?.directory && await permission(record.directory, true);
	} catch { return false; }
}

/**
 * Writes to a new, uniquely named folder inside a user-selected directory.
 * Only closed writes are checkpointed. A Web Lock protects every write and
 * checkpoint. Local metadata contains handles, hashes and ranges, never bytes.
 */
export class DurableOutput implements TransferOutput {
	readonly warnings: string[] = [];
	persistent = true;
	private readonly streams = new Map<string, Stream>();
	private readonly digests = new Map<string, Map<number, string>>();
	private readonly committed = new Map<string, RangeSet>();
	private queue: Promise<unknown> = Promise.resolve();
	private readonly closedBatches = new Map<string, number>();
	private closed = false;
	private readonly abort = new AbortController();

	private constructor(private record: StoredTransfer, private readonly unlock: () => void) {}

	get manifest(): Manifest { return this.record.manifest; }
	get folderName(): string { return this.record.folderName!; }

	static async find(binding: RecoveryBinding): Promise<Manifest | null> {
		return loadTransferManifest(binding, 'receiver');
	}

	static async create(directory: FileSystemDirectoryHandle, manifest: Manifest, binding: RecoveryBinding): Promise<DurableOutput> {
		return this.initialise(directory, manifest, binding, false);
	}

	/** Explicitly abandon recovery metadata. Existing files are never removed or overwritten. */
	static async restart(directory: FileSystemDirectoryHandle, manifest: Manifest, binding: RecoveryBinding): Promise<DurableOutput> {
		return this.initialise(directory, manifest, binding, true);
	}

	private static async initialise(directory: FileSystemDirectoryHandle, manifest: Manifest, binding: RecoveryBinding, restart: boolean): Promise<DurableOutput> {
		manifest = validateManifest(manifest);
		checkCapacity(manifest);
		if (!await permission(directory, false)) throw new Error('The destination permission was not granted.');
		const key = await recoveryKey(binding, 'receiver');
		const unlock = await acquire(key);
		try {
			let old: StoredTransfer | null = null;
			let persistent = true;
			try { old = await readTransfer(key); } catch { persistent = false; }
			if (old?.folder && !restart) throw new Error('This share already has a local recovery folder. Resume it or start again first.');
			const folderName = 'RavenGate-' + crypto.randomUUID();
			if (await directoryIfPresent(directory, folderName)) throw new Error('The destination already exists. Choose it again.');
			const folder = await directory.getDirectoryHandle(folderName, { create: true });
			const markerName = 'INCOMPLETE - DO NOT USE - ' + crypto.randomUUID() + '.txt';
			if (await fileIfPresent(folder, markerName)) throw new Error('The destination already exists.');
			const marker = await folder.getFileHandle(markerName, { create: true });
			const markerWriter = await marker.createWritable({ keepExistingData: false, mode: 'exclusive' } as ExclusiveOptions);
			try { await markerWriter.write(MARKER_TEXT); await markerWriter.close(); }
			catch (error) { await markerWriter.abort().catch(() => {}); throw error; }
			const record = await makeTransfer(key, manifest);
			Object.assign(record, { directory, folder, folderName, markerName, marker, files: [] });
			const output = new DurableOutput(record, unlock);
			if (persistent) {
				try {
					if (restart) await removeTransfer(key);
					await putTransfer(record);
				} catch { persistent = false; }
			}
			if (!persistent) {
				output.persistent = false;
				output.warnings.push('Recovery storage is unavailable. Keep this page open until the transfer finishes.');
			}
			return output;
		} catch (error) { unlock(); throw error; }
	}

	/** Reopen only the same directory and validate every advertised chunk. */
	static async restore(manifest: Manifest, binding: RecoveryBinding): Promise<DurableOutput | null> {
		let unlock: (() => void) | undefined;
		try {
			const valid = validateManifest(manifest);
			checkCapacity(valid);
			const key = await recoveryKey(binding, 'receiver');
			unlock = await acquire(key);
			const row = await readTransfer(key);
			if (!row?.directory || !row.folder || !row.folderName || !Array.isArray(row.files) ||
				row.files.length > valid.files.length ||
				row.manifestHash !== await manifestDigest(valid) ||
				!/^RavenGate-[0-9a-f-]{36}$/i.test(row.folderName) ||
				!await permission(row.directory, false)) throw new Error('Recovery data is unavailable.');
			const folder = await directoryIfPresent(row.directory, row.folderName);
			if (!folder || !await folder.isSameEntry(row.folder)) throw new Error('The recovery folder has changed.');
			const output = new DurableOutput(row, unlock);
			await output.validateSavedFiles();
			return output;
		} catch {
			unlock?.();
			return null;
		}
	}

	private serial<T>(fn: () => Promise<T>): Promise<T> {
		const next = this.queue.then(fn);
		this.queue = next.catch(() => {});
		return next;
	}
	private live(): void {
		if (this.closed || this.abort.signal.aborted) throw new Error('The local output is closed.');
	}
	private entry(id: string): StoredFile | undefined { return this.record.files!.find((f) => f.id === id); }
	private hashes(id: string): Map<number, string> {
		let map = this.digests.get(id);
		if (!map) { map = new Map(); this.digests.set(id, map); }
		return map;
	}
	private rangesFor(id: string): RangeSet {
		let ranges = this.committed.get(id);
		if (!ranges) { ranges = new RangeSet(); this.committed.set(id, ranges); }
		return ranges;
	}
	ranges(fileId: string): Range[] { return this.rangesFor(fileId).list(); }

	private async save(chunks: StoredChunk[] = []): Promise<void> {
		if (!this.persistent) return;
		try {
			if (!chunks.length) await putTransfer(this.record);
			for (let i = 0; i < chunks.length; i += METADATA_PAGE) {
				// The file has already been closed. A crash between transactions
				// advertises only the metadata pages committed so far.
				await putTransfer(this.record, chunks.slice(i, i + METADATA_PAGE));
			}
		} catch {
			this.persistent = false;
			this.warnings.push('Recovery storage is unavailable. Keep this page open until the transfer finishes.');
		}
	}
	private async ensureEntry(file: ManifestFile): Promise<StoredFile> {
		const found = this.entry(file.file_id);
		if (found) return found;
		const name = '.rg-' + crypto.randomUUID() + '.partial';
		if (await fileIfPresent(this.record.folder!, name)) throw new Error('The output file already exists.');
		const partial = await this.record.folder!.getFileHandle(name, { create: true });
		const initial = await partial.getFile();
		const entry: StoredFile = { id: file.file_id, partialName: name, partial, finished: false,
			modified: initial.lastModified, size: initial.size };
		this.record.files!.push(entry);
		await this.save();
		return entry;
	}
	private async stream(file: ManifestFile): Promise<Stream> {
		let stream = this.streams.get(file.file_id);
		if (stream) return stream;
		// Bound pending metadata even if callers interleave multiple files.
		if (this.streams.size) await this.flush();
		const entry = await this.ensureEntry(file);
		if (entry.finished) throw new Error('This file is already complete.');
		const actual = await fileIfPresent(this.record.folder!, entry.partialName);
		if (!actual || !await actual.isSameEntry(entry.partial)) throw new Error('The partial output has changed.');
		const snapshot = await actual.getFile();
		if (snapshot.lastModified !== entry.modified || snapshot.size !== entry.size)
			throw new Error('The partial output changed outside RavenGate. Start this file again.');
		const writer = await entry.partial.createWritable({ keepExistingData: true, mode: 'exclusive' } as ExclusiveOptions);
		stream = { writer, pending: [], bytes: 0 };
		this.streams.set(file.file_id, stream);
		return stream;
	}

	async write(input: ManifestFile, index: number, offset: number, data: Uint8Array<ArrayBuffer>): Promise<void> {
		return this.serial(async () => {
			this.live();
			const file = validateOutputFile(this.record.manifest, input);
			checkChunk(file, index, offset, data.length);
			const hash = await digestBytes(data);
			if (this.rangesFor(file.file_id).has(index)) {
				if (!await this.matches(file, index, offset, data)) throw new Error('A repeated file chunk differed.');
				return;
			}
			const hashes = this.hashes(file.file_id);
			if (hashes.has(index)) {
				if (hashes.get(index) !== hash) throw new Error('A repeated file chunk differed.');
				return;
			}
			const stream = await this.stream(file);
			await stream.writer.write({ type: 'write', position: offset, data });
			hashes.set(index, hash);
			stream.pending.push({ key: this.record.key, file: file.file_id, index, digest: hash });
			stream.bytes += data.length;
			const target = checkpointTarget(file.size, file.chunk_size, this.closedBatches.get(file.file_id) ?? 0);
			if (stream.bytes >= target || stream.pending.length >= MAX_PENDING_CHUNKS) await this.flush();
		});
	}

	async matches(input: ManifestFile, index: number, offset: number, data: Uint8Array<ArrayBuffer>): Promise<boolean> {
		const file = validateOutputFile(this.record.manifest, input);
		checkChunk(file, index, offset, data.length);
		const expected = this.hashes(file.file_id).get(index);
		if (expected) return expected === await digestBytes(data);
		const entry = this.entry(file.file_id);
		if (!entry || !this.rangesFor(file.file_id).has(index)) return false;
		const actual = await (entry.finished ? entry.final! : entry.partial).getFile();
		const bytes = new Uint8Array(await actual.slice(offset, offset + data.length).arrayBuffer());
		return bytes.length === data.length && await digestBytes(bytes) === await digestBytes(data);
	}

	private async flush(): Promise<void> {
		for (const [id, stream] of this.streams) {
			const entry = this.entry(id)!;
			const before = await entry.partial.getFile();
			if (before.lastModified !== entry.modified || before.size !== entry.size) {
				await stream.writer.abort().catch(() => {});
				this.streams.delete(id);
				throw new Error('The partial output changed outside RavenGate. Start this file again.');
			}
			await stream.writer.close(); // Browser may stage writes until close.
			this.streams.delete(id);
			const file = await entry.partial.getFile();
			entry.modified = file.lastModified;
			entry.size = file.size;
			await this.save(stream.pending); // Never advertise a range before the close above.
			if (stream.pending.length) this.closedBatches.set(id, (this.closedBatches.get(id) ?? 0) + 1);
			for (const chunk of stream.pending) {
				this.rangesFor(id).add(chunk.index);
				this.hashes(id).delete(chunk.index);
			}
		}
	}
	async checkpoint(): Promise<void> { return this.serial(async () => { this.live(); await this.flush(); }); }

	async read(input: ManifestFile): Promise<File> {
		return this.serial(async () => {
			this.live();
			const file = validateOutputFile(this.record.manifest, input);
			await this.flush();
			const entry = await this.ensureEntry(file);
			return (entry.finished ? entry.final! : entry.partial).getFile();
		});
	}
	private async parentFor(name: string, create = true): Promise<{ parent: FileSystemDirectoryHandle; leaf: string }> {
		if (!safeName(name)) throw new Error('Invalid output name.');
		const parts = name.split('/');
		const leaf = parts.pop()!;
		let parent = this.record.folder!;
		for (const part of parts) parent = await parent.getDirectoryHandle(part, { create });
		return { parent, leaf };
	}
	/**
	 * Promote a verified partial. Native folders may lack rename support.
	 * The fallback writes through a staged stream and checks the destination
	 * again before close. A browser cannot atomically create a named file
	 * exclusively on every filesystem.
	 */
	async finish(input: ManifestFile, report?: CheckProgress): Promise<void> {
		return this.serial(async () => {
			this.live();
			const file = validateOutputFile(this.record.manifest, input);
			await this.flush();
			const entry = await this.ensureEntry(file);
			if (entry.finished) return;
			if (!this.rangesFor(file.file_id).covers(file.chunk_count)) throw new Error('The local file is incomplete.');
			const source = await entry.partial.getFile();
			if (source.size !== file.size || await hashBlob(source, this.abort.signal, (bytes) => report?.('partial', bytes)) !== file.sha256)
				throw new Error('The local file failed its integrity check.');
			const { parent, leaf } = await this.parentFor(file.name);
			if (await fileIfPresent(parent, leaf)) throw new Error('A file with this name already exists in the destination. Choose a new destination.');
			this.live();

			// OPFS supports moving a closed file. User-selected folders do not
			// consistently support move, so only use it for a private filesystem.
			const movable = entry.partial as FileSystemFileHandle & {
				move?: (directory: FileSystemDirectoryHandle, name: string) => Promise<void>
			};
			let privateFolder = false;
			try {
				const root = await navigator.storage.getDirectory();
				privateFolder = !!await root.resolve(this.record.folder!);
			} catch { /* The selected directory is outside the private filesystem. */ }
			if (privateFolder && typeof movable.move === 'function') {
				entry.promoting = 'move';
				await this.save();
				try {
					if (await fileIfPresent(parent, leaf)) throw new Error('The destination already exists.');
					this.live();
					await movable.move(parent, leaf);
					const final = await fileIfPresent(parent, leaf);
					if (!final) throw new Error('The completed file could not be located.');
					entry.final = final;
					const actual = await final.getFile();
					if (actual.size !== file.size || await hashBlob(actual, this.abort.signal, (bytes) => report?.('saved', bytes)) !== file.sha256)
						throw new Error('The completed local file failed its integrity check.');
					entry.finished = true;
					delete entry.promoting;
					await this.save();
					await this.clearMarkerIfComplete();
					return;
				} catch (error) {
					// Only fall back when the original still exists unchanged and
					// the destination remains absent. A successful or ambiguous
					// move is recovered by validation on the next visit.
					const original = await fileIfPresent(this.record.folder!, entry.partialName);
					const target = await fileIfPresent(parent, leaf);
					if (!original || target || !await original.isSameEntry(entry.partial)) throw error;
					const current = await original.getFile();
					if (current.lastModified !== entry.modified || current.size !== entry.size) throw error;
					delete entry.promoting;
					await this.save();
					if (!(error instanceof DOMException) ||
						!['NotSupportedError', 'InvalidModificationError', 'NotAllowedError'].includes(error.name)) throw error;
				}
			}

			entry.promoting = 'copy';
			await this.save();
			if (await fileIfPresent(parent, leaf)) throw new Error('The destination already exists.');
			const final = await parent.getFileHandle(leaf, { create: true });
			entry.final = final;
			const initial = await final.getFile();
			// A nonempty target may have been created after the earlier check.
			if (initial.size !== 0) throw new Error('The destination changed. Choose a new destination.');
			entry.finalModified = initial.lastModified;
			await this.save();
			let writer: FileSystemWritableFileStream | undefined;
			try {
				this.live();
				writer = await final.createWritable({ keepExistingData: false, mode: 'exclusive' } as ExclusiveOptions);
				for (let offset = 0; offset < source.size; offset += 4 * 1024 * 1024) {
					this.live();
					await writer.write(await source.slice(offset, offset + 4 * 1024 * 1024).arrayBuffer());
					report?.('saving', Math.min(source.size, offset + 4 * 1024 * 1024));
				}
				this.live();
				const target = await fileIfPresent(parent, leaf);
				if (!target || !await target.isSameEntry(final)) throw new Error('The destination changed.');
				const beforeClose = await target.getFile();
				if (beforeClose.size !== 0 || beforeClose.lastModified !== entry.finalModified)
					throw new Error('The destination changed.');
				await writer.close();
				writer = undefined;
				const copied = await final.getFile();
				if (copied.size !== file.size || await hashBlob(copied, this.abort.signal, (bytes) => report?.('saved', bytes)) !== file.sha256)
					throw new Error('The completed local file failed its integrity check.');
				entry.finished = true;
				delete entry.promoting;
				await this.save();
				await this.clearMarkerIfComplete();
			} catch (error) {
				await writer?.abort().catch(() => {});
				await this.cleanOwnedTarget(entry, parent, leaf);
				throw error;
			}
			await this.cleanPartial(entry);
		});
	}

	/** Leave the warning in place until every output has passed verification. */
	private async clearMarkerIfComplete(): Promise<void> {
		if (!this.record.manifest.files.every((file) => this.entry(file.file_id)?.finished)) return;
		const { folder, markerName, marker } = this.record;
		if (!folder || !markerName || !marker || !/^INCOMPLETE - DO NOT USE - [0-9a-f-]{36}\.txt$/i.test(markerName)) return;
		try {
			const current = await fileIfPresent(folder, markerName);
			if (!current || !await current.isSameEntry(marker)) return;
			const file = await current.getFile();
			if (file.size !== new TextEncoder().encode(MARKER_TEXT).length || await file.text() !== MARKER_TEXT) return;
			await folder.removeEntry(markerName);
			delete this.record.markerName;
			delete this.record.marker;
			await this.save();
		} catch { /* Leave a changed or inaccessible marker in place. */ }
	}

	/** Remove only the unchanged empty placeholder. Unknown content stays marked incomplete. */
	private async cleanOwnedTarget(entry: StoredFile, parent: FileSystemDirectoryHandle, leaf: string): Promise<void> {
		if (!entry.final || entry.finalModified === undefined) return;
		try {
			const current = await fileIfPresent(parent, leaf);
			if (!current || !await current.isSameEntry(entry.final)) return;
			const file = await current.getFile();
			const unchangedPlaceholder = file.size === 0 && file.lastModified === entry.finalModified;
			if (!unchangedPlaceholder) return;
			await parent.removeEntry(leaf);
			delete entry.final;
			delete entry.finalModified;
			delete entry.promoting;
			await this.save();
		} catch { /* Leave an uncertain file for the user to inspect. */ }
	}

	private async cleanPartial(entry: StoredFile): Promise<void> {
		const partial = await fileIfPresent(this.record.folder!, entry.partialName).catch(() => null);
		if (partial && await partial.isSameEntry(entry.partial)) {
			const snapshot = await partial.getFile().catch(() => null);
			if (snapshot && snapshot.lastModified === entry.modified && snapshot.size === entry.size)
				await this.record.folder!.removeEntry(entry.partialName).catch(() => {});
		}
	}

	private async validateSavedFiles(): Promise<void> {
		const ids = new Set<string>();
		for (const entry of this.record.files!) {
			const file = this.record.manifest.files.find((f) => f.file_id === entry.id);
			if (!file || ids.has(entry.id) || !/^\.rg-[0-9a-f-]{36}\.partial$/i.test(entry.partialName)) throw new Error('Invalid saved output.');
			ids.add(entry.id);
			if (entry.promoting && !entry.finished) {
				// A page can close between promotion and its metadata commit.
				const { parent, leaf } = await this.parentFor(file.name, false);
				const final = await fileIfPresent(parent, leaf);
				if (final) {
					if (entry.final && !await final.isSameEntry(entry.final)) throw new Error('The output changed.');
					const actual = await final.getFile();
					if (actual.size === file.size && await hashBlob(actual, this.abort.signal) === file.sha256) {
						entry.final = final;
						entry.finished = true;
						delete entry.promoting;
					} else if (entry.promoting === 'copy' && entry.final &&
						actual.size === 0 && actual.lastModified === entry.finalModified) {
						await this.cleanOwnedTarget(entry, parent, leaf);
						if (await fileIfPresent(parent, leaf)) throw new Error('An unfinished output changed.');
					} else throw new Error('An unfinished output changed.');
				} else {
					delete entry.final;
					delete entry.finalModified;
					delete entry.promoting;
				}
			}
			if (entry.finished) {
				const { parent, leaf } = await this.parentFor(file.name, false);
				const final = await fileIfPresent(parent, leaf);
				if (!entry.final || !final || !await final.isSameEntry(entry.final)) throw new Error('The verified output changed.');
				const actual = await final.getFile();
				if (actual.size !== file.size || await hashBlob(actual, this.abort.signal) !== file.sha256) throw new Error('The verified output changed.');
				if (file.chunk_count) this.rangesFor(file.file_id).addRange(0, file.chunk_count - 1);
				continue;
			}
			const partial = await fileIfPresent(this.record.folder!, entry.partialName);
			let trusted = !!partial && await partial.isSameEntry(entry.partial);
			const actual = trusted ? await partial!.getFile() : null;
			if (actual && actual.size > file.size) trusted = false;
			let cursor = -1, count = 0;
			while (trusted && actual) {
				const chunks = await readChunks(this.record.key, file.file_id, cursor);
				if (!chunks.length) break;
				for (const chunk of chunks) {
					if (chunk.key !== this.record.key || chunk.file !== file.file_id ||
						!Number.isSafeInteger(chunk.index) || chunk.index <= cursor || chunk.index >= file.chunk_count ||
						typeof chunk.digest !== 'string' || !/^[0-9a-f]{64}$/.test(chunk.digest) || ++count > MAX_CHUNKS) {
						trusted = false; break;
					}
					cursor = chunk.index;
					const offset = chunk.index * file.chunk_size, length = chunkLength(file, chunk.index);
					if (offset + length > actual.size ||
						await digestBytes(new Uint8Array(await actual.slice(offset, offset + length).arrayBuffer())) !== chunk.digest) {
						trusted = false; break;
					}
					this.rangesFor(file.file_id).add(chunk.index);
					if (this.rangesFor(file.file_id).list().length > 4096) { trusted = false; break; }
				}
				if (chunks.length < 256) break;
			}
			if (trusted && actual) {
				// A close may have succeeded before its metadata transaction. Preserve
				// the changed file and copy only verified ranges to a fresh partial.
				if (actual.lastModified !== entry.modified || actual.size !== entry.size) {
					await this.isolateChanged(entry, file, actual);
				} else {
					entry.modified = actual.lastModified;
					entry.size = actual.size;
				}
			}
			if (!trusted) {
				// Never overwrite or delete an output whose identity/content cannot be validated.
				this.digests.delete(file.file_id);
				this.committed.delete(file.file_id);
				this.record.files = this.record.files!.filter((f) => f.id !== file.file_id);
				await removeChunks(this.record.key, file.file_id);
				this.warnings.push('A partial file changed or disappeared. That file will restart from the beginning.');
			}
		}
		await this.save();
		await this.clearMarkerIfComplete();
	}

	/** Copy verified ranges to a new partial without changing an externally modified file. */
	private async isolateChanged(entry: StoredFile, file: ManifestFile, actual: File): Promise<void> {
		const name = '.rg-' + crypto.randomUUID() + '.partial';
		if (await fileIfPresent(this.record.folder!, name)) throw new Error('The output file already exists.');
		const handle = await this.record.folder!.getFileHandle(name, { create: true });
		const writer = await handle.createWritable({ keepExistingData: false, mode: 'exclusive' } as ExclusiveOptions);
		try {
			let cursor = -1;
			for (;;) {
				const chunks = await readChunks(this.record.key, file.file_id, cursor);
				if (!chunks.length) break;
				for (const chunk of chunks) {
					const offset = chunk.index * file.chunk_size;
					const bytes = new Uint8Array(await actual.slice(offset, offset + chunkLength(file, chunk.index)).arrayBuffer());
					if (await digestBytes(bytes) !== chunk.digest) throw new Error('The partial output changed again.');
					await writer.write({ type: 'write', position: offset, data: bytes });
					cursor = chunk.index;
				}
				if (chunks.length < 256) break;
			}
			await writer.close();
		} catch (error) {
			await writer.abort().catch(() => {});
			throw error;
		}
		const copied = await handle.getFile();
		entry.partialName = name;
		entry.partial = handle;
		entry.modified = copied.lastModified;
		entry.size = copied.size;
	}

	/** Close and checkpoint while retaining the saved recovery metadata. */
	async release(): Promise<void> {
		if (this.closed) return;
		try { await this.checkpoint(); }
		finally {
			for (const stream of this.streams.values()) await stream.writer.abort().catch(() => {});
			this.streams.clear();
			this.closed = true; this.abort.abort(); this.unlock();
		}
	}
	/** Cancel this transfer. Keep verified files and leave unknown files untouched. */
	async discard(): Promise<void> {
		if (this.closed) return;
		this.abort.abort(); // Interrupt a pending copy or hash before waiting on the queue.
		await this.serial(async () => {
			this.closed = true; this.abort.abort();
			try {
				for (const stream of this.streams.values()) await stream.writer.abort().catch(() => {});
				this.streams.clear();
				for (const entry of this.record.files ?? []) {
					if (entry.finished) continue;
					if (entry.final) {
						const file = this.record.manifest.files.find((f) => f.file_id === entry.id);
						if (file) {
							const location = await this.parentFor(file.name, false).catch(() => null);
							if (location) await this.cleanOwnedTarget(entry, location.parent, location.leaf);
						}
					}
					const actual = await fileIfPresent(this.record.folder!, entry.partialName).catch(() => null);
					if (!actual || !await actual.isSameEntry(entry.partial)) continue;
					const file = await actual.getFile().catch(() => null);
					// A changed file belongs to the user now. Leave it in place.
					if (file && ((entry.modified === undefined && file.size === 0) ||
						(file.lastModified === entry.modified && file.size === entry.size)))
						await this.record.folder!.removeEntry(entry.partialName).catch(() => {});
				}
				await removeTransfer(this.record.key).catch(() => {});
			} finally { this.unlock(); }
		});
	}
}
