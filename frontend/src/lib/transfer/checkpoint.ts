import { validateManifest } from './manifest';
import type { Manifest } from './types';

/** A local binding derived from the verified account and live share. */
export interface RecoveryBinding { shareId: string; identity: string; peerBinding: string }
export type RecoveryRole = 'sender' | 'receiver';
export interface StoredFile {
	id: string;
	partialName: string;
	partial: FileSystemFileHandle;
	final?: FileSystemFileHandle;
	finalModified?: number;
	promoting?: 'move' | 'copy';
	finished: boolean;
	modified?: number;
	size?: number;
}
export interface StoredTransfer {
	key: string;
	version: 1;
	expires: number;
	manifest: Manifest;
	manifestHash: string;
	directory?: FileSystemDirectoryHandle;
	folder?: FileSystemDirectoryHandle;
	folderName?: string;
	markerName?: string;
	marker?: FileSystemFileHandle;
	files?: StoredFile[];
}
export interface StoredChunk { key: string; file: string; index: number; digest: string }

const DB = 'ravengate-recovery-v1';
const VERSION = 1;
const MAX_AGE = 24 * 60 * 60 * 1000;
const utf8 = new TextEncoder();

export async function digestBytes(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
	const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	return Array.from(hash, (v) => v.toString(16).padStart(2, '0')).join('');
}
export async function manifestDigest(manifest: Manifest): Promise<string> {
	return digestBytes(utf8.encode(JSON.stringify(validateManifest(manifest))));
}
export async function recoveryKey(binding: RecoveryBinding, role: RecoveryRole): Promise<string> {
	if (!binding || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(binding.shareId) ||
		typeof binding.peerBinding !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(binding.peerBinding) ||
		typeof binding.identity !== 'string' || !binding.identity || binding.identity.length > 512 ||
		!['sender', 'receiver'].includes(role)) throw new Error('Invalid recovery identity.');
	// Neither the account identifier nor a credential is stored as a database key.
	return role + ':' + await digestBytes(utf8.encode(binding.identity + '\0' + binding.shareId.toLowerCase() + '\0' + binding.peerBinding.toLowerCase()));
}

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		if (typeof indexedDB === 'undefined') { reject(new Error('Local recovery storage is unavailable.')); return; }
		const request = indexedDB.open(DB, VERSION);
		request.onupgradeneeded = () => {
			const db = request.result;
			db.createObjectStore('transfers', { keyPath: 'key' });
			const chunks = db.createObjectStore('chunks', { keyPath: ['key', 'file', 'index'] });
			chunks.createIndex('transfer', 'key');
			chunks.createIndex('file', ['key', 'file']);
		};
		request.onerror = () => reject(request.error ?? new Error('Local recovery storage is unavailable.'));
		request.onblocked = () => reject(new Error('Local recovery storage is busy.'));
		request.onsuccess = () => {
			const db = request.result;
			db.onversionchange = () => db.close();
			resolve(db);
		};
	});
}
function result<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Local recovery storage failed.'));
	});
}
async function transaction<T>(stores: string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => T | Promise<T>): Promise<T> {
	const db = await open();
	try {
		const tx = db.transaction(stores, mode);
		const complete = new Promise<void>((resolve, reject) => {
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error('Local recovery storage failed.'));
			tx.onabort = () => reject(tx.error ?? new Error('Local recovery storage failed.'));
		});
		try {
			const value = await fn(tx);
			await complete;
			return value;
		} catch (error) {
			try { tx.abort(); } catch { /* It may have completed already. */ }
			await complete.catch(() => {});
			throw error;
		}
	} finally { db.close(); }
}
export async function readTransfer(key: string): Promise<StoredTransfer | null> {
	const row = await transaction(['transfers'], 'readonly', (tx) =>
		result<StoredTransfer | undefined>(tx.objectStore('transfers').get(key)));
	if (!row || row.key !== key || row.version !== 1 || !Number.isSafeInteger(row.expires) ||
		row.expires <= Date.now() || row.expires > Date.now() + MAX_AGE + 60_000 ||
		typeof row.manifestHash !== 'string' || !/^[0-9a-f]{64}$/.test(row.manifestHash)) return null;
	try {
		const manifest = validateManifest(row.manifest);
		if (await manifestDigest(manifest) !== row.manifestHash) return null;
		return { ...row, manifest };
	} catch { return null; }
}
export async function makeTransfer(key: string, manifest: Manifest): Promise<StoredTransfer> {
	const valid = validateManifest(manifest);
	return { key, version: 1, expires: Date.now() + MAX_AGE, manifest: valid, manifestHash: await manifestDigest(valid) };
}
export async function putTransfer(row: StoredTransfer, chunks: StoredChunk[] = []): Promise<void> {
	await transaction(['transfers', 'chunks'], 'readwrite', (tx) => {
		tx.objectStore('transfers').put(row);
		const store = tx.objectStore('chunks');
		for (const chunk of chunks) store.put(chunk);
	});
}
/** Read bounded pages so a large transfer never loads all chunk hashes at once. */
export async function readChunks(key: string, file: string, after = -1, limit = 256): Promise<StoredChunk[]> {
	if (!Number.isSafeInteger(after) || after < -1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 256)
		throw new Error('Invalid checkpoint page.');
	return transaction(['chunks'], 'readonly', (tx) =>
		result<StoredChunk[]>(tx.objectStore('chunks').getAll(
			IDBKeyRange.bound([key, file, after + 1], [key, file, Number.MAX_SAFE_INTEGER]), limit
		)));
}
function removeByIndex(store: IDBObjectStore, index: string, key: IDBValidKey): void {
	const cursor = store.index(index).openKeyCursor(IDBKeyRange.only(key));
	cursor.onsuccess = () => {
		const current = cursor.result;
		if (current) { store.delete(current.primaryKey); current.continue(); }
	};
}
export async function removeChunks(key: string, file: string): Promise<void> {
	await transaction(['chunks'], 'readwrite', (tx) => removeByIndex(tx.objectStore('chunks'), 'file', [key, file]));
}
export async function removeTransfer(key: string): Promise<void> {
	await transaction(['transfers', 'chunks'], 'readwrite', (tx) => {
		tx.objectStore('transfers').delete(key);
		removeByIndex(tx.objectStore('chunks'), 'transfer', key);
	});
}
/** Clear expired records without reading any file contents. */
export async function pruneRecovery(): Promise<void> {
	await transaction(['transfers', 'chunks'], 'readwrite', (tx) => {
		const store = tx.objectStore('transfers');
		const cursor = store.openCursor();
		cursor.onsuccess = () => {
			const current = cursor.result;
			if (!current) return;
			const row = current.value as StoredTransfer;
			if (!Number.isSafeInteger(row.expires) || row.expires <= Date.now()) {
				removeByIndex(tx.objectStore('chunks'), 'transfer', current.primaryKey);
				current.delete();
			}
			current.continue();
		};
	});
}
export async function saveTransferManifest(manifest: Manifest, binding: RecoveryBinding, role: RecoveryRole): Promise<boolean> {
	try {
		const key = await recoveryKey(binding, role);
		const old = await readTransfer(key);
		const row = await makeTransfer(key, manifest);
		// Never replace an active receiver's output metadata with a manifest-only record.
		if (old?.folder && old.manifestHash === row.manifestHash) return true;
		if (old?.folder) return false;
		await putTransfer(row);
		void pruneRecovery().catch(() => {});
		return true;
	} catch { return false; }
}
export async function loadTransferManifest(binding: RecoveryBinding, role: RecoveryRole): Promise<Manifest | null> {
	try {
		void pruneRecovery().catch(() => {});
		return (await readTransfer(await recoveryKey(binding, role)))?.manifest ?? null;
	}
	catch { return null; }
}
export async function clearTransferManifest(binding: RecoveryBinding, role: RecoveryRole): Promise<void> {
	try { await removeTransfer(await recoveryKey(binding, role)); } catch { /* Storage may be unavailable. */ }
}
