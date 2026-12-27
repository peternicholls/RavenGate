import type { Manifest, ManifestFile } from './types';
import { DEFAULT_CHUNK, MAX_CHUNK, MAX_CONTROL, MAX_FILE, MAX_FILES, MIN_CHUNK } from './wire';

const digest = /^[0-9a-f]{64}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

/** Relative paths are metadata only. Never interpret them as native paths. */
export function safeName(name: unknown): name is string {
	if (typeof name !== 'string' || !name || encoder.encode(name).length > 255 ||
		/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u206f\\:<>"|?*]/u.test(name)) return false;
	const parts = name.split('/');
	return parts.length <= 16 && parts.every((part) =>
		!!part && part === part.trim() && part !== '.' && part !== '..' && !/[. ]$/.test(part) && !reserved.test(part));
}

export function validateManifest(value: unknown): Manifest {
	const bad = (): never => { throw new Error('The sender offered an invalid file list.'); };
	if (!value || typeof value !== 'object' || Array.isArray(value)) return bad();
	const m = value as Record<string, unknown>;
	if (m.type !== 'transfer_manifest' || m.version !== 1 || typeof m.msg_id !== 'string' || !uuid.test(m.msg_id) ||
		!Number.isSafeInteger(m.timestamp) || (m.timestamp as number) < 0 || !Array.isArray(m.files) ||
		!m.files.length || m.files.length > MAX_FILES) return bad();
	const names = new Set<string>();
	const directories = new Set<string>();
	const files: ManifestFile[] = [];
	for (const [i, input] of m.files.entries()) {
		if (!input || typeof input !== 'object' || Array.isArray(input)) return bad();
		const f = input as Record<string, unknown>;
		if (f.file_id !== String(i + 1) || !safeName(f.name) || !Number.isSafeInteger(f.size) ||
			(f.size as number) < 0 || (f.size as number) > MAX_FILE ||
			typeof f.sha256 !== 'string' || !digest.test(f.sha256) ||
			!Number.isSafeInteger(f.chunk_size) || (f.chunk_size as number) < MIN_CHUNK || (f.chunk_size as number) > MAX_CHUNK ||
			!Number.isSafeInteger(f.chunk_count) || f.chunk_count !== Math.ceil((f.size as number) / (f.chunk_size as number))) return bad();
		const key = f.name.normalize('NFC').toLocaleLowerCase('en-US');
		if (names.has(key) || directories.has(key)) return bad();
		const parts = key.split('/');
		for (let n = 1; n < parts.length; n++) {
			const directory = parts.slice(0, n).join('/');
			if (names.has(directory)) return bad();
			directories.add(directory);
		}
		names.add(key);
		files.push({ file_id: f.file_id, name: f.name, size: f.size as number, sha256: f.sha256,
			chunk_size: f.chunk_size as number, chunk_count: f.chunk_count as number });
	}
	const result: Manifest = { type: 'transfer_manifest', version: 1, msg_id: m.msg_id, timestamp: m.timestamp as number, files };
	if (encoder.encode(JSON.stringify(result)).length > MAX_CONTROL) return bad();
	return result;
}

export function makeManifest(files: File[], hashes: string[], chunkSize = DEFAULT_CHUNK): Manifest {
	if (files.length !== hashes.length) throw new Error('File hashing did not complete.');
	return validateManifest({
		type: 'transfer_manifest', version: 1, msg_id: crypto.randomUUID(), timestamp: Date.now(),
		files: files.map((file, i) => ({
			file_id: String(i + 1), name: file.webkitRelativePath || file.name, size: file.size,
			sha256: hashes[i], chunk_size: chunkSize, chunk_count: Math.ceil(file.size / chunkSize)
		}))
	});
}

export function chunkLength(file: ManifestFile, index: number): number {
	if (!Number.isSafeInteger(index) || index < 0 || index >= file.chunk_count) throw new Error('Invalid chunk index.');
	return Math.min(file.chunk_size, file.size - index * file.chunk_size);
}

/** Validate names, collisions and encoded size before starting expensive hashing. */
export function preflightFiles(files: File[], chunkSize = DEFAULT_CHUNK): void {
	if (!files.length || files.length > MAX_FILES) throw new Error('Choose between 1 and 1,000 files.');
	makeManifest(files, files.map(() => '0'.repeat(64)), chunkSize);
}
