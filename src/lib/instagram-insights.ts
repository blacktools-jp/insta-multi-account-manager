/**
 * Instagram Graph API インサイト取得ライブラリ
 * アカウント・投稿のインサイトデータを収集するためのユーティリティ
 */
import { AsyncLocalStorage } from 'async_hooks';
import type { SupabaseClient } from '@supabase/supabase-js';

const GRAPH_API_BASE = 'https://graph.facebook.com/v22.0';

// APIリクエストカウンター（リクエストのコンテキスト毎に管理）
export const apiRequestContext = new AsyncLocalStorage<{ count: number }>();

/** 現在のAPIリクエスト回数を取得 */
export function getApiRequestCount(): number {
  const store = apiRequestContext.getStore();
  return store?.count ?? 0;
}

/** APIリクエストカウンターをインクリメント */
function incrementApiRequestCount(): void {
  const store = apiRequestContext.getStore();
  if (store) store.count++;
}

/**
 * アカウント基本情報を取得
 * GET /{ig-user-id}?fields=id,username,name,profile_picture_url,followers_count,follows_count,media_count
 */
export async function fetchAccountInfo(
  igUserId: string,
  token: string
): Promise<{
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  followersCount: number;
  followsCount: number;
  mediaCount: number;
} | null> {
  const fields = 'id,username,name,profile_picture_url,followers_count,follows_count,media_count';
  incrementApiRequestCount();
  const res = await fetch(
    `${GRAPH_API_BASE}/${igUserId}?fields=${fields}&access_token=${token}`
  );
  const data = await res.json();
  if (data.error) {
    console.error(`[fetchAccountInfo] ${igUserId}: ${data.error.message}`);
    return null;
  }
  return {
    id: data.id,
    username: data.username,
    name: data.name,
    avatarUrl: data.profile_picture_url || null,
    followersCount: data.followers_count || 0,
    followsCount: data.follows_count || 0,
    mediaCount: data.media_count || 0,
  };
}

/**
 * アカウント日次インサイトを取得
 * GET /{ig-user-id}/insights?metric=reach,profile_views,website_clicks&period=day&metric_type=total_value
 * ※ v22.0 で impressions は廃止済み
 * ※ follower_count は metric_type=total_value と非互換のため除外（fetchAccountInfoで取得済み）
 * ※ 直近2日分を返す (Instagram APIの仕様)
 */
export async function fetchAccountInsights(
  igUserId: string,
  token: string
): Promise<{
  reach: number;
  profileViews: number;
  websiteClicks: number;
} | null> {
  const metrics = 'reach,profile_views,website_clicks';
  incrementApiRequestCount();
  const res = await fetch(
    `${GRAPH_API_BASE}/${igUserId}/insights?metric=${metrics}&period=day&metric_type=total_value&access_token=${token}`
  );
  const data = await res.json();
  if (data.error) {
    console.error(`[fetchAccountInsights] ${igUserId}: ${data.error.message}`);
    return null;
  }

  const result = { reach: 0, profileViews: 0, websiteClicks: 0 };

  for (const metric of data.data || []) {
    // v22.0 metric_type=total_value returns `total_value: { value: ... }` instead of a values array.
    const value = metric.total_value?.value ?? (metric.values?.[0]?.value ?? 0);
    switch (metric.name) {
      case 'reach': result.reach = value; break;
      case 'profile_views': result.profileViews = value; break;
      case 'website_clicks': result.websiteClicks = value; break;
    }
  }

  return result;
}

/**
 * 最近のメディア一覧を取得
 * GET /{ig-user-id}/media?fields=id,caption,media_type,permalink,thumbnail_url,timestamp&limit={limit}
 *
 * sinceDays が指定された場合:
 * 1. API側 since パラメータ（UNIXタイムスタンプ）を付与して試行
 * 2. since が効かない場合（全件返ってきた等）、クライアント側で timestamp フィルタにフォールバック
 */
export async function fetchRecentMedia(
  igUserId: string,
  token: string,
  limit = 25,
  sinceDays?: number
): Promise<Array<{
  id: string;
  caption: string;
  mediaType: string;
  permalink: string;
  thumbnailUrl: string;
  timestamp: string;
}>> {
  const fields = 'id,caption,media_type,permalink,thumbnail_url,timestamp';
  let url = `${GRAPH_API_BASE}/${igUserId}/media?fields=${fields}&limit=${limit}&access_token=${token}`;

  let sinceTimestamp: number | undefined;
  if (sinceDays && sinceDays > 0) {
    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - sinceDays);
    sinceTimestamp = Math.floor(sinceDate.getTime() / 1000);
    url += `&since=${sinceTimestamp}`;
  }

  incrementApiRequestCount();
  const res = await fetch(url);
  const data = await res.json();
  if (data.error) {
    console.error(`[fetchRecentMedia] ${igUserId}: ${data.error.message}`);
    return [];
  }

  let mediaList = (data.data || []).map((m: Record<string, unknown>) => ({
    id: m.id as string,
    caption: (m.caption as string) || '',
    mediaType: (m.media_type as string) || 'IMAGE',
    permalink: (m.permalink as string) || '',
    thumbnailUrl: (m.thumbnail_url as string) || '',
    timestamp: (m.timestamp as string) || '',
  }));

  // クライアント側フォールバック: since が効かなかった場合に timestamp でフィルタ
  if (sinceDays && sinceDays > 0 && sinceTimestamp) {
    const sinceMs = sinceTimestamp * 1000;
    const beforeCount = mediaList.length;
    mediaList = mediaList.filter((m: { timestamp: string }) => {
      const ts = new Date(m.timestamp).getTime();
      return ts >= sinceMs;
    });
    if (beforeCount > 0 && mediaList.length < beforeCount) {
      console.log(`[fetchRecentMedia] ${igUserId}: クライアント側日付フィルタ適用 ${beforeCount} → ${mediaList.length}件`);
    }
  }

  return mediaList;
}

/**
 * メディア（投稿）のインサイトを取得
 * GET /{ig-media-id}/insights?metric=reach,saved,shares,video_views
 *
 * ※ v22.0 で impressions, plays は廃止済み
 * ※ ストーリーズの場合メトリクスが異なるため、エラーは無視して取得可能なものだけ返す
 * ※ likes/comments は /insights ではなく media フィールドから取得したほうが確実なケースがある
 */
export async function fetchMediaInsights(
  igMediaId: string,
  token: string
): Promise<{
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  videoViews: number;
} | null> {
  // まず likes, comments を基本フィールドから取得
  incrementApiRequestCount();
  const basicRes = await fetch(
    `${GRAPH_API_BASE}/${igMediaId}?fields=like_count,comments_count&access_token=${token}`
  );
  const basicData = await basicRes.json();
  const likeCount = basicData.like_count ?? 0;
  const commentCount = basicData.comments_count ?? 0;

  // インサイトエンドポイントからの追加メトリクス (v22.0対応)
  // video_views は動画専用メトリクスのため、画像/カルーセルではエラーになる → 除外
  const metrics = 'reach,saved,shares';
  incrementApiRequestCount();
  const res = await fetch(
    `${GRAPH_API_BASE}/${igMediaId}/insights?metric=${metrics}&access_token=${token}`
  );
  const data = await res.json();

  const result = {
    reach: 0,
    likes: likeCount,
    comments: commentCount,
    saves: 0,
    shares: 0,
    videoViews: 0,
  };

  if (data.error) {
    // ストーリーズ等でインサイト取得不可の場合はいいね・コメントのみで返す
    console.warn(`[fetchMediaInsights] ${igMediaId}: ${data.error.message}`);
    return result;
  }

  for (const metric of data.data || []) {
    // v22.0 ではメディアインサイトも total_value 形式で返る可能性があるためフォールバック
    const value = metric.total_value?.value ?? (metric.values?.[0]?.value ?? 0);
    switch (metric.name) {
      case 'reach': result.reach = value; break;
      case 'saved': result.saves = value; break;
      case 'shares': result.shares = value; break;
    }
  }

  return result;
}

/**
 * エンゲージメント率を計算
 * (likes + comments + saves + shares) / reach * 100
 */
export function calcEngagementRate(
  likes: number,
  comments: number,
  saves: number,
  shares: number,
  reach: number
): number {
  if (reach <= 0) return 0;
  return parseFloat(((likes + comments + saves + shares) / reach * 100).toFixed(2));
}

/**
 * インサイト収集結果をapi_request_logに記録する共通関数
 * cron経由でも手動即時収集でも同じログ形式で記録する
 */
export async function logInsightCollection(
  supabase: SupabaseClient,
  triggeredBy: string,
  apiCalls: number,
  accountsProcessed: number,
  accountsSucceeded: number
): Promise<void> {
  try {
    await supabase.from('api_request_log').insert({
      triggered_by: triggeredBy,
      request_count: apiCalls,
      accounts_processed: accountsProcessed,
      accounts_succeeded: accountsSucceeded,
    });
  } catch (err) {
    console.error('[logInsightCollection] ログ保存失敗:', err);
  }
}

/**
 * バッチ処理用の遅延関数
 */
export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 1アカウント分のインサイト収集を実行する
 * collect/route.ts から切り出した再利用可能な関数
 * cron/route.ts のキューワーカーからも呼び出される
 */
export async function collectSingleAccount(
  igId: string,
  token: string,
  supabase: SupabaseClient,
  todayStr: string,
  collectDays: number = 3
): Promise<{
  status: 'collected' | 'partial' | 'failed';
  mediaCollected: number;
  apiCalls: number;
  dbErrors: number;
  error?: string;
}> {
  return apiRequestContext.run({ count: 0 }, async () => {
    try {
      // 1. アカウント基本情報
      const info = await fetchAccountInfo(igId, token);
      if (!info) {
        return { status: 'failed', mediaCollected: 0, apiCalls: getApiRequestCount(), dbErrors: 0, error: 'アカウント情報取得失敗' };
      }

      // 2. アカウント日次インサイト
      const insights = await fetchAccountInsights(igId, token);

      // 3. DB保存 (upsert - 同日は上書き)
      let dbErrors = 0;
      const { error: upsertErr1 } = await supabase.from('account_insights_daily').upsert({
        account_id: igId,
        date: todayStr,
        followers_count: info.followersCount,
        follows_count: info.followsCount,
        media_count: info.mediaCount,
        reach: insights?.reach ?? 0,
        profile_views: insights?.profileViews ?? 0,
        website_clicks: insights?.websiteClicks ?? 0,
      }, { onConflict: 'account_id,date' });

      if (upsertErr1) {
        console.error(`[collectSingleAccount] DB Error on account_insights_daily: ${upsertErr1.message}`);
        dbErrors++;
      }

      // 4. accounts テーブルのフォロワー数も更新
      const { error: updateErr } = await supabase.from('accounts').update({
        followers_count: info.followersCount,
        posts_count: info.mediaCount,
        ...(info.avatarUrl ? { avatar_url: info.avatarUrl } : {}),
      }).eq('instagram_id', igId);

      if (updateErr) {
        console.error(`[collectSingleAccount] DB Error on accounts update: ${updateErr.message}`);
        dbErrors++;
      }

      // 5. メディアインサイト収集（日付ベース: デフォルト3日間）
      // limit=50: sinceフィルタと組み合わせて使用。最大APIコールは info(1)+insights(1)+media_list(1)+media(50×2)=103回
      const recentMedia = await fetchRecentMedia(igId, token, 50, collectDays);
      let mediaCollected = 0;

      // パフォーマンス改善: 1件ずつの逐次awaitをやめ、5件ずつのバッチでPromise.all並列化する。
      // 各メディアは ig_media_id で一意に紐づき互いに独立しているため、取得・保存されるデータの中身は変わらない。
      // バッチ間にのみ delay(500) を挟み、過度なRate Limit消費を避けつつ総所要時間を短縮する。
      const MEDIA_BATCH_SIZE = 5;
      for (let i = 0; i < recentMedia.length; i += MEDIA_BATCH_SIZE) {
        const batch = recentMedia.slice(i, i + MEDIA_BATCH_SIZE);

        const batchResults = await Promise.all(batch.map(async (media) => {
          const mediaInsights = await fetchMediaInsights(media.id, token);
          if (!mediaInsights) return { collected: false, dbError: false };

          const er = calcEngagementRate(
            mediaInsights.likes,
            mediaInsights.comments,
            mediaInsights.saves,
            mediaInsights.shares,
            mediaInsights.reach
          );

          const { error: upsertErr2 } = await supabase.from('media_insights').upsert({
            account_id: igId,
            ig_media_id: media.id,
            media_type: media.mediaType,
            caption: media.caption?.substring(0, 2000) || '',
            permalink: media.permalink,
            thumbnail_url: media.thumbnailUrl,
            posted_at: media.timestamp,
            reach: mediaInsights.reach,
            likes: mediaInsights.likes,
            comments: mediaInsights.comments,
            saves: mediaInsights.saves,
            shares: mediaInsights.shares,
            video_views: mediaInsights.videoViews,
            engagement_rate: er,
            fetched_at: new Date().toISOString(),
          }, { onConflict: 'ig_media_id' });

          if (upsertErr2) {
            console.error(`[collectSingleAccount] DB Error on media_insights: ${upsertErr2.message}`);
          }

          return { collected: true, dbError: !!upsertErr2 };
        }));

        for (const r of batchResults) {
          if (!r.collected) continue;
          mediaCollected++;
          if (r.dbError) dbErrors++;
        }

        // 最終バッチの後は待機不要
        if (i + MEDIA_BATCH_SIZE < recentMedia.length) await delay(500);
      }

      return {
        status: dbErrors > 0 ? 'partial' : 'collected',
        mediaCollected,
        apiCalls: getApiRequestCount(),
        dbErrors,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      console.error(`[collectSingleAccount] ${igId}: ${msg}`);
      return { status: 'failed', mediaCollected: 0, apiCalls: getApiRequestCount(), dbErrors: 0, error: msg };
    }
  });
}
