/** @jest-environment node */
/**
 * /api/analytics ルートのテスト
 * Supabase をモックして各 type パラメータの動作を検証
 */
import { GET } from '@/app/api/analytics/route';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

jest.mock('@/lib/instagram', () => ({
  getConfig: jest.fn().mockReturnValue({}),
  getSupabase: jest.fn(),
  getMetaToken: jest.fn(),
}));

jest.mock('@/lib/auth', () => ({
  getAuthContext: jest.fn(),
}));

const mockAuthContext = {
  userId: 'test-user',
  email: 'test@example.com',
  tenantId: 'tenant-test',
  tenantRole: 'admin',
  accessToken: 'test-token',
  memberships: [{ tenantId: 'tenant-test', role: 'admin' }],
};

/** チェーン可能なモック Supabase クエリビルダーを生成 */
function createMockSupabase(tableResponses: Record<string, { data?: unknown; count?: number; error?: unknown }>) {
  const builder = {
    from: jest.fn((table: string) => {
      const response = tableResponses[table] || { data: [], error: null };
      // 再帰的チェーン: eq/gte/lte/order/select/limit すべてが同じbuilderを返す
      const chain: Record<string, jest.Mock> = {};
      chain.select = jest.fn().mockReturnValue(chain);
      chain.eq = jest.fn().mockReturnValue(chain);
      chain.gte = jest.fn().mockReturnValue(chain);
      chain.lte = jest.fn().mockReturnValue(chain);
      chain.order = jest.fn().mockReturnValue(chain);
      chain.limit = jest.fn().mockResolvedValue(response);
      // awaiting the chain itself (terminal methods)
      chain.then = jest.fn((resolve: (v: unknown) => void) => resolve(response));
      return chain;
    }),
  };
  return builder;
}

describe('Analytics API Route - GET', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthContext as jest.Mock).mockResolvedValue(mockAuthContext);
  });

  it('DB未設定の場合は500エラーを返すこと', async () => {
    (getSupabase as jest.Mock).mockReturnValue(null);
    const request = new Request('http://localhost:3000/insta-manager/api/analytics?type=overview');
    const response = await GET(request);
    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json.success).toBe(false);
    expect(json.error).toBe('DB未設定');
  });

  it('不明なtypeの場合は400エラーを返すこと', async () => {
    const mockSupabase = createMockSupabase({});
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics?type=unknown');
    const response = await GET(request);
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toContain('不明なtype');
  });

  it('overview: データなしの場合でもKPIが0で返ること', async () => {
    const mockSupabase = createMockSupabase({
      account_insights_daily: { data: [], error: null },
      media_insights: { data: [], error: null },
    });
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics?type=overview');
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.totalFollowers).toBe(0);
    expect(json.data.avgEngagementRate).toBe(0);
    expect(json.data.totalReach).toBe(0);
    // v22.0でimpressionsは廃止のためレスポンスに含まれない
    expect(json.data.totalImpressions).toBeUndefined();
  });

  it('overview: 他テナントaccountIdはテナント内アカウントと一致せずデータを返さないこと', async () => {
    const mockSupabase = createMockSupabase({
      accounts: { data: [{ instagram_id: 'owned-account' }], error: null },
      account_insights_daily: { data: [], error: null },
      media_insights: { data: [], error: null },
    });
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics?type=overview&accountId=foreign-account');
    const response = await GET(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.data.totalFollowers).toBe(0);
    expect(json.data.totalReach).toBe(0);
  });

  it('followers: 空データでも正常応答すること', async () => {
    const mockSupabase = createMockSupabase({
      account_insights_daily: { data: [], error: null },
      accounts: { data: [], error: null },
    });
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics?type=followers');
    const response = await GET(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(Array.isArray(json.data)).toBe(true);
    expect(json.data.length).toBeGreaterThan(0);
  });

  it('posting-times: ヒートマップデータ (7曜日×24時間) を返すこと', async () => {
    const mockSupabase = createMockSupabase({
      media_insights: { data: [], error: null },
    });
    (getSupabase as jest.Mock).mockReturnValue(mockSupabase);

    const request = new Request('http://localhost:3000/insta-manager/api/analytics?type=posting-times');
    const response = await GET(request);
    const json = await response.json();

    expect(json.success).toBe(true);
    // 7日 × 24時間 = 168 セル
    expect(json.data).toHaveLength(168);
    // 各セルのフィールド確認
    expect(json.data[0]).toHaveProperty('dayOfWeek');
    expect(json.data[0]).toHaveProperty('hour');
    expect(json.data[0]).toHaveProperty('avgER');
    expect(json.data[0]).toHaveProperty('count');
  });
});
