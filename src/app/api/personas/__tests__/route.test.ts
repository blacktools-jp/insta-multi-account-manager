/** @jest-environment node */
/**
 * ペルソナ CRUD API テスト
 */
import { GET, POST, PATCH, DELETE } from '../route';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

jest.mock('@/lib/instagram', () => ({
  getSupabase: jest.fn(),
}));

jest.mock('@/lib/auth', () => ({
  getAuthContext: jest.fn(),
  authorizeTenantContext: (ctx: unknown) => ctx,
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
  insertData?: unknown;
  updateData?: unknown;
  deleteError?: { message: string } | null;
  selectError?: { message: string } | null;
  insertError?: { message: string } | null;
  updateError?: { message: string } | null;
} = {}) {
  const { selectData = [], insertData = { id: 'new-id' }, updateData = { id: 'upd-id' }, deleteError = null, selectError = null, insertError = null, updateError = null } = options;

  // 再帰的チェーン: eq/order/contains/limit すべてが同じbuilderを返す
  const selectBuilder: Record<string, jest.Mock> = {};
  selectBuilder.eq = jest.fn().mockReturnValue(selectBuilder);
  selectBuilder.order = jest.fn().mockResolvedValue({ data: selectData, error: selectError });
  selectBuilder.contains = jest.fn().mockReturnValue({
    limit: jest.fn().mockResolvedValue({ data: selectData, error: selectError }),
  });
  selectBuilder.single = jest.fn().mockResolvedValue({ data: selectData, error: selectError });

  // update: .eq().eq().select().single()
  const updateBuilder: Record<string, jest.Mock> = {};
  updateBuilder.eq = jest.fn().mockReturnValue(updateBuilder);
  updateBuilder.select = jest.fn().mockReturnValue({
    single: jest.fn().mockResolvedValue({ data: updateData, error: updateError }),
  });

  // delete: .eq().eq() → resolves
  const deleteBuilder: Record<string, jest.Mock> = {};
  deleteBuilder.eq = jest.fn().mockImplementation(() => {
    deleteBuilder.then = jest.fn((resolve: (v: unknown) => void) => resolve({ error: deleteError }));
    return deleteBuilder;
  });
  // delete のチェーン終端で await した場合に対応
  Object.assign(deleteBuilder, { then: jest.fn((resolve: (v: unknown) => void) => resolve({ error: deleteError })) });

  return {
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue(selectBuilder),
      insert: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({ data: insertData, error: insertError }),
        }),
      }),
      update: jest.fn().mockReturnValue(updateBuilder),
      delete: jest.fn().mockReturnValue(deleteBuilder),
    }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  (getAuthContext as jest.Mock).mockResolvedValue(mockAuthContext);
});

describe('GET /api/personas', () => {
  it('全ペルソナ一覧を返す', async () => {
    const mockData = [{ id: '1', name: 'テストペルソナ' }];
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ selectData: mockData }));

    const request = new Request('http://localhost:3000/api/personas');
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data).toEqual(mockData);
  });

  it('DB未設定の場合500を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(null);

    const request = new Request('http://localhost:3000/api/personas');
    const response = await GET(request);
    expect(response.status).toBe(500);
  });

  it('ペルソナが0件の場合、空配列を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ selectData: [] }));

    const request = new Request('http://localhost:3000/api/personas');
    const response = await GET(request);
    const json = await response.json();

    expect(json.data).toEqual([]);
  });
});

describe('POST /api/personas', () => {
  it('新規ペルソナを作成して返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ insertData: { id: 'new-123', name: 'テスト' } }));

    const request = new Request('http://localhost:3000/api/personas', {
      method: 'POST',
      body: JSON.stringify({ name: 'テスト', account_ids: ['acc-001'] }),
    });
    const response = await POST(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.id).toBe('new-123');
  });

  it('nameが未指定の場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/personas', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('account_idsが配列でない場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/personas', {
      method: 'POST',
      body: JSON.stringify({ name: 'テスト', account_ids: 'not-array' }),
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('DB保存エラー時に500を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ insertError: { message: 'Insert failed' } }));

    const request = new Request('http://localhost:3000/api/personas', {
      method: 'POST',
      body: JSON.stringify({ name: 'テスト' }),
    });
    const response = await POST(request);
    expect(response.status).toBe(500);
  });
});

describe('PATCH /api/personas', () => {
  it('既存ペルソナを更新する', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ updateData: { id: 'upd-1', name: '更新済み' } }));

    const request = new Request('http://localhost:3000/api/personas', {
      method: 'PATCH',
      body: JSON.stringify({ id: 'upd-1', name: '更新済み' }),
    });
    const response = await PATCH(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('idが未指定の場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/personas', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'テスト' }),
    });
    const response = await PATCH(request);
    expect(response.status).toBe(400);
  });
});

describe('DELETE /api/personas', () => {
  it('指定IDのペルソナを削除する', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/personas?id=del-1');
    const response = await DELETE(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('idが未指定の場合400を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase());

    const request = new Request('http://localhost:3000/api/personas');
    const response = await DELETE(request);
    expect(response.status).toBe(400);
  });

  it('DB削除エラー時に500を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({ deleteError: { message: 'Delete failed' } }));

    const request = new Request('http://localhost:3000/api/personas?id=del-1');
    const response = await DELETE(request);
    expect(response.status).toBe(500);
  });
});
