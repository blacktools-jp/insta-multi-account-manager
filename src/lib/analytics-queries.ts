/**
 * /api/analytics の集計ロジックを複数 API から再利用するための純関数群。
 *
 * 背景:
 *   /api/competitors/compare や /api/analytics/correlation 等、新しい API ルートが
 *   既存 /api/analytics と同じ集計ロジックを必要とする。DRY 違反を避けるためここに集約する。
 *
 * 使い分け:
 *   - /api/analytics/route.ts は既存 I/O を保ちつつ内部でこのモジュールを呼ぶ（任意）。
 *   - 新規 API は fetchHandler を介さず、直接この関数を使う。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { extractHashtags } from '@/lib/stats-utils';

/** 任意の Supabase クライアント。getSupabase() の戻り値。 */
type SB = SupabaseClient;

/** YYYY-MM-DD */
export function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 指定日範囲の YYYY-MM-DD 配列 */
export function generateDateRange(start: string, end: string): string[] {
  const out: string[] = [];
  const cur = new Date(start);
  const endD = new Date(end);
  while (cur <= endD) {
    out.push(fmtDate(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

/**
 * アカウント別 × 日次のフォロワー数を取得する。
 * 該当行が 1 件もないアカウントは返却しない。
 */
export interface FollowerDailyRow {
  account_id: string;
  date: string;
  followers_count: number;
}
export async function queryFollowersDaily(
  supabase: SB,
  accountId: string | string[] | null,
  start: string,
  end: string,
): Promise<FollowerDailyRow[]> {
  if (Array.isArray(accountId) && accountId.length === 0) return [];
  let q = supabase
    .from('account_insights_daily')
    .select('account_id, date, followers_count')
    .gte('date', start)
    .lte('date', end)
    .order('date', { ascending: true });
  if (Array.isArray(accountId)) q = q.in('account_id', accountId);
  else if (accountId) q = q.eq('account_id', accountId);
  const { data } = await q;
  return (data || []) as FollowerDailyRow[];
}

/** 指定アカウントの直近フォロワー数 (NULL 許容) */
export async function queryLatestFollowers(
  supabase: SB,
  accountId: string,
): Promise<{ date: string; followers_count: number } | null> {
  const { data } = await supabase
    .from('account_insights_daily')
    .select('date, followers_count')
    .eq('account_id', accountId)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as { date: string; followers_count: number } | null;
}

/** メディアインサイト 1 行（最小限） */
export interface MediaInsightRow {
  account_id: string;
  ig_media_id: string;
  media_type: string | null;
  caption: string | null;
  permalink: string | null;
  thumbnail_url: string | null;
  posted_at: string | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  video_views: number | null;
  engagement_rate: number | null;
}
export async function queryMediaInsights(
  supabase: SB,
  accountId: string | string[] | null,
  start: string,
  end: string,
  limit = 500,
): Promise<MediaInsightRow[]> {
  // accountId が空配列の場合は対象アカウントが無いため結果なしとして早期リターン
  if (Array.isArray(accountId) && accountId.length === 0) return [];
  let q = supabase
    .from('media_insights')
    .select('account_id, ig_media_id, media_type, caption, permalink, thumbnail_url, posted_at, reach, likes, comments, saves, shares, video_views, engagement_rate')
    .gte('posted_at', `${start}T00:00:00`)
    .lte('posted_at', `${end}T23:59:59`);
  // アカウント絞り込みは order/limit より前に適用する（配列の場合は .in() で複数アカウント、テナント分離のため）
  if (Array.isArray(accountId)) q = q.in('account_id', accountId);
  else if (accountId) q = q.eq('account_id', accountId);
  q = q.order('posted_at', { ascending: false }).limit(limit);
  const { data } = await q;
  return (data || []) as MediaInsightRow[];
}

/** 曜日×時間ヒートマップ用の集計結果 */
export interface HeatmapCell {
  dayOfWeek: number;
  hour: number;
  avgER: number;
  avgReach: number;
  count: number;
}
/** posted_at を JST 基準で曜日・時間に集計 */
export function aggregateHeatmap(rows: MediaInsightRow[]): HeatmapCell[] {
  const buckets = new Map<string, { totalER: number; totalReach: number; count: number }>();
  for (const row of rows) {
    if (!row.posted_at) continue;
    const d = new Date(row.posted_at);
    const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const dow = jst.getUTCDay();
    const hour = jst.getUTCHours();
    const key = `${dow}-${hour}`;
    const e = buckets.get(key) || { totalER: 0, totalReach: 0, count: 0 };
    e.totalER += row.engagement_rate || 0;
    e.totalReach += row.reach || 0;
    e.count++;
    buckets.set(key, e);
  }
  const out: HeatmapCell[] = [];
  for (let dow = 0; dow < 7; dow++) {
    for (let hour = 0; hour < 24; hour++) {
      const b = buckets.get(`${dow}-${hour}`);
      out.push({
        dayOfWeek: dow,
        hour,
        avgER: b ? parseFloat((b.totalER / b.count).toFixed(2)) : 0,
        avgReach: b ? Math.round(b.totalReach / b.count) : 0,
        count: b?.count || 0,
      });
    }
  }
  return out;
}

/** 投稿タイプ別集計 */
export interface PostTypeAggregate {
  mediaType: string;
  count: number;
  avgER: number;
  avgReach: number;
  avgLikes: number;
}
export function aggregateByMediaType(rows: MediaInsightRow[]): PostTypeAggregate[] {
  const m = new Map<string, { sumER: number; sumReach: number; sumLikes: number; count: number }>();
  for (const row of rows) {
    const t = (row.media_type || 'UNKNOWN').toUpperCase();
    const e = m.get(t) || { sumER: 0, sumReach: 0, sumLikes: 0, count: 0 };
    e.sumER += row.engagement_rate || 0;
    e.sumReach += row.reach || 0;
    e.sumLikes += row.likes || 0;
    e.count++;
    m.set(t, e);
  }
  return Array.from(m.entries()).map(([mediaType, e]) => ({
    mediaType,
    count: e.count,
    avgER: e.count ? parseFloat((e.sumER / e.count).toFixed(2)) : 0,
    avgReach: e.count ? Math.round(e.sumReach / e.count) : 0,
    avgLikes: e.count ? Math.round(e.sumLikes / e.count) : 0,
  }));
}

/**
 * 投稿本数/週 × 平均エンゲージメント率 の週次集計。
 * 相関分析ビュー用。
 */
export interface WeeklyCadencePoint {
  weekStart: string;
  postCount: number;
  avgER: number;
}
export function aggregateWeeklyCadence(rows: MediaInsightRow[]): WeeklyCadencePoint[] {
  const buckets = new Map<string, { count: number; sumER: number }>();
  for (const row of rows) {
    if (!row.posted_at) continue;
    const d = new Date(row.posted_at);
    const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const dow = jst.getUTCDay();
    const diffToMon = (dow + 6) % 7;
    jst.setUTCDate(jst.getUTCDate() - diffToMon);
    const key = `${jst.getUTCFullYear()}-${String(jst.getUTCMonth() + 1).padStart(2, '0')}-${String(jst.getUTCDate()).padStart(2, '0')}`;
    const e = buckets.get(key) || { count: 0, sumER: 0 };
    e.count++;
    e.sumER += row.engagement_rate || 0;
    buckets.set(key, e);
  }
  return Array.from(buckets.entries())
    .map(([weekStart, e]) => ({
      weekStart,
      postCount: e.count,
      avgER: e.count ? parseFloat((e.sumER / e.count).toFixed(2)) : 0,
    }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/**
 * ハッシュタグ別バズ率ランキング。
 * 同一投稿に含まれる全タグを計上し、バズ = (likes+comments+saves+shares) が
 * その対象集合の平均の 2 倍以上と定義する (detectBuzzPosts と同等方針)。
 */
export interface HashtagBuzzItem {
  hashtag: string;
  postCount: number;
  buzzCount: number;
  buzzRate: number;
  avgER: number;
}
export function rankHashtagBuzz(rows: MediaInsightRow[]): HashtagBuzzItem[] {
  if (rows.length === 0) return [];
  const scoreOf = (r: MediaInsightRow) => (r.likes || 0) + (r.comments || 0) + (r.saves || 0) + (r.shares || 0);
  const avgScore = rows.reduce((s, r) => s + scoreOf(r), 0) / rows.length;
  const threshold = avgScore * 2;

  const map = new Map<string, { posts: number; buzz: number; sumER: number }>();
  for (const row of rows) {
    const tags = extractHashtags(row.caption);
    if (tags.length === 0) continue;
    const isBuzz = threshold > 0 && scoreOf(row) >= threshold;
    for (const tag of new Set(tags)) {
      const e = map.get(tag) || { posts: 0, buzz: 0, sumER: 0 };
      e.posts++;
      if (isBuzz) e.buzz++;
      e.sumER += row.engagement_rate || 0;
      map.set(tag, e);
    }
  }

  return Array.from(map.entries())
    .map(([hashtag, e]) => ({
      hashtag,
      postCount: e.posts,
      buzzCount: e.buzz,
      buzzRate: e.posts ? parseFloat(((e.buzz / e.posts) * 100).toFixed(1)) : 0,
      avgER: e.posts ? parseFloat((e.sumER / e.posts).toFixed(2)) : 0,
    }))
    .filter(r => r.postCount >= 2) // 1回しか使われていないタグはノイズとして除外
    .sort((a, b) => b.buzzRate - a.buzzRate || b.postCount - a.postCount);
}
