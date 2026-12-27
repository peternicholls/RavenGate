import { describe, it, expect } from 'vitest';
import { TransferRate } from '../../src/lib/transfer/rate';

describe('rolling transfer speed', () => {
	it('bounds the sample history even at high acknowledgement rates', () => {
		const speed = new TransferRate();
		speed.reset(0, 0);
		for (let i = 1; i <= 120_000; i++) speed.mark(1000 * i, i / 2);
		expect(speed['samples'].length).toBeLessThanOrEqual(302);
		expect(speed.estimate(200_000_000, 60_000).rateMbps).toBeCloseTo(16, 2);
	});

	it('estimates from newly acknowledged bytes and excludes existing progress', () => {
		const speed = new TransferRate();
		speed.reset(10_000_000, 0);
		speed.mark(10_050_000, 100);
		expect(speed.estimate(15_000_000, 100).etaSeconds).toBeNull();
		speed.mark(11_000_000, 1000);
		expect(speed.estimate(15_000_000, 1000)).toEqual({ rateMbps: 8, etaSeconds: 4 });
		speed.reset(11_000_000, 50_000);
		expect(speed.estimate(15_000_000, 50_001).rateMbps).toBeNull();
		speed.mark(15_000_000, 52_000);
		expect(speed.estimate(15_000_000, 52_000).etaSeconds).toBeNull();
	});

	it('drops acknowledgements outside the last 30 seconds and clears a stalled estimate', () => {
		const speed = new TransferRate();
		speed.reset(0, 0);
		speed.mark(10_000_000, 5_000);
		speed.mark(40_000_000, 35_000);
		expect(speed.estimate(70_000_000, 35_000)).toEqual({ rateMbps: 8, etaSeconds: 30 });
		expect(speed.estimate(70_000_000, 65_000)).toEqual({ rateMbps: null, etaSeconds: null });
		speed.mark(55_000_000, 95_000);
		expect(speed.estimate(70_000_000, 95_000)).toEqual({ rateMbps: 4, etaSeconds: 30 });
	});
});
