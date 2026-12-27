import type { Role } from '../signaling/protocol';

export interface Invitation { shareId: string; code: string }
export interface Pointer { shareId: string; role: Role }
type Store = Pick<Storage, 'setItem' | 'getItem' | 'removeItem'>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pending = 'ravengate.invitation';
const pointerKey = (user: string) => 'ravengate.share.' + user;

export function inviteLink(origin: string, shareId: string, code: string): string {
	return origin + '/join#' + shareId + '.' + code;
}

/** Accept only the invitation format this deployment issues, never arbitrary redirect URLs. */
export function parseInvite(input: string, origin: string): Invitation | null {
	let value = input.trim();
	if (value.length > 1024) return null;
	const prefix = origin + '/join#';
	if (value.startsWith(prefix)) value = value.slice(prefix.length);
	const [id, raw, ...extra] = value.split('.');
	if (!uuid.test(id) || !raw || extra.length) return null;
	const code = raw.replace(/[ -]/g, '').toUpperCase();
	if (!/^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{10}$/.test(code)) return null;
	return { shareId: id.toLowerCase(), code };
}

export function rememberInvite(store: Store, invite: Invitation): void {
	// One-time handoff across the issuer redirect. This key is consumed on return.
	store.setItem(pending, JSON.stringify({ value: invite.shareId + '.' + invite.code, until: Date.now() + 600_000 }));
}

export function takeInvite(store: Store, origin: string): Invitation | null {
	try {
		const raw = store.getItem(pending);
		store.removeItem(pending);
		if (raw) {
			const item = JSON.parse(raw);
			if (typeof item?.value === 'string' && item.until > Date.now()) return parseInvite(item.value, origin);
		}
	} catch { /* The user can paste the invitation again. */ }
	return null;
}

export function savePointer(store: Store, user: string, share: Pointer | null) {
	if (!share) store.removeItem(pointerKey(user));
	else store.setItem(pointerKey(user), JSON.stringify({ shareId: share.shareId, role: share.role }));
}

/** A pointer can only request a new server-authorised connection. Never restore a trust decision. */
export function readPointer(store: Store, user: string): Pointer | null {
	try {
		const raw = store.getItem(pointerKey(user));
		if (raw) {
			const saved = JSON.parse(raw);
			if (uuid.test(saved?.shareId) && ['sender', 'receiver'].includes(saved.role)) {
				return { shareId: saved.shareId, role: saved.role };
			}
		}
	} catch { /* Discard unreadable browser state. */ }
	return null;
}
