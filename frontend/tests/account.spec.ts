import { afterEach, expect, it, vi } from 'vitest';
import { api, getSession, logout } from '../src/lib/account';

const session = { user: { id: '1', email: 'demo@example.test' }, csrf: 'token', providers: ['email'], registration: true };
afterEach(() => { vi.unstubAllGlobals(); });

it('coalesces initial session reads and sends CSRF only to local mutations', async () => {
	const fetch = vi.fn().mockResolvedValueOnce(Response.json(session)).mockResolvedValueOnce(Response.json({ ok: true }));
	vi.stubGlobal('fetch', fetch);
	const results = await Promise.all([getSession(), getSession()]);
	expect(results).toEqual([session, session]);
	expect(fetch).toHaveBeenCalledTimes(1);
	await api('/api/shares', {});
	expect(fetch.mock.calls[1][1]).toMatchObject({
		method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
		headers: { 'X-CSRF-TOKEN': 'token' }
	});
	await expect(api('https://example.test/api/fake', {})).rejects.toThrow();
	expect(fetch).toHaveBeenCalledTimes(2);
});

it('signs out without parsing an empty response and invalidates client state', async () => {
	const fetch = vi.fn().mockResolvedValueOnce(Response.json(session))
		.mockResolvedValueOnce(new Response(null, { status: 204 }))
		.mockResolvedValueOnce(Response.json({ ...session, user: null, csrf: 'new' }));
	vi.stubGlobal('fetch', fetch);
	await getSession();
	await logout();
	expect((await getSession()).user).toBeNull();
	expect(fetch.mock.calls[1][0]).toBe('/api/logout');
});

it('does not expose server exceptions, cache errors or retry a mutation', async () => {
	const fetch = vi.fn().mockResolvedValueOnce(Response.json(session))
		.mockResolvedValueOnce(new Response('sensitive backend detail', { status: 419 }));
	vi.stubGlobal('fetch', fetch);
	await getSession();
	await expect(api('/api/shares', {})).rejects.toMatchObject({ status: 419, message: expect.stringContaining('Sign in') });
	expect(fetch).toHaveBeenCalledTimes(2);
});

it('stops local access before a failed logout completes and allows a safe retry', async () => {
	const fetch = vi.fn().mockResolvedValueOnce(Response.json(session))
		.mockRejectedValueOnce(new Error('offline'))
		.mockResolvedValueOnce(Response.json(session))
		.mockResolvedValueOnce(new Response(null, { status: 204 }));
	vi.stubGlobal('fetch', fetch);
	await getSession();
	const ending = logout();
	await expect(getSession()).rejects.toMatchObject({ status: 401 });
	await expect(ending).rejects.toMatchObject({ status: 0 });
	await expect(api('/api/shares', {})).rejects.toMatchObject({ status: 401 });
	await logout();
	expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/session', '/api/logout', '/api/session', '/api/logout']);
});
