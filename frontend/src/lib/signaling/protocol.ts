import protocol from '../../../../shared/signaling-protocol.json';

export type Role = 'sender' | 'receiver';

export type ClientMessageType =
	| 'share_created'
	| 'share_join'
	| 'share_approved'
	| 'share_rejected'
	| 'sdp_offer'
	| 'sdp_answer'
	| 'ice_candidate'
	| 'sas_confirm'
	| 'transfer_complete'
	| 'ping';

export type MessageType = ClientMessageType | 'share_request' | 'pong';

export type ControlType =
	| 'state'
	| 'replaced'
	| 'resync'
	| 'restart'
	| 'peer_left'
	| 'share_locked'
	| 'session_ended';

export type RefusalCategory = keyof typeof protocol.refusals;
export type LimitName = keyof typeof protocol.limit_names;

export type ConflictReason =
	| 'old_negotiation'
	| 'already_approved'
	| 'not_pending'
	| 'not_ready'
	| 'already_sent'
	| 'no_session';

export type EndReason =
	| 'left'
	| 'timed_out'
	| 'rejected'
	| 'superseded'
	| 'failed'
	| 'sender_left'
	| 'sender_timed_out'
	| 'sender_failed'
	| 'closed'
	| 'expired';

export type LeaveReason = 'user' | 'recovery_failed';

/** What a peer can report about its direct connection. */
export type DirectState = 'connected' | 'lost';

/** Candidates are passed on as the browser's own JSON. The service does not interpret them. */
export type Candidate = Record<string, unknown>;

export interface Payloads {
	share_created: Record<string, never>;
	share_join: { code: string };
	share_request: { request_id: string };
	share_approved: { request_id: string };
	share_rejected: { request_id: string };
	sdp_offer: { negotiation: number; sdp: string };
	sdp_answer: { negotiation: number; sdp: string };
	ice_candidate: { negotiation: number; candidates: Candidate[] };
	sas_confirm: { negotiation: number; confirmed: boolean };
	transfer_complete: Record<string, never>;
	ping: Record<string, never>;
	pong: Record<string, never>;
}

export type Envelope<T extends MessageType = MessageType> = {
	[K in T]: {
		type: K;
		version: number;
		msg_id: string;
		timestamp: number;
		share_id: string;
		payload: Payloads[K];
	};
}[T];

export interface ShareState {
	share_status: 'open' | 'closed' | 'expired';
	role: Role;
	own_status: string;
	peer_present: boolean;
	approved_request_id: string | null;
	pending_request_ids?: string[];
	negotiation: number;
	setup_complete: boolean;
	locked?: boolean;
}

export type Control =
	| { type: 'state' | 'resync'; position: number; state: ShareState }
	| { type: 'replaced' }
	| { type: 'restart'; negotiation: number }
	| { type: 'peer_left'; reason: 'left' | 'timed_out' | 'failed'; negotiation: number; request_id?: string }
	| { type: 'share_locked' }
	| { type: 'trust_failed'; reason: 'mismatch' | 'timeout'; locked: boolean; request_id: string; negotiation: number }
	| { type: 'session_ended'; reason: EndReason };

/** One delivered item. Streams and polls use the same format. */
export type Item =
	| { position: number; previous_position: number; kind: 'message'; body: Envelope }
	| { position: number | null; previous_position: number | null; kind: 'control'; body: Control };

export const VERSION = protocol.version;
export const LIMITS = protocol.limits;
export const TIMES = protocol.times;
export const CLIENT = protocol.client;
export const HEADERS = protocol.headers;
export const REFUSALS = protocol.refusals;
export const MESSAGES = protocol.messages;
export const CONTROLS = protocol.controls;
