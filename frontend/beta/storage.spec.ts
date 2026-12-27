import { test, expect, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { DurableOutput } from '../src/lib/transfer/storage';
import type { Manifest } from '../src/lib/transfer/types';
import type { RecoveryBinding } from '../src/lib/transfer/checkpoint';

type StorageModule = typeof import('../src/lib/transfer/storage');
type CheckpointModule = typeof import('../src/lib/transfer/checkpoint');
declare global {
	interface Window {
		storageTest: {
			storage: StorageModule;
			checkpoint: CheckpointModule;
			binding: RecoveryBinding;
			manifest: Manifest;
			bytes: Uint8Array<ArrayBuffer>;
			directory: FileSystemDirectoryHandle;
			output: DurableOutput;
		};
	}
}
let server: ViteDevServer;
let origin: string;

test.beforeAll(async () => {
	server = await createServer({
		configFile: false,
		server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false },
		logLevel: 'error'
	});
	await server.listen();
	const address = server.httpServer?.address();
	if (!address || typeof address === 'string') throw new Error('The local storage test server did not start.');
	origin = 'http://127.0.0.1:' + address.port;
});
test.afterAll(async () => { await server?.close(); });

async function initialise(page: Page) {
	await page.route('**/__storage_test', (route) => route.fulfill({
		contentType: 'text/html', body: '<!doctype html><title>Local storage test</title>'
	}));
	await page.goto(origin + '/__storage_test');
	await page.evaluate(async () => {
		const storagePath: string = '/src/lib/transfer/storage.ts';
		const checkpointPath: string = '/src/lib/transfer/checkpoint.ts';
		const storage = await import(storagePath) as StorageModule;
		const checkpoint = await import(checkpointPath) as CheckpointModule;
		const bytes = new Uint8Array(3 * 65536 + 17);
		for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >>> 8)) & 255;
		const sha256 = await checkpoint.digestBytes(bytes);
		const binding = {
			shareId: '4114a386-4473-47ae-8f76-12f2793ded7c',
			identity: 'synthetic-account',
			peerBinding: '48b02190-6673-4f0c-9d43-46715341d14e'
		};
		const manifest: Manifest = {
			type: 'transfer_manifest', version: 1, msg_id: 'f1bb170b-7606-4b04-85ba-b16556c16b1e', timestamp: 1,
			files: [{ file_id: '1', name: 'Folder/sample.bin', size: bytes.length, sha256, chunk_size: 65536, chunk_count: 4 }]
		};
		const root = await navigator.storage.getDirectory();
		const directory = await root.getDirectoryHandle('test-output', { create: true });
		window.storageTest = { storage, checkpoint, binding, manifest, bytes, directory, output: null as unknown as DurableOutput };
	});
}
async function writeChunk(page: Page, index: number) {
	await page.evaluate(async (i) => {
		const { output, bytes, manifest } = window.storageTest;
		await output.write(manifest.files[0], i, i * 65536, bytes.slice(i * 65536, (i + 1) * 65536));
	}, index);
}

test('only closed and committed ranges survive reload; final output matches', async ({ browser }) => {
	const context = await browser.newContext();
	let page = await context.newPage();
	try {
		await initialise(page);
		await page.evaluate(async () => {
			const t = window.storageTest;
			t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
		});
		await writeChunk(page, 0);
		await page.evaluate(async () => window.storageTest.output.checkpoint());
		await writeChunk(page, 1);
		// Closing a page while its writable is open must not advertise that chunk.
		await page.close();
		page = await context.newPage();
		await initialise(page);
		const first = await page.evaluate(async () => {
			const t = window.storageTest;
			const output = await t.storage.DurableOutput.restore(t.manifest, t.binding);
			if (!output) throw new Error('Restore failed');
			t.output = output;
			return output.ranges('1');
		});
		expect(first).toEqual([[0, 0]]);
		await writeChunk(page, 1);
		// Simulate a failure after disk close and before the metadata commit.
		const persistent = await page.evaluate(async () => {
			const original = IDBObjectStore.prototype.put;
			Object.defineProperty(IDBObjectStore.prototype, 'put', {
				configurable: true, writable: true, value: function(this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
					if (this.name === 'chunks') throw new DOMException('Synthetic quota', 'QuotaExceededError');
					return original.call(this, value, key);
				}
			});
			try { await window.storageTest.output.checkpoint(); }
			finally { IDBObjectStore.prototype.put = original; }
			return window.storageTest.output.persistent;
		});
		expect(persistent).toBe(false);
		await page.close();
		page = await context.newPage();
		await initialise(page);
		const second = await page.evaluate(async () => {
			const t = window.storageTest;
			const output = await t.storage.DurableOutput.restore(t.manifest, t.binding);
			if (!output) throw new Error('Restore failed');
			t.output = output;
			return output.ranges('1');
		});
		expect(second).toEqual([[0, 0]]);
		for (const i of [1, 2, 3]) await writeChunk(page, i);
		const result = await page.evaluate(async () => {
			const t = window.storageTest;
			await t.output.finish(t.manifest.files[0]);
			const file = await t.output.read(t.manifest.files[0]);
			const match = await t.checkpoint.digestBytes(new Uint8Array(await file.arrayBuffer())) === t.manifest.files[0].sha256;
			await t.output.release();
			const restored = await t.storage.DurableOutput.restore(t.manifest, t.binding);
			if (!restored) throw new Error('Finished output could not be restored');
			const ranges = restored.ranges('1');
			await restored.finish(t.manifest.files[0]);
			await restored.discard();
			return { match, ranges };
		});
		expect(result).toEqual({ match: true, ranges: [[0, 3]] });
	} finally { await context.close(); }
});

test('a second writer and a different peer cannot recover the same output', async ({ browser }) => {
	const context = await browser.newContext();
	const a = await context.newPage(), b = await context.newPage();
	try {
		await Promise.all([initialise(a), initialise(b)]);
		await a.evaluate(async () => {
			const t = window.storageTest;
			t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
		});
		await writeChunk(a, 0);
		await a.evaluate(async () => window.storageTest.output.checkpoint());
		const denied = await b.evaluate(async () => {
			const t = window.storageTest;
			const locked = await t.storage.DurableOutput.restore(t.manifest, t.binding);
			const other = await t.storage.DurableOutput.find({ ...t.binding, peerBinding: '5c4ef1f0-1d84-47ed-b7d5-128bcd85334c' });
			return !locked && !other;
		});
		expect(denied).toBe(true);
		await a.evaluate(async () => window.storageTest.output.release());
		const restart = await b.evaluate(async () => {
			const t = window.storageTest;
			const previous = await t.storage.DurableOutput.restore(t.manifest, t.binding);
			if (!previous) throw new Error('Could not restore');
			const oldFolder = previous.folderName;
			await previous.release();
			t.output = await t.storage.DurableOutput.restart(t.directory, t.manifest, t.binding);
			const different = oldFolder !== t.output.folderName;
			await t.directory.getDirectoryHandle(oldFolder);
			await t.output.discard();
			return different;
		});
		expect(restart).toBe(true);
	} finally { await context.close(); }
});

test('changed partial output restarts safely and never deletes the changed file', async ({ page }) => {
	await initialise(page);
	await page.evaluate(async () => {
		const t = window.storageTest;
		t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
	});
	await writeChunk(page, 0);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		await t.output.release();
		const folder = await t.directory.getDirectoryHandle(t.output.folderName);
		let name = '';
		for await (const [key] of folder.entries()) if (key.endsWith('.partial')) name = key;
		if (!name) throw new Error('Missing partial');
		const handle = await folder.getFileHandle(name);
		const writer = await handle.createWritable({ keepExistingData: true });
		await writer.write({ type: 'write', position: 0, data: new Uint8Array([255]) });
		await writer.close();
		const restored = await t.storage.DurableOutput.restore(t.manifest, t.binding);
		if (!restored) throw new Error('Could not restart changed file');
		const answer = { ranges: restored.ranges('1'), warning: restored.warnings.length > 0,
			kept: (await folder.getFileHandle(name)).name === name };
		await restored.discard();
		return answer;
	});
	expect(result).toEqual({ ranges: [], warning: true, kept: true });
});

test('output remains usable for this session when IndexedDB is unavailable', async ({ page }) => {
	await initialise(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
		t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
		const state = { persistent: t.output.persistent, warning: t.output.warnings.length > 0 };
		for (let i = 0; i < 4; i++) {
			await t.output.write(t.manifest.files[0], i, i * 65536, t.bytes.slice(i * 65536, (i + 1) * 65536));
		}
		await t.output.finish(t.manifest.files[0]);
		const file = await t.output.read(t.manifest.files[0]);
		await t.output.discard();
		return { ...state, size: file.size === t.bytes.length };
	});
	expect(result).toEqual({ persistent: false, warning: true, size: true });
});

test('denied permission and a changed manifest fail closed', async ({ page }) => {
	await initialise(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
		await t.output.release();
		const prototype = FileSystemDirectoryHandle.prototype;
		const query = Object.getOwnPropertyDescriptor(prototype, 'queryPermission');
		const request = Object.getOwnPropertyDescriptor(prototype, 'requestPermission');
		Object.defineProperty(prototype, 'queryPermission', { configurable: true, value: async () => 'denied' });
		Object.defineProperty(prototype, 'requestPermission', { configurable: true, value: async () => 'denied' });
		let denied: boolean;
		try {
			denied = !await t.storage.requestRecoveryPermission(t.binding) &&
				!await t.storage.DurableOutput.restore(t.manifest, t.binding);
		} finally {
			if (query) Object.defineProperty(prototype, 'queryPermission', query);
			else Reflect.deleteProperty(prototype, 'queryPermission');
			if (request) Object.defineProperty(prototype, 'requestPermission', request);
			else Reflect.deleteProperty(prototype, 'requestPermission');
		}
		const changed = { ...t.manifest, timestamp: t.manifest.timestamp + 1 };
		const rejected = !await t.storage.DurableOutput.restore(changed, t.binding);
		const original = await t.storage.DurableOutput.restore(t.manifest, t.binding);
		if (!original) throw new Error('The original checkpoint was lost.');
		await original.discard();
		return { denied, rejected };
	});
	expect(result).toEqual({ denied: true, rejected: true });
});

async function fillOutput(page: Page) {
	await page.evaluate(async () => {
		const t = window.storageTest;
		t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
		for (let i = 0; i < 4; i++) {
			await t.output.write(t.manifest.files[0], i, i * 65536, t.bytes.slice(i * 65536, (i + 1) * 65536));
		}
		await t.output.checkpoint();
	});
}

test('fallback promotion removes its unchanged placeholder after cancellation', async ({ page }) => {
	await initialise(page);
	await fillOutput(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		const resolve = FileSystemDirectoryHandle.prototype.resolve;
		const write = FileSystemWritableFileStream.prototype.write;
		Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: async () => null });
		let enter!: () => void, proceed!: () => void;
		const entered = new Promise<void>((done) => { enter = done; });
		const gate = new Promise<void>((done) => { proceed = done; });
		Object.defineProperty(FileSystemWritableFileStream.prototype, 'write', {
			configurable: true, value: async function(this: FileSystemWritableFileStream, data: FileSystemWriteChunkType) {
				await write.call(this, data);
				enter();
				await gate;
			}
		});
		try {
			const finishing = t.output.finish(t.manifest.files[0]).then(() => false, () => true);
			await entered;
			const cancel = t.output.discard();
			proceed();
			const stopped = await finishing;
			await cancel;
			const folder = await t.directory.getDirectoryHandle(t.output.folderName);
			const parent = await folder.getDirectoryHandle('Folder');
			let absent = false;
			try { await parent.getFileHandle('sample.bin'); } catch (e) { absent = e instanceof Error && e.name === 'NotFoundError'; }
			return { stopped, absent };
		} finally {
			Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: resolve });
			Object.defineProperty(FileSystemWritableFileStream.prototype, 'write', { configurable: true, value: write });
		}
	});
	expect(result).toEqual({ stopped: true, absent: true });
});

test('fallback promotion preserves a destination changed during the copy', async ({ page }) => {
	await initialise(page);
	await fillOutput(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		const resolve = FileSystemDirectoryHandle.prototype.resolve;
		const create = FileSystemFileHandle.prototype.createWritable;
		Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: async () => null });
		Object.defineProperty(FileSystemFileHandle.prototype, 'createWritable', {
			configurable: true, value: async function(this: FileSystemFileHandle, options?: FileSystemCreateWritableOptions) {
				if (this.name === 'sample.bin') {
					const external = await create.call(this);
					await external.write('external data');
					await external.close();
				}
				return create.call(this, options);
			}
		});
		try {
			const stopped = await t.output.finish(t.manifest.files[0]).then(() => false, () => true);
			await t.output.discard();
			const folder = await t.directory.getDirectoryHandle(t.output.folderName);
			const parent = await folder.getDirectoryHandle('Folder');
			const preserved = await (await (await parent.getFileHandle('sample.bin')).getFile()).text();
			return { stopped, preserved };
		} finally {
			Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: resolve });
			Object.defineProperty(FileSystemFileHandle.prototype, 'createWritable', { configurable: true, value: create });
		}
	});
	expect(result).toEqual({ stopped: true, preserved: 'external data' });
});

test('a corrupt partial never creates a final file', async ({ page }) => {
	await initialise(page);
	await fillOutput(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		const folder = await t.directory.getDirectoryHandle(t.output.folderName);
		let partial: FileSystemFileHandle | undefined;
		for await (const [name, entry] of folder.entries()) {
			if (name.endsWith('.partial') && entry.kind === 'file') partial = entry;
		}
		if (!partial) throw new Error('Missing partial.');
		const writer = await partial.createWritable();
		await writer.write('corrupt');
		await writer.close();
		const stopped = await t.output.finish(t.manifest.files[0]).then(() => false, () => true);
		let finalAbsent = false;
		try {
			const parent = await folder.getDirectoryHandle('Folder');
			try { await parent.getFileHandle('sample.bin'); }
			catch (error) { finalAbsent = error instanceof Error && error.name === 'NotFoundError'; }
		} catch (error) { finalAbsent = error instanceof Error && error.name === 'NotFoundError'; }
		await t.output.discard();
		return { stopped, finalAbsent, preserved: await (await partial.getFile()).text() };
	});
	expect(result).toEqual({ stopped: true, finalAbsent: true, preserved: 'corrupt' });
});

test('a crash during fallback promotion removes the unchanged placeholder on restore', async ({ browser }) => {
	const context = await browser.newContext();
	let page = await context.newPage();
	try {
		await initialise(page);
		await fillOutput(page);
		const folderName = await page.evaluate(async () => {
			const t = window.storageTest;
			const resolve = FileSystemDirectoryHandle.prototype.resolve;
			const write = FileSystemWritableFileStream.prototype.write;
			Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: async () => null });
			let enter!: () => void;
			const entered = new Promise<void>((done) => { enter = done; });
			Object.defineProperty(FileSystemWritableFileStream.prototype, 'write', {
				configurable: true, value: async function(this: FileSystemWritableFileStream, data: FileSystemWriteChunkType) {
					await write.call(this, data);
					enter();
					await new Promise<void>(() => {});
				}
			});
			void t.output.finish(t.manifest.files[0]).catch(() => {});
			await entered;
			// Keep this page's promotion pending until the browser closes it.
			void resolve;
			return t.output.folderName;
		});
		await page.close();
		page = await context.newPage();
		await initialise(page);
		const result = await page.evaluate(async (name) => {
			const t = window.storageTest;
			const folder = await t.directory.getDirectoryHandle(name);
			const parent = await folder.getDirectoryHandle('Folder');
			const before = await (await parent.getFileHandle('sample.bin')).getFile();
			const restored = await t.storage.DurableOutput.restore(t.manifest, t.binding);
			if (!restored) throw new Error('Promotion could not be recovered.');
			let absent = false;
			try { await parent.getFileHandle('sample.bin'); }
			catch (error) { absent = error instanceof Error && error.name === 'NotFoundError'; }
			const ranges = restored.ranges('1');
			await restored.finish(t.manifest.files[0]);
			const final = await (await parent.getFileHandle('sample.bin')).getFile();
			const matches = await t.checkpoint.digestBytes(new Uint8Array(await final.arrayBuffer())) === t.manifest.files[0].sha256;
			await restored.discard();
			return { emptyBefore: before.size === 0, absent, ranges, matches };
		}, folderName);
		expect(result).toEqual({ emptyBefore: true, absent: true, ranges: [[0, 3]], matches: true });
	} finally { await context.close(); }
});

test('a failed fallback write cleans its unchanged target and leaves the verified partial available', async ({ page }) => {
	await initialise(page);
	await fillOutput(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		const resolve = FileSystemDirectoryHandle.prototype.resolve;
		const write = FileSystemWritableFileStream.prototype.write;
		Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: async () => null });
		Object.defineProperty(FileSystemWritableFileStream.prototype, 'write', {
			configurable: true, value: async () => { throw new DOMException('Permission denied', 'NotAllowedError'); }
		});
		try {
			const stopped = await t.output.finish(t.manifest.files[0]).then(() => false, () => true);
			const folder = await t.directory.getDirectoryHandle(t.output.folderName);
			const parent = await folder.getDirectoryHandle('Folder');
			let absent = false;
			try { await parent.getFileHandle('sample.bin'); }
			catch (error) { absent = error instanceof Error && error.name === 'NotFoundError'; }
			return { stopped, absent, size: (await t.output.read(t.manifest.files[0])).size === t.bytes.length };
		} finally {
			Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: resolve });
			Object.defineProperty(FileSystemWritableFileStream.prototype, 'write', { configurable: true, value: write });
			await t.output.discard();
		}
	});
	expect(result).toEqual({ stopped: true, absent: true, size: true });
});

test('a fallback copy that fails integrity stays marked incomplete and retains its verified source', async ({ page }) => {
	await initialise(page);
	await fillOutput(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		const resolve = FileSystemDirectoryHandle.prototype.resolve;
		const write = FileSystemWritableFileStream.prototype.write;
		Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: async () => null });
		Object.defineProperty(FileSystemWritableFileStream.prototype, 'write', {
			configurable: true, value: async function(this: FileSystemWritableFileStream, data: FileSystemWriteChunkType) {
				if (data instanceof ArrayBuffer) return write.call(this, new Uint8Array(data.byteLength));
				throw new Error('Unexpected write');
			}
		});
		try {
			const stopped = await t.output.finish(t.manifest.files[0]).then(() => false, () => true);
			const folder = await t.directory.getDirectoryHandle(t.output.folderName);
			const parent = await folder.getDirectoryHandle('Folder');
			let marker = false;
			for await (const [name] of folder.entries()) if (name.startsWith('INCOMPLETE - DO NOT USE - ')) marker = true;
			const bad = await (await parent.getFileHandle('sample.bin')).getFile();
			return { stopped, marker, corrupt: bad.size === t.bytes.length,
				size: (await t.output.read(t.manifest.files[0])).size === t.bytes.length };
		} finally {
			Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: resolve });
			Object.defineProperty(FileSystemWritableFileStream.prototype, 'write', { configurable: true, value: write });
			await t.output.discard();
		}
	});
	expect(result).toEqual({ stopped: true, marker: true, corrupt: true, size: true });
});

test('a destination changed immediately after close is preserved and the folder stays incomplete', async ({ page }) => {
	await initialise(page);
	await fillOutput(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		const resolve = FileSystemDirectoryHandle.prototype.resolve;
		const create = FileSystemFileHandle.prototype.createWritable;
		Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: async () => null });
		Object.defineProperty(FileSystemFileHandle.prototype, 'createWritable', {
			configurable: true, value: async function(this: FileSystemFileHandle, options?: FileSystemCreateWritableOptions) {
				const writer = await create.call(this, options);
				if (this.name === 'sample.bin') {
					const close = writer.close.bind(writer);
					const handle = this;
					Object.defineProperty(writer, 'close', { value: async () => {
						await close();
						const external = await create.call(handle);
						await external.write('changed after close');
						await external.close();
					} });
				}
				return writer;
			}
		});
		try {
			const stopped = await t.output.finish(t.manifest.files[0]).then(() => false, () => true);
			await t.output.discard();
			const folder = await t.directory.getDirectoryHandle(t.output.folderName);
			const parent = await folder.getDirectoryHandle('Folder');
			const preserved = await (await (await parent.getFileHandle('sample.bin')).getFile()).text();
			let marker = false;
			for await (const [name] of folder.entries()) if (name.startsWith('INCOMPLETE - DO NOT USE - ')) marker = true;
			return { stopped, preserved, marker };
		} finally {
			Object.defineProperty(FileSystemDirectoryHandle.prototype, 'resolve', { configurable: true, value: resolve });
			Object.defineProperty(FileSystemFileHandle.prototype, 'createWritable', { configurable: true, value: create });
		}
	});
	expect(result).toEqual({ stopped: true, preserved: 'changed after close', marker: true });
});

test('the incomplete marker is removed only after every file verifies', async ({ page }) => {
	await initialise(page);
	const result = await page.evaluate(async () => {
		const t = window.storageTest;
		const first = t.manifest.files[0];
		t.manifest.files.push({ ...first, file_id: '2', name: 'empty.txt', size: 0, chunk_count: 0,
			sha256: await t.checkpoint.digestBytes(new Uint8Array()) });
		t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
		for (let i = 0; i < 4; i++) await t.output.write(first, i, i * 65536, t.bytes.slice(i * 65536, (i + 1) * 65536));
		const folder = await t.directory.getDirectoryHandle(t.output.folderName);
		const markers = async () => {
			let count = 0;
			for await (const [name] of folder.entries()) if (name.startsWith('INCOMPLETE - DO NOT USE - ')) count++;
			return count;
		};
		await t.output.finish(first);
		const between = await markers();
		await t.output.finish(t.manifest.files[1]);
		const after = await markers();
		await t.output.release();
		return { between, after };
	});
	expect(result).toEqual({ between: 1, after: 0 });
});

test('automatic first checkpoint keeps later chunks provisional', async ({ browser }) => {
	const context = await browser.newContext();
	let page = await context.newPage();
	try {
		await initialise(page);
		const first = await page.evaluate(async () => {
			const t = window.storageTest;
			const chunk = 1024 * 1024;
			t.bytes = new Uint8Array(18 * chunk);
			for (let i = 0; i < t.bytes.length; i++) t.bytes[i] = (i * 13 + (i >>> 9)) & 255;
			t.manifest.files[0] = { ...t.manifest.files[0], size: t.bytes.length, chunk_size: chunk,
				chunk_count: 18, sha256: await t.checkpoint.digestBytes(t.bytes) };
			t.output = await t.storage.DurableOutput.create(t.directory, t.manifest, t.binding);
			for (let i = 0; i < 17; i++) await t.output.write(t.manifest.files[0], i, i * chunk, t.bytes.slice(i * chunk, (i + 1) * chunk));
			return t.output.ranges('1');
		});
		expect(first).toEqual([[0, 15]]);
		await page.close();
		page = await context.newPage();
		await initialise(page);
		const recovered = await page.evaluate(async () => {
			const t = window.storageTest, chunk = 1024 * 1024;
			t.bytes = new Uint8Array(18 * chunk);
			for (let i = 0; i < t.bytes.length; i++) t.bytes[i] = (i * 13 + (i >>> 9)) & 255;
			t.manifest.files[0] = { ...t.manifest.files[0], size: t.bytes.length, chunk_size: chunk,
				chunk_count: 18, sha256: await t.checkpoint.digestBytes(t.bytes) };
			const output = await t.storage.DurableOutput.restore(t.manifest, t.binding);
			if (!output) throw new Error('Checkpoint could not be recovered.');
			const ranges = output.ranges('1');
			await output.discard();
			return ranges;
		});
		expect(recovered).toEqual([[0, 15]]);
	} finally { await context.close(); }
});
