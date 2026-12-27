import { expect, test } from '@playwright/test';
import { openGate, pair, type Method } from './support';

const combinations: [Method, Method][] = [
	['stream', 'stream'],
	['poll', 'poll'],
	['stream', 'poll'],
	['poll', 'stream']
];

for (const methods of combinations) {
	test(`a full exchange with the sender on ${methods[0]} and the receiver on ${methods[1]}`, async ({ browser }) => {
		const { share, ann, bob } = await pair(browser, methods);
		await expect(ann.text('status')).toHaveText(methods[0] === 'stream' ? 'streaming' : 'polling');
		await expect(bob.text('status')).toHaveText(methods[1] === 'stream' ? 'streaming' : 'polling');

		await bob.press('Send answer');
		await ann.waitFor('sdp_answer');
		await Promise.all([ann.press('Send candidate'), bob.press('Send candidate')]);
		await Promise.all([ann.waitFor('ice_candidate'), bob.waitFor('ice_candidate')]);
		await Promise.all([ann.press('Confirm match'), bob.press('Confirm match')]);
		await Promise.all([ann.waitFor('sas_confirm'), bob.waitFor('sas_confirm')]);

		openGate(share);
		await bob.press('Report completion');
		await ann.waitFor('transfer_complete');
		// Completion is terminal for both sessions. New pings and manual leaves
		// cannot claim a signaling place once the final item has been delivered.
		for (const peer of [ann, bob]) {
			await expect(peer.text('status')).toHaveText('stopped');
			await expect(peer.text('notice')).toContainText('share was closed');
			await expect(peer.page.getByRole('button', { name: 'Ping', exact: true })).toBeDisabled();
			await expect(peer.page.getByRole('button', { name: 'Leave', exact: true })).toBeDisabled();
		}

		expect(await ann.applied()).toEqual(['share_request', 'sdp_answer', 'ice_candidate', 'sas_confirm', 'transfer_complete']);
		expect(await bob.applied()).toEqual(['share_approved', 'sdp_offer', 'ice_candidate', 'sas_confirm']);
		await expect(ann.text('error')).toHaveCount(0);
		await expect(bob.text('error')).toHaveCount(0);
		await Promise.all([ann.context.close(), bob.context.close()]);
	});
}
