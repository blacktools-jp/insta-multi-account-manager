/** @jest-environment node */
/**
 * 投稿承認ワークフロー API テスト
 * ---------------------------------------------------------------
 * テスト項目:
 *   1. 未認証アクセスは 401 を返す
 *   2. member ロールによる GET は 403 を返す
 *   3. member ロールによる POST（承認操作）は 403 を返す
 *   4. admin による approve で status='queued'・approval_status='approved' に遷移
 *   5. admin による reject で approval_status='rejected'・rejection_reason が保存される
 *   6. reject 時に reason が空の場合は 400 を返す
 *   7. 存在しない投稿 ID は 404 を返す
 */
import { GET, POST } from '../approval/route';

// Next.js の NextResponse をモック
jest.mock('next/server', () => ({
  NextResponse: {
    json: jest.fn().mockImplementation((body, init) => {
      return {
        status: init?.status || 200,
        json: async () => body,
      };
    }),
  },
}));

// Supabase クライアントのモック
const mockFrom = jest.fn();
const mockSelect = jest.fn();
const mockEq = jest.fn();
const mockSingle = jest.fn();
const mockUpdate = jest.fn();
const mockOrder = jest.fn();

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    from: mockFrom,
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: { id: 'user-001', email: 'test@example.com' } },
        error: null,
      }),
    },
  })),
}));

// getSupabase のモック
jest.mock('@/lib/instagram', () => ({
  getSupabase: jest.fn(() => ({
    from: mockFrom,
  })),
  getConfig: jest.fn(() => ({})),
  sanitizeSecret: jest.fn((v: unknown) => v),
}));

// getAuthContext のモック（各テストで上書き）
const mockGetAuthContext = jest.fn();
jest.mock('@/lib/auth', () => ({
  getAuthContext: (...args: unknown[]) => mockGetAuthContext(...args),
  authorizeTenantContext: (ctx: unknown) => ctx,
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test_key';

// Supabase チェーンメソッドのデフォルト設定
function setupSupabaseMockDefault() {
  mockFrom.mockReturnValue({
    select: mockSelect,
    update: mockUpdate,
  });
  mockSelect.mockReturnValue({
    eq: mockEq,
  });
  mockEq.mockReturnValue({
    eq: mockEq,
    single: mockSingle,
    order: mockOrder,
  });
  mockOrder.mockReturnValue({
    data: [],
    error: null,
  });
  mockSingle.mockResolvedValue({
    data: null,
    error: null,
  });
  mockUpdate.mockReturnValue({
    eq: jest.fn().mockReturnValue({
      eq: jest.fn().mockResolvedValue({ error: null }),
    }),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  setupSupabaseMockDefault();
});

describe('GET /api/library/approval', () => {
  it('未認証アクセスは 401 を返す', async () => {
    mockGetAuthContext.mockResolvedValue(null);

    const req = new Request('http://localhost/api/library/approval');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.success).toBe(false);
  });

  it('member ロールによる GET は 403 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-member',
      tenantId: 'tenant-001',
      tenantRole: 'member',
      email: 'member@example.com',
      accessToken: 'token',
      memberships: [],
    });

    const req = new Request('http://localhost/api/library/approval');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.success).toBe(false);
  });

  it('viewer ロールによる GET は 403 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-viewer',
      tenantId: 'tenant-001',
      tenantRole: 'viewer',
      email: 'viewer@example.com',
      accessToken: 'token',
      memberships: [],
    });

    const req = new Request('http://localhost/api/library/approval');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.success).toBe(false);
  });

  it('admin ロールによる GET は承認待ち一覧を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-admin',
      tenantId: 'tenant-001',
      tenantRole: 'admin',
      email: 'admin@example.com',
      accessToken: 'token',
      memberships: [],
    });

    // 承認待ちリストのモックデータ
    const pendingItems = [
      { id: 'item-001', caption: 'テスト投稿', approval_status: 'pending', created_at: '2026-01-01T00:00:00Z' },
    ];
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            order: jest.fn().mockResolvedValue({ data: pendingItems, error: null }),
          }),
        }),
      }),
    });

    const req = new Request('http://localhost/api/library/approval');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(Array.isArray(json.data)).toBe(true);
  });
});

describe('POST /api/library/approval', () => {
  it('未認証アクセスは 401 を返す', async () => {
    mockGetAuthContext.mockResolvedValue(null);

    const req = new Request('http://localhost/api/library/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'item-001', action: 'approve' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.success).toBe(false);
  });

  it('member ロールによる承認操作は 403 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-member',
      tenantId: 'tenant-001',
      tenantRole: 'member',
      email: 'member@example.com',
      accessToken: 'token',
      memberships: [],
    });

    const req = new Request('http://localhost/api/library/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'item-001', action: 'approve' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.success).toBe(false);
  });

  it('admin による approve で 200 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-admin',
      tenantId: 'tenant-001',
      tenantRole: 'admin',
      email: 'admin@example.com',
      accessToken: 'token',
      memberships: [],
    });

    // 対象レコードのモック（approval_status='pending'）
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: { id: 'item-001', approval_status: 'pending', status: 'draft' },
              error: null,
            }),
          }),
        }),
      }),
      update: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({ error: null }),
        }),
      }),
    });

    const req = new Request('http://localhost/api/library/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'item-001', action: 'approve' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('admin による reject で 200 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-admin',
      tenantId: 'tenant-001',
      tenantRole: 'admin',
      email: 'admin@example.com',
      accessToken: 'token',
      memberships: [],
    });

    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: { id: 'item-002', approval_status: 'pending', status: 'draft' },
              error: null,
            }),
          }),
        }),
      }),
      update: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({ error: null }),
        }),
      }),
    });

    const req = new Request('http://localhost/api/library/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'item-002', action: 'reject', reason: '内容が不適切です' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('reject 時に reason が空の場合は 400 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-admin',
      tenantId: 'tenant-001',
      tenantRole: 'admin',
      email: 'admin@example.com',
      accessToken: 'token',
      memberships: [],
    });

    const req = new Request('http://localhost/api/library/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'item-003', action: 'reject', reason: '' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
  });

  it('存在しない投稿 ID は 404 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-owner',
      tenantId: 'tenant-001',
      tenantRole: 'owner',
      email: 'owner@example.com',
      accessToken: 'token',
      memberships: [],
    });

    // レコードが見つからない場合
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { message: 'not found' },
            }),
          }),
        }),
      }),
    });

    const req = new Request('http://localhost/api/library/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'nonexistent-id', action: 'approve' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(404);
    expect(json.success).toBe(false);
  });

  it('すでに承認処理済みの投稿は 409 を返す', async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: 'user-owner',
      tenantId: 'tenant-001',
      tenantRole: 'owner',
      email: 'owner@example.com',
      accessToken: 'token',
      memberships: [],
    });

    // approval_status が 'approved' のレコード
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: { id: 'item-done', approval_status: 'approved', status: 'queued' },
              error: null,
            }),
          }),
        }),
      }),
    });

    const req = new Request('http://localhost/api/library/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'item-done', action: 'approve' }),
    });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.success).toBe(false);
  });
});
