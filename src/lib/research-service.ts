/**
 * トリプルリサーチ統合サービス
 * 自己分析・競合分析・Webトレンドの3方向リサーチを統合管理
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchCompetitorData, detectBuzzPosts, isCacheValid, type CompetitorMedia } from './instagram-discovery';
import { searchWithTavily, buildSearchQuery, type WebSearchResult } from './web-research';
import type { ResearchData } from './ai-prompt-builder';

/** リサーチ実行オプション */
export interface ResearchOptions {
  accountId: string;
  theme: string;
  enableCompetitor?: boolean;
  enableWebTrend?: boolean;
  supabase: SupabaseClient;
  metaToken?: string;
  tavilyApiKey?: string;
}

/**
 * 自己分析リサーチ: media_insightsから保存率・ER上位5件を取得
 */
export async function selfAnalysisResearch(
  supabase: SupabaseClient,
  accountId: string
): Promise<ResearchData['selfAnalysis']> {
  try {
    const { data, error } = await supabase
      .from('media_insights')
      .select('caption, media_type, engagement_rate, saves, reach')
      .eq('account_id', accountId)
      .order('engagement_rate', { ascending: false })
      .limit(5);

    if (error) {
      console.error('[selfAnalysisResearch] DBエラー:', error.message);
      return { topPosts: [] };
    }

    const topPosts = (data || []).map((row: Record<string, unknown>) => ({
      caption: (row.caption as string) || '',
      mediaType: (row.media_type as string) || '',
      engagementRate: (row.engagement_rate as number) || 0,
      saves: (row.saves as number) || 0,
      reach: (row.reach as number) || 0,
    }));

    return { topPosts };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[selfAnalysisResearch] エラー:', msg);
    return { topPosts: [] };
  }
}

/**
 * 競合リサーチ: competitor_accountsのキャッシュから競合バズ投稿を抽出
 */
export async function competitorResearch(
  supabase: SupabaseClient,
  accountId: string,
  metaToken?: string
): Promise<ResearchData['competitor']> {
  try {
    const { data: competitors, error } = await supabase
      .from('competitor_accounts')
      .select('*')
      .eq('account_id', accountId);

    if (error || !competitors || competitors.length === 0) {
      return { buzzPosts: [] };
    }

    const allBuzzPosts: Array<{
      caption: string;
      likeCount: number;
      commentsCount: number;
      username: string;
    }> = [];

    for (const comp of competitors) {
      let mediaData: CompetitorMedia[] = [];

      // キャッシュ有効ならキャッシュから取得
      if (isCacheValid(comp.last_fetched_at, comp.cached_data)) {
        mediaData = comp.cached_data?.media || [];
      } else if (metaToken && comp.competitor_username) {
        // キャッシュ無効なら Discovery API で再取得
        const freshData = await fetchCompetitorData(accountId, comp.competitor_username, metaToken);
        if (freshData) {
          mediaData = freshData.media;
          // キャッシュ更新
          await supabase
            .from('competitor_accounts')
            .update({
              cached_data: freshData,
              competitor_ig_id: comp.competitor_ig_id || null,
              last_fetched_at: new Date().toISOString(),
            })
            .eq('id', comp.id);
        }
      }

      // バズ投稿検出
      const buzzPosts = detectBuzzPosts(mediaData);
      for (const bp of buzzPosts) {
        allBuzzPosts.push({
          caption: bp.caption,
          likeCount: bp.likeCount,
          commentsCount: bp.commentsCount,
          username: comp.competitor_username,
        });
      }
    }

    // スコア降順でソートし上位5件を返す
    allBuzzPosts.sort((a, b) => (b.likeCount + b.commentsCount) - (a.likeCount + a.commentsCount));
    return { buzzPosts: allBuzzPosts.slice(0, 5) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[competitorResearch] エラー:', msg);
    return { buzzPosts: [] };
  }
}

/**
 * Webトレンドリサーチ: Tavily APIでテーマ関連の最新トレンドを検索
 */
export async function webTrendResearch(
  theme: string,
  tavilyApiKey?: string
): Promise<ResearchData['webTrends']> {
  if (!tavilyApiKey) {
    return { results: [] };
  }

  try {
    const query = buildSearchQuery(theme);
    const results: WebSearchResult[] = await searchWithTavily(tavilyApiKey, query, 5);
    return { results };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[webTrendResearch] エラー:', msg);
    return { results: [] };
  }
}

/**
 * トリプルリサーチを統合実行する（並列）
 */
export async function executeTripleResearch(options: ResearchOptions): Promise<ResearchData> {
  const promises: [
    Promise<ResearchData['selfAnalysis']>,
    Promise<ResearchData['competitor']>,
    Promise<ResearchData['webTrends']>,
  ] = [
    selfAnalysisResearch(options.supabase, options.accountId),
    options.enableCompetitor !== false
      ? competitorResearch(options.supabase, options.accountId, options.metaToken)
      : Promise.resolve({ buzzPosts: [] }),
    options.enableWebTrend !== false
      ? webTrendResearch(options.theme, options.tavilyApiKey)
      : Promise.resolve({ results: [] }),
  ];

  const [selfAnalysis, competitor, webTrends] = await Promise.all(promises);

  return {
    selfAnalysis,
    competitor,
    webTrends,
  };
}
