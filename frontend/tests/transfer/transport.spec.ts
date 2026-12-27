import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransferTransport } from '../../src/lib/transfer/transport';
import { FrameType, jsonBytes } from '../../src/lib/transfer/wire';

class SlowChannel extends EventTarget {
	readyState = 'open';
	ordered = true;
	maxRetransmits = null;
	maxPacketLifeTime = null;
	label = 'transfer';
	protocol = 'p2p-transfer-v1';
	binaryType = 'arraybuffer';
	bufferedAmountLowThreshold = 0;
	bufferedAmount = 2 * 1024 * 1024;
	sends = 0;
	send() { this.sends++; }
}
function setup() {
	const channel = new SlowChannel();
	const transport = new TransferTransport(channel as unknown as RTCDataChannel, 65536, {
		frame: async () => {}, lost: () => {}, error: () => {}
	});
	return { channel, transport };
}
const ping = { type: FrameType.ping, fileId: 0n, index: 0, offset: 0, payload: jsonBytes({}) };
afterEach(() => vi.useRealTimers());

describe('channel backpressure', () => {
	it('waits while a slow channel continues to drain', async () => {
		vi.useFakeTimers();
		const { channel, transport } = setup();
		try {
			const send = transport.send(ping);
			await Promise.resolve();
			for (let i = 0; i < 20; i++) {
				channel.bufferedAmount -= 100;
				await vi.advanceTimersByTimeAsync(1000);
			}
			expect(channel.sends).toBe(0);
			channel.bufferedAmount = 0;
			channel.dispatchEvent(new Event('bufferedamountlow'));
			await send;
			expect(channel.sends).toBe(1);
		} finally { transport.dispose(); }
	});

	it('fails when buffered bytes stop draining', async () => {
		vi.useFakeTimers();
		const { transport } = setup();
		try {
			const send = transport.send(ping);
			const failure = expect(send).rejects.toThrow(/stopped responding/);
			await vi.advanceTimersByTimeAsync(16_000);
			await failure;
		} finally { transport.dispose(); }
	});
});
