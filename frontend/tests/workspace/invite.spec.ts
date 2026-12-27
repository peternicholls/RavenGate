import { describe, it, expect } from 'vitest';
import { inviteLink, parseInvite, readPointer, savePointer, takeInvite } from '../../src/lib/workspace/invite';

const origin = 'https://localhost:9443';
const id = '4114a386-4473-47ae-8f76-12f2793ded7c';
const code = '0123ABCDEFG'.slice(0, 10);

describe('invitations', () => {
	it('keeps the join code and ID out of request URLs', () => {
		const link = inviteLink(origin, id, code);
		expect(new URL(link).pathname).toBe('/join');
		expect(new URL(link).search).toBe('');
		expect(parseInvite(link, origin)).toEqual({ shareId: id, code });
		expect(parseInvite(id + '.' + code.toLowerCase(), origin)).toEqual({ shareId: id, code });
	});
	it('rejects foreign origins, edits, queries, unknown codes and extra parameters', () => {
		const good = inviteLink(origin, id, code);
		for (const bad of [good.replace('localhost', 'example.test'), good + 'x', good + '&admin=1',
			good.replace('#', '?'), good.replace('/join', '/app'), good.replace(id, '0'),
			good.replace(code, 'IIIIIIIIII'), 'javascript:alert(1)', '']) {
			expect(parseInvite(bad, origin)).toBeNull();
		}
	});
	it('ties refresh state to the signed-in tester and stores no credentials or SAS', () => {
		const data = new Map<string, string>();
		const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) };
		savePointer(store, 'alex', { role: 'sender', shareId: id });
		expect(readPointer(store, 'alex')).toEqual({ shareId: id, role: 'sender' });
		expect(readPointer(store, 'sam')).toBeNull();
		expect([...data.values()].join()).not.toContain('sas');
		savePointer(store, 'alex', null);
		expect(readPointer(store, 'alex')).toBeNull();
		expect(takeInvite(store, origin)).toBeNull();
	});
});
