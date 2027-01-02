// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { budget, reserveUsage } from '@/server/usage';
import { database } from '@/server/accounts';

vi.mock('@/server/accounts', () => ({ database: vi.fn() }));
afterEach(() => {
	vi.unstubAllEnvs();
	vi.clearAllMocks();
});

it('reserves integer microdollars and prevents cheaper client-selected rates', () => {
	vi.stubEnv('HUB_MONTHLY_BUDGET_USD', '1.2');
	vi.stubEnv('HUB_REQUEST_CAPS_USD', '{"chat":0.013,"code":0.001,"*":0.1}');
	expect(budget('code')).toEqual({ limit: 1200000, amount: 13000 });
	expect(budget('video').amount).toBe(100000);
});

it('fails closed if a price or the quota store is missing', async () => {
	vi.stubEnv('HUB_MONTHLY_BUDGET_USD', '1');
	vi.stubEnv('HUB_REQUEST_CAPS_USD', '{}');
	expect(() => budget('chat')).toThrow();
	vi.stubEnv('HUB_REQUEST_CAPS_USD', '{"*":0.01}');
	vi.mocked(database).mockResolvedValue(null);
	await expect(reserveUsage('alice', 'chat')).rejects.toThrow('MongoDB');
});
