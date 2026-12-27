import { downloadZip } from 'client-zip';
import type { ManifestFile, TransferOutput } from './types';

export const MEMORY_LIMIT = 2 * 1024 ** 3;
const LARGE_BATCH = 500_000_000; // PRD 8.2 uses decimal MB.

export function memoryAdvice(total: number, directory: boolean): string | null {
	if (total > MEMORY_LIMIT) return directory
		? 'This batch exceeds the 2 GiB memory limit. Accept it to a folder.'
		: 'This batch exceeds the 2 GiB memory limit. Use desktop Chrome or Edge to save to a folder, or ask for smaller batches.';
	if (total <= LARGE_BATCH) return null;
	return directory
		? 'Choose a folder for this large transfer. Individual downloads may run out of memory.'
		: 'This browser needs memory for the whole batch. Above 500 MB, use a desktop browser with folder access or ask for smaller batches.';
}

/** Session-only fallback. Retains byte parts until the user downloads them. */
export class MemoryOutput implements TransferOutput {
	private readonly parts = new Map<string, Map<number, Uint8Array<ArrayBuffer>>>();
	private readonly blobs = new Map<string, Blob>();

	async write(file: ManifestFile, index: number, _offset: number, data: Uint8Array<ArrayBuffer>): Promise<void> {
		let parts = this.parts.get(file.file_id);
		if (!parts) { parts = new Map(); this.parts.set(file.file_id, parts); }
		if (parts.has(index)) return;
		// The decoder's backing buffer includes the header. Copy only the payload.
		parts.set(index, data.slice());
	}

	async matches(file: ManifestFile, index: number, offset: number, data: Uint8Array<ArrayBuffer>): Promise<boolean> {
		const stored = this.parts.get(file.file_id)?.get(index);
		const blob = this.blobs.get(file.file_id);
		const bytes = stored ?? (blob ? new Uint8Array(await blob.slice(offset, offset + data.length).arrayBuffer()) : null);
		return !!bytes && bytes.length === data.length && bytes.every((byte, i) => byte === data[i]);
	}

	async read(file: ManifestFile): Promise<Blob> {
		const complete = this.blobs.get(file.file_id);
		if (complete) return complete;
		const parts = this.parts.get(file.file_id);
		if (!file.chunk_count) return new Blob([]);
		if (!parts || parts.size !== file.chunk_count) throw new Error('The file is incomplete.');
		const ordered: BlobPart[] = [];
		for (let i = 0; i < file.chunk_count; i++) {
			const part = parts.get(i);
			if (!part) throw new Error('The file is incomplete.');
			ordered.push(part);
		}
		return new Blob(ordered);
	}

	async finish(file: ManifestFile): Promise<void> {
		this.blobs.set(file.file_id, await this.read(file));
		this.parts.delete(file.file_id);
	}

	download(file: ManifestFile): void {
		const blob = this.blobs.get(file.file_id);
		if (!blob) throw new Error('This file is not ready to download.');
		this.save(blob, file.name.split('/').at(-1) || 'download');
	}

	async downloadBatch(files: ManifestFile[]): Promise<void> {
		// The already validated relative names preserve folder structure.
		const entries = files.map((file) => {
			const input = this.blobs.get(file.file_id);
			if (!input) throw new Error('All files must be verified first.');
			return { name: file.name, input };
		});
		const zip = await downloadZip(entries, { compress: false }).blob();
		if (!this.blobs.size) return;
		this.save(zip, 'RavenGate-files.zip');
	}

	private save(blob: Blob, name: string): void {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 30_000);
	}

	async discard(): Promise<void> { this.parts.clear(); this.blobs.clear(); }
}
