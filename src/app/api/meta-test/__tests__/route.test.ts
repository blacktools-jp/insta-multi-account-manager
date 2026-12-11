/** @jest-environment node */
import { POST } from '@/app/api/meta-test/route';
import { getAuthContext, isSystemAdmin } from '@/lib/auth';
import { getSupabase } from '@/lib/instagram';

jest.mock('@/lib/auth', () => ({ getAuthContext: jest.fn(), isSystemAdmin: jest.fn() }));
jest.mock('@/lib/instagram', () => ({ getSupabase: jest.fn() }));

describe('POST /api/meta-test authorization', () => {
  it('通常のtenant adminでもシステム管理者でなければ403にする', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue({ userId: 'tenant-admin', tenantId: 't1', tenantRole: 'admin' });
    (getSupabase as jest.Mock).mockReturnValue({});
    (isSystemAdmin as jest.Mock).mockResolvedValue(false);
    const response = await POST(new Request('http://localhost/api/meta-test', { method: 'POST', body: '{}' }));
    expect(response.status).toBe(403);
    expect(isSystemAdmin).toHaveBeenCalled();
  });
});
