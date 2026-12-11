/** @jest-environment node */
/**
 * P2-3: auth.ts (Cookie / AuthContext ヘルパー) のユニットテスト
 * -------------------------------------------------------------
 * Supabase 呼び出しはモック化する。本テストでは純粋関数 (cookie 生成/解析) と
 * getAuthContext のブランチ (トークン無し / 無効 / 有効) を確認する。
 */
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  buildAuthCookies,
  buildClearAuthCookies,
  shouldUseSecureCookies,
  hasApiKey,
  getAuthContext,
  authorizeTenantContext,
  isSystemAdmin,
  isSelfTenantCreationAllowed,
  canManageMembers,
  canChangeRole,
  canRemoveMember,
  canInviteWithRole,
} from '@/lib/auth';

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(),
}));
jest.mock('@/lib/instagram', () => ({
  getConfig: jest.fn(() => ({
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role',
  })),
  getSupabase: jest.fn(),
  sanitizeSecret: jest.fn((v) => v || ''),
}));

import { createClient } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/instagram';

describe('buildAuthCookies', () => {
  afterEach(() => {
    delete (process.env as Record<string, string | undefined>).NODE_ENV;
  });

  it('access と refresh Cookie を生成する', () => {
    const cookies = buildAuthCookies('acc', 'ref', 3600);
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toContain(`${ACCESS_COOKIE}=acc`);
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Lax');
    expect(cookies[0]).toContain('Max-Age=3600');
    expect(cookies[1]).toContain(`${REFRESH_COOKIE}=ref`);
    expect(cookies[1]).toContain('Max-Age=2592000'); // 30日
  });

  it('production 環境では Secure が付く', () => {
    (process.env as Record<string, string>).NODE_ENV = 'production';
    const cookies = buildAuthCookies('a', 'b');
    expect(cookies[0]).toContain('Secure');
    expect(cookies[1]).toContain('Secure');
  });

  it('development 環境では Secure は付かない', () => {
    (process.env as Record<string, string>).NODE_ENV = 'development';
    const cookies = buildAuthCookies('a', 'b');
    expect(cookies[0]).not.toContain('Secure');
  });
});

describe('buildClearAuthCookies', () => {
  it('Max-Age=0 で両 Cookie を失効させる', () => {
    const cookies = buildClearAuthCookies();
    expect(cookies).toHaveLength(2);
    cookies.forEach((c) => expect(c).toContain('Max-Age=0'));
    expect(cookies[0]).toContain(`${ACCESS_COOKIE}=`);
    expect(cookies[1]).toContain(`${REFRESH_COOKIE}=`);
  });
});

describe('shouldUseSecureCookies', () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const originalEnv = process.env.NODE_ENV;
  const originalUrl = process.env.NEXTAUTH_URL;
  afterEach(() => {
    if (originalEnv === undefined) delete mutableEnv.NODE_ENV;
    else mutableEnv.NODE_ENV = originalEnv;
    if (originalUrl === undefined) delete process.env.NEXTAUTH_URL;
    else process.env.NEXTAUTH_URL = originalUrl;
  });
  it('本番またはHTTPSプロキシではSecure、HTTPローカル開発では付けない', () => {
    mutableEnv.NODE_ENV = 'production';
    process.env.NEXTAUTH_URL = '';
    expect(shouldUseSecureCookies(new Request('http://localhost'))).toBe(true);
    mutableEnv.NODE_ENV = 'development';
    expect(shouldUseSecureCookies(new Request('http://localhost'))).toBe(false);
    expect(shouldUseSecureCookies(new Request('http://localhost', { headers: { 'x-forwarded-proto': 'https' } }))).toBe(true);
  });
});

describe('hasApiKey', () => {
  const mk = (headers: Record<string, string>) =>
    ({ headers: { get: (k: string) => headers[k.toLowerCase()] || headers[k] || null } } as unknown as Request);

  it('X-API-KEY があれば true', () => {
    expect(hasApiKey(mk({ 'X-API-KEY': 'abc' }))).toBe(true);
  });
  it('なければ false', () => {
    expect(hasApiKey(mk({}))).toBe(false);
  });
});

describe('getAuthContext', () => {
  const mockRequest = (cookieHeader: string | null) =>
    ({
      headers: {
        get: (k: string) => (k.toLowerCase() === 'cookie' ? cookieHeader : null),
      },
    } as unknown as Request);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('access token Cookie が無いと null を返す', async () => {
    const ctx = await getAuthContext(mockRequest(null));
    expect(ctx).toBeNull();
  });

  it('Supabase 設定が無いと null を返す', async () => {
    // config を空にする
    const { getConfig } = jest.requireMock('@/lib/instagram');
    (getConfig as jest.Mock).mockReturnValueOnce({});
    const ctx = await getAuthContext(mockRequest('insta_at=somejwt'));
    expect(ctx).toBeNull();
  });

  it('Supabase で JWT 検証に失敗したら null', async () => {
    const getUserMock = jest.fn().mockResolvedValue({
      data: { user: null },
      error: new Error('invalid token'),
    });
    (createClient as jest.Mock).mockReturnValue({
      auth: { getUser: getUserMock },
    });

    const ctx = await getAuthContext(mockRequest('insta_at=invalidjwt'));
    expect(ctx).toBeNull();
    expect(getUserMock).toHaveBeenCalledWith('invalidjwt');
  });

  it('JWT 検証成功 + tenant_members ヒットで AuthContext を返す', async () => {
    (createClient as jest.Mock).mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'user-1', email: 'foo@example.com' } },
          error: null,
        }),
      },
    });

    // 新しいクエリ構造: select('tenant_id, role, tenants(name)').eq(...).order(...)
    const orderMock = jest.fn().mockResolvedValue({
      data: [{ tenant_id: 'tenant-abc', role: 'admin', tenants: { name: 'TestCo' } }],
    });
    const eqMock = jest.fn().mockReturnValue({ order: orderMock });
    const selectMock = jest.fn().mockReturnValue({ eq: eqMock });
    (getSupabase as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({ select: selectMock }),
    });

    const ctx = await getAuthContext(mockRequest('insta_at=validjwt; foo=bar'));
    expect(ctx).not.toBeNull();
    expect(ctx?.userId).toBe('user-1');
    expect(ctx?.email).toBe('foo@example.com');
    expect(ctx?.tenantId).toBe('tenant-abc');
    expect(ctx?.tenantRole).toBe('admin');
    expect(ctx?.memberships).toHaveLength(1);
    expect(ctx?.memberships[0].tenantName).toBe('TestCo');
  });

  it('JWT 検証成功でも所属テナントが無ければ tenantId は null', async () => {
    (createClient as jest.Mock).mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'user-2', email: 'bar@example.com' } },
          error: null,
        }),
      },
    });

    const orderMock = jest.fn().mockResolvedValue({ data: [] });
    const eqMock = jest.fn().mockReturnValue({ order: orderMock });
    const selectMock = jest.fn().mockReturnValue({ eq: eqMock });
    (getSupabase as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({ select: selectMock }),
    });

    const ctx = await getAuthContext(mockRequest('insta_at=validjwt'));
    expect(ctx?.tenantId).toBeNull();
    expect(ctx?.tenantRole).toBeNull();
    expect(ctx?.memberships).toHaveLength(0);
  });
});

describe('authorizeTenantContext', () => {
  const ctx = (role: string, tenantId: string | null = 't1') => ({
    userId: 'u1', email: null, tenantId, tenantRole: tenantId ? role : null,
    accessToken: 'jwt', memberships: tenantId ? [{ tenantId, role }] : [],
  });
  it('未認証は401、未所属は403', () => {
    expect(authorizeTenantContext(null)).toHaveProperty('status', 401);
    expect(authorizeTenantContext(ctx('member', null))).toHaveProperty('status', 403);
  });
  it('viewer は読み取り可、書き込み不可', () => {
    expect(authorizeTenantContext(ctx('viewer'))).toMatchObject({ userId: 'u1' });
    expect(authorizeTenantContext(ctx('viewer'), { write: true })).toHaveProperty('status', 403);
  });
  it('member は書き込み可だが管理操作不可、admin は管理操作可', () => {
    expect(authorizeTenantContext(ctx('member'), { write: true })).toMatchObject({ userId: 'u1' });
    expect(authorizeTenantContext(ctx('member'), { management: true })).toHaveProperty('status', 403);
    expect(authorizeTenantContext(ctx('admin'), { management: true })).toMatchObject({ userId: 'u1' });
  });
});

describe('isSystemAdmin', () => {
  const originalIds = process.env.SYSTEM_ADMIN_USER_IDS;
  const originalEmails = process.env.SYSTEM_ADMIN_EMAILS;
  afterEach(() => {
    if (originalIds === undefined) delete process.env.SYSTEM_ADMIN_USER_IDS;
    else process.env.SYSTEM_ADMIN_USER_IDS = originalIds;
    if (originalEmails === undefined) delete process.env.SYSTEM_ADMIN_EMAILS;
    else process.env.SYSTEM_ADMIN_EMAILS = originalEmails;
  });
  it('空の管理者envでは最古テナントownerへフォールバックする', async () => {
    process.env.SYSTEM_ADMIN_USER_IDS = '';
    process.env.SYSTEM_ADMIN_EMAILS = '   ';
    const maybeSingle = jest.fn().mockResolvedValue({ data: { id: 'oldest' } });
    const limit = jest.fn().mockReturnValue({ maybeSingle });
    const order = jest.fn().mockReturnValue({ limit });
    const select = jest.fn().mockReturnValue({ order });
    const admin = { from: jest.fn().mockReturnValue({ select }) } as never;
    await expect(isSystemAdmin({
      userId: 'u1', email: null, tenantId: 'oldest', tenantRole: 'owner', accessToken: 'jwt',
      memberships: [{ tenantId: 'oldest', role: 'owner' }],
    }, admin)).resolves.toBe(true);
    await expect(isSystemAdmin({
      userId: 'u2', email: null, tenantId: 'oldest', tenantRole: 'admin', accessToken: 'jwt',
      memberships: [{ tenantId: 'oldest', role: 'admin' }],
    }, admin)).resolves.toBe(false);
    await expect(isSystemAdmin({
      userId: 'u3', email: null, tenantId: 'oldest', tenantRole: 'member', accessToken: 'jwt',
      memberships: [{ tenantId: 'oldest', role: 'member' }],
    }, admin)).resolves.toBe(false);
  });
});

describe('isSelfTenantCreationAllowed', () => {
  it('空文字や未設定は許可せず、trueだけ許可する', () => {
    expect(isSelfTenantCreationAllowed('')).toBe(false);
    expect(isSelfTenantCreationAllowed('   ')).toBe(false);
    expect(isSelfTenantCreationAllowed(undefined)).toBe(false);
    expect(isSelfTenantCreationAllowed('true')).toBe(true);
  });
});

describe('canManageMembers', () => {
  it('owner / admin は true', () => {
    expect(canManageMembers('owner')).toBe(true);
    expect(canManageMembers('admin')).toBe(true);
  });
  it('member / viewer / null は false', () => {
    expect(canManageMembers('member')).toBe(false);
    expect(canManageMembers('viewer')).toBe(false);
    expect(canManageMembers(null)).toBe(false);
    expect(canManageMembers(undefined)).toBe(false);
  });
});

describe('canChangeRole', () => {
  it('owner は member→admin の昇格が可能', () => {
    expect(canChangeRole('owner', 'member', 'admin', 1).ok).toBe(true);
  });
  it('owner は ownerCount=2 なら他 owner を降格可', () => {
    expect(canChangeRole('owner', 'owner', 'member', 2).ok).toBe(true);
  });
  it('owner でも ownerCount=1 では owner→member 降格不可 (最後の owner 保護)', () => {
    const r = canChangeRole('owner', 'owner', 'member', 1);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/最後の owner/);
  });
  it('admin は member→viewer の変更が可能', () => {
    expect(canChangeRole('admin', 'member', 'viewer', 1).ok).toBe(true);
  });
  it('admin は admin→member の操作不可', () => {
    expect(canChangeRole('admin', 'admin', 'member', 1).ok).toBe(false);
  });
  it('admin は member→admin の昇格不可', () => {
    expect(canChangeRole('admin', 'member', 'admin', 1).ok).toBe(false);
  });
  it('admin は member→owner の昇格不可', () => {
    expect(canChangeRole('admin', 'member', 'owner', 1).ok).toBe(false);
  });
  it('member は何の操作もできない', () => {
    expect(canChangeRole('member', 'viewer', 'member', 1).ok).toBe(false);
  });
  it('同じロールへの変更は拒否', () => {
    expect(canChangeRole('owner', 'admin', 'admin', 1).ok).toBe(false);
  });
});

describe('canRemoveMember', () => {
  it('owner は他の member を削除可', () => {
    expect(canRemoveMember('owner', 'member', false, 1).ok).toBe(true);
  });
  it('owner は ownerCount=2 なら他 owner を削除可', () => {
    expect(canRemoveMember('owner', 'owner', false, 2).ok).toBe(true);
  });
  it('owner でも ownerCount=1 では他 owner 削除不可', () => {
    expect(canRemoveMember('owner', 'owner', false, 1).ok).toBe(false);
  });
  it('admin は他 admin を削除不可', () => {
    expect(canRemoveMember('admin', 'admin', false, 2).ok).toBe(false);
  });
  it('admin は owner を削除不可', () => {
    expect(canRemoveMember('admin', 'owner', false, 2).ok).toBe(false);
  });
  it('admin は member を削除可', () => {
    expect(canRemoveMember('admin', 'member', false, 1).ok).toBe(true);
  });
  it('自分自身は削除不可', () => {
    expect(canRemoveMember('owner', 'owner', true, 2).ok).toBe(false);
  });
  it('member は削除権限なし', () => {
    expect(canRemoveMember('member', 'viewer', false, 1).ok).toBe(false);
  });
});

describe('canInviteWithRole', () => {
  it('owner は admin を招待可', () => {
    expect(canInviteWithRole('owner', 'admin').ok).toBe(true);
  });
  it('owner でも owner 招待は不可', () => {
    expect(canInviteWithRole('owner', 'owner').ok).toBe(false);
  });
  it('admin は admin 招待不可', () => {
    expect(canInviteWithRole('admin', 'admin').ok).toBe(false);
  });
  it('admin は member を招待可', () => {
    expect(canInviteWithRole('admin', 'member').ok).toBe(true);
  });
  it('member は招待不可', () => {
    expect(canInviteWithRole('member', 'member').ok).toBe(false);
  });
  it('不正なロールは拒否', () => {
    expect(canInviteWithRole('owner', 'superuser').ok).toBe(false);
  });
});
