/** @jest-environment node */
import { GET } from '@/app/api/schedule/route';
import { getSupabase } from '@/lib/instagram';
import { requireTenantAuth } from '@/lib/auth';

jest.mock('@/lib/instagram', () => ({ getSupabase: jest.fn() }));
jest.mock('@/lib/auth', () => ({
  ...jest.requireActual('@/lib/auth'),
  requireTenantAuth: jest.fn(),
}));

describe('GET /api/schedule tenant ownership', () => {
  it('他テナントのaccountIdを指定した場合ルールを検索せず404にする', async () => {
    (requireTenantAuth as jest.Mock).mockResolvedValue({
      userId: 'u1', email: null, tenantId: 'tenant-a', tenantRole: 'member',
      accessToken: 'jwt', memberships: [{ tenantId: 'tenant-a', role: 'member' }],
    });
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    const accountQuery = {
      select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle,
    };
    const from = jest.fn((table: string) => accountQuery);
    (getSupabase as jest.Mock).mockReturnValue({ from });

    const response = await GET(new Request('http://localhost/api/schedule?accountId=foreign-account'));
    expect(response.status).toBe(404);
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('accounts');
  });
});
