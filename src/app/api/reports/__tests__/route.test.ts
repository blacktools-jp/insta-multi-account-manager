/** @jest-environment node */
import { POST } from '@/app/api/reports/route';
import { getAuthContext } from '@/lib/auth';
import { getSupabase } from '@/lib/instagram';

jest.mock('@/lib/auth', () => ({
  getAuthContext: jest.fn(),
  authorizeTenantContext: (ctx: unknown) => ctx,
}));
jest.mock('@/lib/instagram', () => ({ getSupabase: jest.fn() }));
jest.mock('@/lib/report-generator', () => ({ generateReport: jest.fn() }));

describe('POST /api/reports tenant ownership', () => {
  it('別テナントのアカウントを指定したレポート生成を拒否する', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue({
      userId: 'u1', email: null, tenantId: 'tenant-a', tenantRole: 'member',
      accessToken: 'jwt', memberships: [{ tenantId: 'tenant-a', role: 'member' }],
    });
    const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }) };
    (getSupabase as jest.Mock).mockReturnValue({ from: jest.fn().mockReturnValue(query) });
    const response = await POST(new Request('http://localhost/api/reports', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'weekly', periodStart: '2026-12-01', periodEnd: '2026-12-07', accountId: 'foreign-account' }),
    }));
    expect(response.status).toBe(404);
  });
});
