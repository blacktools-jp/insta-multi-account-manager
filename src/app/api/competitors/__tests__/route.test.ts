/** @jest-environment node */
/**
 * 競合アカウントAPI テスト
 */
import { GET, POST, DELETE } from '../route';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

jest.mock('@/lib/instagram', () => ({
  getSupabase: jest.fn(),
  getConfig: jest.fn().mockReturnValue({}),
  resolveAccountMetaToken: jest.fn().mockResolvedValue(null),
}));

jest.mock('@/lib/auth', () => ({
  getAuthContext: jest.fn(),
  authorizeTenantContext: (ctx: unknown) => ctx,
}));

jest.mock('@/lib/instagram-discovery', () => ({
  fetchCompetitorData: jest.fn().mockResolvedValue(null),
}));

const mockAuthContext = {
  userId: 'test-user',
  email: 'test@example.com',
  tenantId: 'tenant-test',
  tenantRole: 'admin',
  accessToken: 'test-token',
  memberships: [{ tenantId: 'tenant-test', role: 'admin' }],
};

function createMockSupabase(options: {
  selectData?: unknown;
  singleData?: unknown;
  insertData?: unknown;
  deleteError?: { message: string } | null;
  selectError?: { message: string } | null;
  insertError?: { message: string } | null;
} = {}) {
  const { selectData = [], singleData = null, insertData = { id: 'new-id' }, deleteError = null, selectError = null, insertError = null } = options;

  // 再帰的チェーン: eq/order すべてが同じbuilderを返す
  const selectChain: Record<string, jest.Mock> = {};
  selectChain.eq = jest.fn().mockReturnValue(selectChain);
  selectChain.order = jest.fn().mockResolvedValue({ data: selectData, error: selectError });
  selectChain.single = jest.fn().mockResolvedValue({ data: singleData, error: null });
  selectChain.maybeSingle = jest.fn().mockResolvedValue({ data: { instagram_id: 'acc-001', tenant_id: 'tenant-test' }, error: null });

  // delete: .eq().eq() → resolves
  const deleteBuilder: Record<string, jest.Mock> = {};
  deleteBuilder.eq = jest.fn().mockImplementation(() => {
    deleteBuilder.then = jest.fn((resolve: (v: unknown) => void) => resolve({ error: deleteError }));
    return deleteBuilder;
  });
  Object.assign(deleteBuilder, { then: jest.fn((resolve: (v: unknown) => void) => resolve({ error: deleteError })) });

  return {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue(selectChain),
      insert: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({ data: insertData, error: insertError }),
        }),
      }),
      delete: jest.fn().mockReturnValue(deleteBuilder),
    }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  (getAuthContext as jest.Mock).mockResolvedValue(mockAuthContext);
});

describe('GET /api/competitors', () => {
  it('account_id指定で競合一覧を返す', async () => {
    const mockData = [{ id: '1', competitor_username: 'rival' }];
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ selectData: mockData }));

    const request = new Request('http://localhost:3000/api/competitors?accountId=acc-001');
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('accountId未指定の場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/competitors');
    const response = await GET(request);
    expect(response.status).toBe(400);
  });

  it('DB未設定の場合500を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(null);

    const request = new Request('http://localhost:3000/api/competitors?accountId=acc-001');
    const response = await GET(request);
    expect(response.status).toBe(500);
  });
});

describe('POST /api/competitors', () => {
  it('競合アカウントを登録する', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ singleData: null, insertData: { id: 'new-1', competitor_username: 'rival' } }));

    const request = new Request('http://localhost:3000/api/competitors', {
      method: 'POST',
      body: JSON.stringify({ account_id: 'acc-001', competitor_username: 'rival' }),
    });
    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('account_idが未指定の場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/competitors', {
      method: 'POST',
      body: JSON.stringify({ competitor_username: 'rival' }),
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('competitor_usernameが未指定の場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/competitors', {
      method: 'POST',
      body: JSON.stringify({ account_id: 'acc-001' }),
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('重複登録の場合409を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ singleData: { id: 'existing' } }));

    const request = new Request('http://localhost:3000/api/competitors', {
      method: 'POST',
      body: JSON.stringify({ account_id: 'acc-001', competitor_username: 'rival' }),
    });
    const response = await POST(request);
    expect(response.status).toBe(409);
  });
});

describe('DELETE /api/competitors', () => {
  it('指定IDの競合アカウントを削除する', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/competitors?id=del-1');
    const response = await DELETE(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('idが未指定の場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/competitors');
    const response = await DELETE(request);
    expect(response.status).toBe(400);
  });
});
