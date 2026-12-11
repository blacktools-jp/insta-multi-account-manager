/** @jest-environment node */
/**
 * P2-4: api-auth.ts (X-API-KEY / セッション / Referer の 3 層認証) のテスト
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { authenticateApiRequest } from '@/lib/api-auth';
import { createHash } from 'crypto';

jest.mock('@/lib/auth', () => ({
  getAuthContext: jest.fn(),
}));
import { getAuthContext } from '@/lib/auth';

const mkReq = (headers: Record<string, string>) =>
  ({
    headers: {
      get: (k: string) => headers[k] || headers[k.toLowerCase()] || null,
    },
  } as unknown as Request);

function mkSupabaseWithAccount(args: {
  keyLookupResult?: { data: unknown; error: unknown | null };
  accountLookupResult?: { data: unknown; error: unknown | null };
}) {
  const keyChain = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue(args.keyLookupResult || { data: null, error: 'not found' }),
  };
  const accountChain = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue(args.accountLookupResult || { data: null, error: 'not found' }),
  };
  const supabase = {
    from: jest.fn((table: string) => {
      if (table === 'accounts') {
        // どちらの経路 (key lookup or account lookup) かはクエリ順で決まる
        // 本テストでは 1 呼び出し目を返す。呼び分けが必要な場合はテストケース側で上書き
        return keyChain;
      }
      return { select: jest.fn().mockReturnThis() };
    }),
    __keyChain: keyChain,
    __accountChain: accountChain,
  };
  return supabase as unknown as SupabaseClient & { __keyChain: typeof keyChain; __accountChain: typeof accountChain };
}

describe('authenticateApiRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthContext as jest.Mock).mockResolvedValue(null);
  });

  it('X-API-KEY と accountId が一致すれば api_key ロールで成功する', async () => {
    const key = 'sk_hook_abc';
    const supabase = mkSupabaseWithAccount({
      keyLookupResult: {
        data: { instagram_id: '12345678901', tenant_id: 'tenant-xyz' },
        error: null,
      },
    });
    const req = mkReq({ 'X-API-KEY': key });

    const result = await authenticateApiRequest(req, '12345678901', supabase);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.verifiedAccountId).toBe('12345678901');
      expect(result.tenantId).toBe('tenant-xyz');
      expect(result.role).toBe('api_key');
    }
    expect(supabase.__keyChain.eq).toHaveBeenCalledWith('webhook_api_key', `sha256:${createHash('sha256').update(key).digest('hex')}`);
  });

  it('セッションとアカウントのtenant_idがnullなら拒否する', async () => {
    (getAuthContext as jest.Mock).mockResolvedValueOnce({ userId: 'u', email: null, tenantId: null, tenantRole: null });
    const supabase = {
      from: jest.fn().mockReturnValue({ select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), single: jest.fn().mockResolvedValue({ data: { instagram_id: '12345678901', tenant_id: null }, error: null }) }),
    } as unknown as SupabaseClient;
    const result = await authenticateApiRequest(mkReq({}), '12345678901', supabase);
    expect(result.success).toBe(false);
  });

  it('X-API-KEY に紐付くアカウントが要求の accountId と異なれば 401', async () => {
    const supabase = mkSupabaseWithAccount({
      keyLookupResult: {
        data: { instagram_id: '11111111111', tenant_id: 'tenant-a' },
        error: null,
      },
    });
    const req = mkReq({ 'X-API-KEY': 'sk_hook_mismatch' });

    const result = await authenticateApiRequest(req, '99999999999', supabase);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(401);
    }
  });

  it('X-API-KEY 無し + セッション無し + 非 Referer は 401', async () => {
    const supabase = mkSupabaseWithAccount({});
    const req = mkReq({});
    const result = await authenticateApiRequest(req, '12345678901', supabase);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(401);
      expect(result.error).toContain('X-API-KEY');
    }
  });

  it('X-API-KEY 無し + セッション無しの場合、内部 Referer があっても 401 (レガシー経路は撤廃済み)', async () => {
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: { instagram_id: '12345678901', tenant_id: 'tenant-internal' },
          error: null,
        }),
      }),
    } as unknown as SupabaseClient;
    const req = mkReq({ referer: 'http://localhost/insta-manager/accounts' });
    const result = await authenticateApiRequest(req, '12345678901', supabase);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(401);
    }
  });

  it('ログインセッションがあり tenant が一致すれば session ロールで成功', async () => {
    (getAuthContext as jest.Mock).mockResolvedValueOnce({
      userId: 'u1',
      email: 'x@y.z',
      tenantId: 'tenant-match',
      tenantRole: 'admin',
      accessToken: 'jwt',
    });
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: { instagram_id: '12345678901', tenant_id: 'tenant-match' },
          error: null,
        }),
      }),
    } as unknown as SupabaseClient;
    const req = mkReq({});
    const result = await authenticateApiRequest(req, '12345678901', supabase);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.role).toBe('session');
      expect(result.tenantId).toBe('tenant-match');
    }
  });

  it('viewer のセッションは書き込み用途のアカウント認証で拒否する', async () => {
    (getAuthContext as jest.Mock).mockResolvedValueOnce({
      userId: 'viewer-1', email: null, tenantId: 'tenant-match', tenantRole: 'viewer',
    });
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { instagram_id: '12345678901', tenant_id: 'tenant-match' }, error: null }),
      }),
    } as unknown as SupabaseClient;
    const result = await authenticateApiRequest(mkReq({}), '12345678901', supabase, { write: true });
    expect(result).toMatchObject({ success: false, status: 403 });
  });

  it('ログインセッションがあるが tenant が不一致なら 403', async () => {
    (getAuthContext as jest.Mock).mockResolvedValueOnce({
      userId: 'u1',
      email: 'x@y.z',
      tenantId: 'tenant-A',
      tenantRole: 'admin',
      accessToken: 'jwt',
    });
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: { instagram_id: '12345678901', tenant_id: 'tenant-B' },
          error: null,
        }),
      }),
    } as unknown as SupabaseClient;
    const req = mkReq({});
    const result = await authenticateApiRequest(req, '12345678901', supabase);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(403);
    }
  });
});
