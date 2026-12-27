import { siteBase } from './site/base';

export interface Session {
	user: { id: string; email: string; expiresAt: number } | null;
	csrf: string;
	providers: string[];
	registration: boolean;
}

let token = '';
let sequence = 0;
let localPending = false;
const signoutKey = 'ravengate-logout-pending';
const signedInKey = 'ravengate.signed-in';

export function needsSignOut(): boolean {
	try { return localPending || (typeof window !== 'undefined' && localStorage.getItem(signoutKey) === '1'); }
	catch { return localPending; }
}

export function signedInHere(): boolean {
	try { return typeof window !== 'undefined' && localStorage.getItem(signedInKey) === '1'; }
	catch { return false; }
}

function markSignOut(active: boolean) {
	localPending = active;
	if (typeof window === 'undefined') return;
	try {
		if (active) localStorage.setItem(signoutKey, '1');
		else localStorage.removeItem(signoutKey);
	} catch { /* Cross-tab messaging still works without local storage. */ }
}

let pending: Promise<Session> | undefined;

export class ApiError extends Error {
	constructor(readonly status: number, readonly category?: string) {
		super(status === 401 || status === 419 ? 'Your session has expired. Sign in again to continue.'
			: status === 403 || status === 404 ? 'This invitation is unavailable. Ask the sender for a new one.'
			: status === 409 ? 'This share has changed. Check the current request and try again.'
			: status === 410 ? 'This share has ended. Ask the sender for a new invitation.'
			: status === 429 ? 'Too many attempts. Wait before trying again.'
			: 'RavenGate could not reach the service. Check your connection and try again.');
	}
}

async function request<T>(path: string, body?: object): Promise<T> {
	if (!/^\/api\/[A-Za-z0-9_/-]+$/.test(path)) throw new Error('Invalid service path.');
	const headers: Record<string, string> = { Accept: 'application/json' };
	if (body !== undefined) {
		headers['Content-Type'] = 'application/json';
		headers['X-CSRF-TOKEN'] = token;
	}
	const response = await fetch(siteBase + path, {
		method: body === undefined ? 'GET' : 'POST',
		credentials: 'same-origin', cache: 'no-store', redirect: 'error',
		signal: AbortSignal.timeout(15_000), headers,
		body: body === undefined ? undefined : JSON.stringify(body)
	}).catch(() => { throw new ApiError(0); });
	if (!response.ok) {
		if (response.status === 401 || response.status === 419) token = '';
		const detail = await response.json().catch(() => null);
		throw new ApiError(response.status, detail?.error?.category);
	}
	if (response.status === 204) return undefined as T;
	return response.json().catch(() => { throw new ApiError(502); });
}

/** Coalesce the header and route's first read so they share a single session cookie. */
export function getSession(): Promise<Session> {
	if (needsSignOut()) return Promise.reject(new ApiError(401));
	const generation = sequence;
	pending ??= request<Session>('/api/session').then((session) => {
		if (!session?.csrf || !Array.isArray(session.providers)) throw new ApiError(502);
		if (sequence !== generation || needsSignOut()) throw new ApiError(401);
		token = session.csrf;
		try {
			if (typeof window !== 'undefined') {
				if (session.user) localStorage.setItem(signedInKey, '1');
				else localStorage.removeItem(signedInKey);
			}
		} catch { /* Navigation hints are optional and never authorise access. */ }
		return session;
	}).finally(() => { pending = undefined; });
	return pending;
}

export async function api<T>(path: string, body?: object): Promise<T> {
	if (needsSignOut()) throw new ApiError(401);
	if (body !== undefined && !token) await getSession();
	return request<T>(path, body);
}

const revocationKey = 'ravengate.session-ended';

function clearSession() {
	sequence++;
	token = '';
	if (typeof window === 'undefined') return;
	try {
		localStorage.removeItem(signedInKey);
		for (const key of Object.keys(sessionStorage)) {
			if (key.startsWith('ravengate.')) sessionStorage.removeItem(key);
		}
	} catch { /* Private browsing may deny storage access. */ }
}

/** A valid direct path survives a network outage, never an explicit logout. */
export function watchSession(expiresAt: number, end: () => void): () => void {
	let ended = false;
	const revoke = () => {
		if (ended) return;
		ended = true;
		clearSession();
		end();
	};
	const checkTime = () => { if (Date.now() >= expiresAt) revoke(); };
	const stored = (event: StorageEvent) => { if (event.key === revocationKey && event.newValue) revoke(); };
	const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(revocationKey) : null;
	channel?.addEventListener('message', revoke);
	window.addEventListener(revocationKey, revoke);
	window.addEventListener('storage', stored);
	document.addEventListener('visibilitychange', checkTime);
	const timer = window.setTimeout(revoke, Math.max(0, expiresAt - Date.now()));
	return () => {
		window.clearTimeout(timer);
		channel?.close();
		window.removeEventListener(revocationKey, revoke);
		window.removeEventListener('storage', stored);
		document.removeEventListener('visibilitychange', checkTime);
	};
}

function stopLocally() {
	clearSession();
	if (typeof window === 'undefined') return;
	window.dispatchEvent(new Event(revocationKey));
	if (typeof BroadcastChannel === 'function') {
		const channel = new BroadcastChannel(revocationKey);
		channel.postMessage('logout');
		channel.close();
	}
	try {
		localStorage.setItem(revocationKey, String(Date.now()));
		localStorage.removeItem(revocationKey);
	} catch { /* Private browsing may deny storage access. */ }
}

/** Stop all open transfers immediately, even if sign-out cannot reach the server. */
export async function logout(): Promise<void> {
	const csrf = token;
	markSignOut(true);
	stopLocally();
	try {
		// A previous failure can leave a valid HTTP-only cookie with a new CSRF token.
		token = csrf || (await request<Session>('/api/session')).csrf;
		await request<void>('/api/logout', {});
		markSignOut(false);
	} finally { token = ''; }
}
