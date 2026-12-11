/** @jest-environment node */
/**
 * おすすめ投稿時間帯 API テスト
 * GET /api/analytics/best-times
 */
import { GET } from '../route';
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

/** チェーン可能な Supabase モックを生成 */
function createMockSupabase(tableResponses: Record<string, { data?: unknown; error?: unknown }>) {
  const builder = {
    from: jest.fn((table: string) => {
      const response = tableResponses[table] || { data: [], error: null };
      const chain: Record<string, jest.Mock> = {};
      chain.select = jest.fn().mockReturnValue(chain);
      chain.eq = jest.fn().mockReturnValue(chain);
      chain.in = jest.fn().mockReturnValue(chain);
      chain.gte = jest.fn().mockReturnValue(chain);
      chain.lte = jest.fn().mockReturnValue(chain);
      chain.order = jest.fn().mockReturnValue(chain);
      chain.limit = jest.fn().mockResolvedValue(response);
      chain.maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
      // then で await 対応（チェーン自体が Promise を返す）
      chain.then = jest.fn((resolve: (v: unknown) => void) => resolve(response));
      return chain;
    }),
  };
  return builder;
}

/** 10件以上の投稿インサイトモックデータを生成 */
function generateMockInsights(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    account_id: 'acc-001',
    ig_media_id: `media-${i}`,
    media_type: 'IMAGE',
    caption: `テスト投稿 ${i}`,
    permalink: null,
    thumbnail_url: null,
    // 水曜21時(JST)に相当する UTC 時刻を投稿時刻として設定
    // 水曜 21:00 JST = UTC 12:00、UTC getUTCDay()=3(水)
    posted_at: `2026-01-01T12:00:00Z`,
    reach: 1000 + i * 10,
    likes: 50 + i,
    comments: 5,
    saves: 10,
    shares: 2,
    video_views: null,
    engagement_rate: 5.0 + (i % 5) * 0.5,
  }));
}

describe('GET /api/analytics/best-times', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthContext as jest.Mock).mockResolvedValue(mockAuthContext);
  });

  it('未認証の場合は401を返す', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue(null);
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({}));

    const request = new Request('http://localhost:3000/api/analytics/best-times');
    const response = await GET(request);

    expect(response.status).toBe(401);
    const json = await response.json();
    expect(json.success).toBe(false);
  });

  it('tenantId が null の場合は401を返す', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue({ ...mockAuthContext, tenantId: null });
    (getSupabase as jest.Mock).mockReturnValue(createMockSupabase({}));

    const request = new Request('http://localhost:3000/api/analytics/best-times');
    const response = await GET(request);

    expect(response.status).toBe(401);
  });

  it('DB未設定の場合は500を返す', async () => {
    (getSupabase as jest.Mock).mockReturnValue(null);

    const request = new Request('http://localhost:3000/api/analytics/best-times');
    const response = await GET(request);

    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json.success).toBe(false);
    expect(json.error).toBe('DB未設定');
  });

  it('投稿数が10件未満の場合は insufficient_data フラグを返す', async () => {
    // 9件のインサイトデータ
    const fewInsights = generateMockInsights(9);
    (getSupabase as jest.Mock).mockReturnValue(
      createMockSupabase({
        accounts: { data: [{ instagram_id: 'acc-001' }], error: null },
        media_insights: { data: fewInsights, error: null },
      }),
    );

    const request = new Request('http://localhost:3000/api/analytics/best-times');
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.insufficient_data).toBe(true);
    expect(json.data).toHaveLength(0);
    expect(json.message).toContain('10投稿以上');
  });

  it('投稿数が10件以上の場合は上位5スロットを返す', async () => {
    // 15件のインサイトデータ
    const insights = generateMockInsights(15);
    (getSupabase as jest.Mock).mockReturnValue(
      createMockSupabase({
        accounts: { data: [{ instagram_id: 'acc-001' }], error: null },
        media_insights: { data: insights, error: null },
      }),
    );

    const request = new Request('http://localhost:3000/api/analytics/best-times');
    const response = await GET(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.insufficient_data).toBe(false);
    // 上位5スロット（サンプル数が少ないため1スロットのみになる場合あり）
    expect(json.data.length).toBeGreaterThanOrEqual(1);
    expect(json.data.length).toBeLessThanOrEqual(5);

    // 各スロットの構造確認
    const slot = json.data[0];
    expect(slot).toHaveProperty('dayOfWeek');
    expect(slot).toHaveProperty('dayLabel');
    expect(slot).toHaveProperty('hour');
    expect(slot).toHaveProperty('label');
    expect(slot).toHaveProperty('avgER');
    expect(slot).toHaveProperty('avgReach');
    expect(slot).toHaveProperty('count');
    expect(slot).toHaveProperty('score');
    // 最上位スロットのスコアは100
    expect(slot.score).toBe(100);
  });

  it('accountId が指定された場合、テナント所属確認を行う（存在しない場合404）', async () => {
    // accountsテーブルに対象アカウントなし
    (getSupabase as jest.Mock).mockReturnValue(
      createMockSupabase({
        accounts: { data: [], error: null },
        media_insights: { data: [], error: null },
      }),
    );

    const request = new Request(
      'http://localhost:3000/api/analytics/best-times?accountId=nonexistent',
    );
    const response = await GET(request);

    expect(response.status).toBe(404);
    const json = await response.json();
    expect(json.success).toBe(false);
  });

  it('meta フィールドにサンプル数が含まれる', async () => {
    const insights = generateMockInsights(12);
    (getSupabase as jest.Mock).mockReturnValue(
      createMockSupabase({
        accounts: { data: [{ instagram_id: 'acc-001' }], error: null },
        media_insights: { data: insights, error: null },
      }),
    );

    const request = new Request('http://localhost:3000/api/analytics/best-times');
    const response = await GET(request);
    const json = await response.json();

    expect(json.meta).toBeDefined();
    expect(json.meta.totalSamples).toBe(12);
    expect(json.meta.analyzedDays).toBe(180);
  });
});
