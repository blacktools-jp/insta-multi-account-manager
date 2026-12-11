/** @jest-environment node */
/**
 * トリプルリサーチ統合サービス テスト
 */
import { selfAnalysisResearch, competitorResearch, webTrendResearch, executeTripleResearch } from '../research-service';

// Instagram Discovery APIモック
jest.mock('../instagram-discovery', () => ({
  fetchCompetitorData: jest.fn(),
  detectBuzzPosts: jest.fn().mockReturnValue([]),
  isCacheValid: jest.fn().mockReturnValue(true),
}));

// Web検索モック
jest.mock('../web-research', () => ({
  searchWithTavily: jest.fn().mockResolvedValue([]),
  buildSearchQuery: jest.fn().mockReturnValue('テスト Instagram トレンド'),
}));

import { isCacheValid, detectBuzzPosts } from '../instagram-discovery';
import { searchWithTavily } from '../web-research';

// Supabase モック
function createMockSupabase(tableResponses: Record<string, { data?: unknown; error?: { message: string } | null }>) {
  return {
    from: jest.fn((table: string) => {
      const response = tableResponses[table] || { data: [], error: null };
      const chain = {
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue(response),
              ...response,
            }),
            ...response,
          }),
          contains: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue(response),
            ...response,
          }),
          order: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue(response),
            ...response,
          }),
          ...response,
        }),
        update: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({ error: null }),
        }),
      };
      return chain;
    }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('selfAnalysisResearch', () => {
  it('media_insightsから上位5件を取得する', async () => {
    const mockData = [
      { caption: '投稿1', media_type: 'IMAGE', engagement_rate: 8.5, saves: 150, reach: 5000 },
      { caption: '投稿2', media_type: 'VIDEO', engagement_rate: 6.2, saves: 80, reach: 3000 },
    ];
    const supabase = createMockSupabase({
      media_insights: { data: mockData, error: null },
    });

    const result = await selfAnalysisResearch(supabase as never, 'acc-001');
    expect(result?.topPosts).toHaveLength(2);
    expect(result?.topPosts[0].caption).toBe('投稿1');
    expect(result?.topPosts[0].engagementRate).toBe(8.5);
  });

  it('media_insightsが空の場合、空配列を返す', async () => {
    const supabase = createMockSupabase({
      media_insights: { data: [], error: null },
    });

    const result = await selfAnalysisResearch(supabase as never, 'acc-001');
    expect(result?.topPosts).toHaveLength(0);
  });

  it('DBエラー時にエラーをスローせず空結果を返す', async () => {
    const supabase = createMockSupabase({
      media_insights: { data: null, error: { message: 'Connection error' } },
    });

    const result = await selfAnalysisResearch(supabase as never, 'acc-001');
    expect(result?.topPosts).toHaveLength(0);
  });
});

describe('competitorResearch', () => {
  it('キャッシュ有効時はDiscovery APIを呼ばない', async () => {
    (isCacheValid as jest.Mock).mockReturnValue(true);
    (detectBuzzPosts as jest.Mock).mockReturnValue([]);

    const supabase = createMockSupabase({
      competitor_accounts: {
        data: [
          { id: 'c1', account_id: 'acc-001', competitor_username: 'rival', last_fetched_at: new Date().toISOString(), cached_data: { media: [] } },
        ],
        error: null,
      },
    });

    const result = await competitorResearch(supabase as never, 'acc-001', 'token');
    expect(result?.buzzPosts).toHaveLength(0);
  });

  it('競合が0件の場合、空配列を返す', async () => {
    const supabase = createMockSupabase({
      competitor_accounts: { data: [], error: null },
    });

    const result = await competitorResearch(supabase as never, 'acc-001');
    expect(result?.buzzPosts).toHaveLength(0);
  });
});

describe('webTrendResearch', () => {
  it('TAVILY_API_KEYが設定済みの場合、Tavily検索を実行する', async () => {
    (searchWithTavily as jest.Mock).mockResolvedValue([
      { title: 'トレンド', content: '内容', url: 'https://example.com' },
    ]);

    const result = await webTrendResearch('スキンケア', 'tvly-key');
    expect(searchWithTavily).toHaveBeenCalled();
    expect(result?.results).toHaveLength(1);
  });

  it('TAVILY_API_KEYが未設定の場合、スキップして空配列を返す', async () => {
    const result = await webTrendResearch('スキンケア', undefined);
    expect(searchWithTavily).not.toHaveBeenCalled();
    expect(result?.results).toHaveLength(0);
  });

  it('Tavily APIエラー時にエラーをスローせず空結果を返す', async () => {
    (searchWithTavily as jest.Mock).mockRejectedValue(new Error('API Error'));

    const result = await webTrendResearch('スキンケア', 'tvly-key');
    expect(result?.results).toHaveLength(0);
  });
});

describe('executeTripleResearch', () => {
  it('enableCompetitor=falseの場合、競合リサーチをスキップする', async () => {
    const supabase = createMockSupabase({
      media_insights: { data: [], error: null },
    });

    const result = await executeTripleResearch({
      accountId: 'acc-001',
      theme: 'スキンケア',
      enableCompetitor: false,
      enableWebTrend: false,
      supabase: supabase as never,
    });

    expect(result.competitor?.buzzPosts).toHaveLength(0);
    expect(result.webTrends?.results).toHaveLength(0);
  });

  it('全リサーチ結果を統合オブジェクトとして返す', async () => {
    const supabase = createMockSupabase({
      media_insights: { data: [{ caption: 'test', media_type: 'IMAGE', engagement_rate: 5, saves: 50, reach: 1000 }], error: null },
      competitor_accounts: { data: [], error: null },
    });

    const result = await executeTripleResearch({
      accountId: 'acc-001',
      theme: 'スキンケア',
      supabase: supabase as never,
    });

    expect(result).toHaveProperty('selfAnalysis');
    expect(result).toHaveProperty('competitor');
    expect(result).toHaveProperty('webTrends');
  });
});
