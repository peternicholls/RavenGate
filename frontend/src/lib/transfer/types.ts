import type { VerifiedConnection } from '../connect/controller';

export type TransferPhase = 'ready' | 'hashing' | 'awaiting_acceptance' | 'transferring' | 'verifying' | 'complete' | 'paused' | 'reconnecting' | 'recovery_ready' | 'awaiting_completion' | 'failed' | 'cancelled';
export type FileStatus = 'pending' | 'transferring' | 'verifying' | 'verified';
export type RateLimit = 10 | 25 | 50 | 100 | null;
export type CheckStage = 'received' | 'partial' | 'saving' | 'saved';
export type CheckProgress = (stage: CheckStage, bytes: number) => void;

export interface TransferFile {
	id: string;
	name: string;
	size: number;
	bytes: number;
	status: FileStatus;
	available: boolean;
	check?: { stage: CheckStage; bytes: number };
}

export interface TransferSnapshot {
	phase: TransferPhase;
	files: TransferFile[];
	error: string | null;
	warning: string | null;
	rateMbps: number | null;
	etaSeconds: number | null;
	manifest: Manifest | null;
	outputFolder: string | null;
	persistent: boolean | null;
	storageBlocked?: boolean;
	confirming?: boolean;
}

export interface ManifestFile {
	file_id: string;
	name: string;
	size: number;
	sha256: string;
	chunk_count: number;
	chunk_size: number;
}

export interface Manifest {
	type: 'transfer_manifest';
	version: 1;
	msg_id: string;
	timestamp: number;
	files: ManifestFile[];
}

export interface RecoveryBinding { shareId: string; identity: string; peerBinding: string }

export interface TransferOptions {
	/** Local sender tuning only. The recipient validates the declared sizes independently. */
	initialWindow?: number;
	chunkSize?: number;
	role: 'sender' | 'receiver';
	connection: VerifiedConnection;
	recovery?: Pick<RecoveryBinding, 'shareId' | 'identity'>;
	onManifestAccepted: () => Promise<void>;
	onComplete: () => Promise<void>;
	/** Authoritative service closure status, checked only after all direct verifications. */
	onCompletionStatus?: () => Promise<boolean>;
}

/** A write completes before the corresponding ACK is sent. */
export interface TransferOutput {
	write(file: ManifestFile, index: number, offset: number, data: Uint8Array<ArrayBuffer>): Promise<void>;
	matches(file: ManifestFile, index: number, offset: number, data: Uint8Array<ArrayBuffer>): Promise<boolean>;
	read(file: ManifestFile): Promise<File | Blob>;
	discard(): Promise<void>;
	finish(file: ManifestFile, report?: CheckProgress): Promise<void>;
	readonly persistent?: boolean;
	readonly folderName?: string;
	readonly warnings?: string[];
	/** Optional durable output operations. Ranges are validated committed chunks only. */
	checkpoint?(): Promise<void>;
	ranges?(fileId: string): [number, number][];
	release?(): Promise<void>;
}
