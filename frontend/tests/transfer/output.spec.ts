import { describe, it, expect } from 'vitest';
import { memoryAdvice, MEMORY_LIMIT } from '../../src/lib/transfer/output';

describe('recipient storage advice', () => {
	it('uses decimal MB to warn before a large session-only download', () => {
		expect(memoryAdvice(500_000_000, false)).toBeNull();
		expect(memoryAdvice(500_000_001, false)).toContain('Above 500 MB');
		expect(memoryAdvice(500_000_001, true)).toContain('Choose a folder');
	});
	it('requires a folder above the precise memory ceiling', () => {
		expect(MEMORY_LIMIT).toBe(2_147_483_648);
		expect(memoryAdvice(MEMORY_LIMIT, false)).toContain('Above 500 MB');
		expect(memoryAdvice(MEMORY_LIMIT + 1, false)).toContain('smaller batches');
		expect(memoryAdvice(MEMORY_LIMIT + 1, true)).toContain('Accept it to a folder');
	});
});
