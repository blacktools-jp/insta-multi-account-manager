/**
 * 分析データ取得API
 * GET /api/analytics?type=overview|followers|engagement|media|comparison|posting-times
 *
 * クエリパラメータ:
 *   type: データ種別
 *   accountId: 特定アカウント (省略時は全アカウント)
 *   startDate: 開始日 (YYYY-MM-DD)
 *   endDate: 終了日 (YYYY-MM-DD)
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Supabase クライアント型 (nullチェック済み) */
type SupabaseClient = NonNullable<ReturnType<typeof getSupabase>>;

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'overview';
    const accountId = searchParams.get('accountId');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    const tenantId = auth.tenantId;

    // デフォルト日付: 直近30日
    const now = new Date();
    const utcBase = now.getTime() + (now.getTimezoneOffset() * 60000);
    const jstNow = new Date(utcBase + (9 * 3600000));
    const end = endDate || fmtDate(jstNow);
    const defaultStart = new Date(jstNow);
    defaultStart.setDate(defaultStart.getDate() - 30);
    const start = startDate || fmtDate(defaultStart);

    switch (type) {
      case 'overview':
        return handleOverview(supabase, accountId, start, end, tenantId);
      case 'followers':
        return handleFollowers(supabase, accountId, start, end, tenantId);
      case 'engagement':
        return handleEngagement(supabase, accountId, start, end, tenantId);
      case 'media':
        return handleMedia(supabase, accountId, start, end, tenantId);
      case 'comparison':
        return handleComparison(supabase, tenantId);
      case 'posting-times':
        return handlePostingTimes(supabase, accountId, tenantId);
      default:
        return NextResponse.json({ success: false, error: `不明なtype: ${type}` }, { status: 400 });
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

/** 日付フォーマット (YYYY-MM-DD) */
function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 日付範囲の文字列配列を生成 (例: ["2026-04-03", "2026-04-04"]) */
function generateDateRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const current = new Date(start);
  const endDate = new Date(end);
  while (current <= endDate) {
    dates.push(fmtDate(current));
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

/**
 * アカウントごとの最新フォロワー数を O(N) で集計するヘルパー
 * Map<account_id, { count, date }> を返す
 */
function getLatestFollowersByAccount(
  rows: Array<{ account_id: string; followers_count: number; date: string }>
): Map<string, { count: number; date: string }> {
  const map = new Map<string, { count: number; date: string }>();
  for (const row of rows) {
    const current = map.get(row.account_id);
    if (!current || row.date > current.date) {
      map.set(row.account_id, { count: row.followers_count, date: row.date });
    }
  }
  return map;
}

/** KPIサマリー */
async function handleOverview(supabase: SupabaseClient, accountId: string | null, start: string, end: string, tenantId: string) {
  const { data: accounts } = await supabase.from('accounts').select('instagram_id').eq('tenant_id', tenantId);
  let targetAccounts = (accounts || []).map((a: { instagram_id: string; username?: string }) => a.instagram_id);
  if (accountId) {
    if (!targetAccounts.includes(accountId)) return NextResponse.json({ success: true, data: { totalFollowers: 0, totalFollowersChange: 0, avgEngagementRate: 0, avgEngagementRateChange: 0, totalReach: 0, totalReachChange: 0 } });
    targetAccounts = [accountId];
  }
  if (targetAccounts.length === 0) return NextResponse.json({ success: true, data: { totalFollowers: 0, totalFollowersChange: 0, avgEngagementRate: 0, avgEngagementRateChange: 0, totalReach: 0, totalReachChange: 0 } });
  // 現在期間のデータ
  let currentQuery = supabase
    .from('account_insights_daily').select('*').in('account_id', targetAccounts)
    .gte('date', start)
    .lte('date', end);
  if (accountId) currentQuery = currentQuery.eq('account_id', accountId);
  const { data: currentData } = await currentQuery;

  // 前期間のデータ (同日数分前)
  const daysDiff = Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / (1000 * 60 * 60 * 24));
  const prevEnd = new Date(new Date(start).getTime() - 1 * 24 * 60 * 60 * 1000);
  const prevStart = new Date(prevEnd.getTime() - daysDiff * 24 * 60 * 60 * 1000);

  let prevQuery = supabase
    .from('account_insights_daily').select('*').in('account_id', targetAccounts)
    .gte('date', fmtDate(prevStart))
    .lte('date', fmtDate(prevEnd));
  if (accountId) prevQuery = prevQuery.eq('account_id', accountId);
  const { data: prevData } = await prevQuery;

  const rows = currentData || [];
  const prevRows = prevData || [];

  // 最新日のフォロワー合計 (O(N))
  const latestByAccount = getLatestFollowersByAccount(rows);
  const totalFollowers = Array.from(latestByAccount.values()).reduce((a, b) => a + b.count, 0);

  // 前期間のフォロワー合計 (O(N))
  const prevLatestByAccount = getLatestFollowersByAccount(prevRows);

  // 前期間にデータが存在しないアカウントの補完（Backward Fill: 急激な見かけの増加を防ぐ）
  latestByAccount.forEach((lastValue, accId) => {
    if (!prevLatestByAccount.has(accId)) {
      // 取得済みの現在期間(rows)の中から一番古いデータを取得
      const oldestInCurrent = rows
        .filter((r: Record<string, unknown>) => r.account_id === accId && r.followers_count != null)
        .sort((a: Record<string, unknown>, b: Record<string, unknown>) => (a.date as string).localeCompare(b.date as string))[0];
        
      if (oldestInCurrent) {
        prevLatestByAccount.set(accId, { count: oldestInCurrent.followers_count, date: oldestInCurrent.date });
      } else {
        prevLatestByAccount.set(accId, lastValue);
      }
    }
  });

  const prevTotalFollowers = Array.from(prevLatestByAccount.values()).reduce((a, b) => a + b.count, 0);

  const totalReach = rows.reduce((sum: number, r: { reach: number }) => sum + (r.reach || 0), 0);
  const prevTotalReach = prevRows.reduce((sum: number, r: { reach: number }) => sum + (r.reach || 0), 0);

  // 平均ER (media_insightsテーブルから、対象期間でフィルター)
  let erQuery = supabase.from('media_insights').select('engagement_rate').in('account_id', targetAccounts)
    .gte('posted_at', `${start}T00:00:00`)
    .lte('posted_at', `${end}T23:59:59`);
  if (accountId) erQuery = erQuery.eq('account_id', accountId);
  const { data: erData } = await erQuery;
  const erRows = erData || [];
  const avgER = erRows.length > 0
    ? parseFloat((erRows.reduce((s: number, r: { engagement_rate: number }) => s + (r.engagement_rate || 0), 0) / erRows.length).toFixed(2))
    : 0;

  // 前期間の平均ER
  let prevErQuery = supabase.from('media_insights').select('engagement_rate').in('account_id', targetAccounts)
    .gte('posted_at', `${fmtDate(prevStart)}T00:00:00`)
    .lte('posted_at', `${fmtDate(prevEnd)}T23:59:59`);
  if (accountId) prevErQuery = prevErQuery.eq('account_id', accountId);
  const { data: prevErData } = await prevErQuery;
  const prevErRows = prevErData || [];
  const prevAvgER = prevErRows.length > 0
    ? parseFloat((prevErRows.reduce((s: number, r: { engagement_rate: number }) => s + (r.engagement_rate || 0), 0) / prevErRows.length).toFixed(2))
    : 0;

  const calcChange = (current: number, prev: number) =>
    prev > 0 ? parseFloat(((current - prev) / prev * 100).toFixed(1)) : 0;

  return NextResponse.json({
    success: true,
    data: {
      totalFollowers,
      totalFollowersChange: calcChange(totalFollowers, prevTotalFollowers),
      avgEngagementRate: avgER,
      avgEngagementRateChange: calcChange(avgER, prevAvgER),
      totalReach,
      totalReachChange: calcChange(totalReach, prevTotalReach),
    },
  });
}

/** フォロワー推移 */
async function handleFollowers(supabase: SupabaseClient, accountId: string | null, start: string, end: string, tenantId: string) {
  const { data: accounts } = await supabase.from('accounts').select('instagram_id, username, status').eq('tenant_id', tenantId);
  const nameMap = new Map((accounts || []).map((a: { instagram_id: string; username?: string }) => [a.instagram_id, a.username]));
  let targetAccounts = (accounts || []).map((a: { instagram_id: string; username?: string }) => a.instagram_id);
  if (accountId) {
    if (!targetAccounts.includes(accountId)) return NextResponse.json({ success: true, data: [] });
    targetAccounts = [accountId];
  }
  if (targetAccounts.length === 0) {
    return NextResponse.json({ success: true, data: generateDateRange(start, end).map(date => ({ date })) });
  }
  let query = supabase
    .from('account_insights_daily').select('account_id, date, followers_count').in('account_id', targetAccounts)
    .gte('date', start)
    .lte('date', end)
    .order('date', { ascending: true });
  if (accountId) query = query.eq('account_id', accountId);
  const { data } = await query;

  // アカウント名マッピングと対象アカウント一覧
  

  const dates = generateDateRange(start, end);
  const chartData: Record<string, unknown>[] = dates.map(date => ({ date }));

  for (const accId of targetAccounts) {
    const accData = (data || []).filter((row: Record<string, unknown>) => row.account_id === accId);
    if (accData.length === 0) continue; // 対象期間にデータが一切ないアカウントは無視

    const name = nameMap.get(accId) || accId;
    
    // forward/backward fillのための初期値（最初に取れたフォロワー数を過去にも適用）
    const firstData = accData.find((d: Record<string, unknown>) => d.followers_count != null);
    let lastValue: number = firstData ? (firstData.followers_count as number) : 0;

    for (const dataPoint of chartData) {
      const row = accData.find((d: Record<string, unknown>) => d.date === dataPoint.date);
      if (row && row.followers_count != null) {
        lastValue = row.followers_count as number;
      }
      dataPoint[name] = lastValue;
    }
  }

  return NextResponse.json({ success: true, data: chartData });
}

/** エンゲージメント推移 */
async function handleEngagement(supabase: SupabaseClient, accountId: string | null, start: string, end: string, tenantId: string) {
  const { data: accounts } = await supabase.from('accounts').select('instagram_id').eq('tenant_id', tenantId);
  let targetAccounts = (accounts || []).map((a: { instagram_id: string; username?: string }) => a.instagram_id);
  if (accountId) targetAccounts = targetAccounts.filter((id: string) => id === accountId);
  if (targetAccounts.length === 0) {
    return NextResponse.json({ success: true, data: generateDateRange(start, end).map(date => ({ date, reach: 0, profileViews: 0 })) });
  }
  let query = supabase
    .from('account_insights_daily').select('date, reach, profile_views').in('account_id', targetAccounts)
    .gte('date', start)
    .lte('date', end)
    .order('date', { ascending: true });
  if (accountId) query = query.eq('account_id', accountId);
  const { data } = await query;

  const dates = generateDateRange(start, end);
  const chartData = dates.map(date => ({ date, reach: 0, profileViews: 0 }));

  for (const row of data || []) {
    const dataPoint = chartData.find(d => d.date === row.date);
    if (dataPoint) {
      dataPoint.reach += row.reach || 0;
      dataPoint.profileViews += row.profile_views || 0;
    }
  }

  return NextResponse.json({ success: true, data: chartData });
}

/** 投稿別パフォーマンス */
async function handleMedia(supabase: SupabaseClient, accountId: string | null, start: string, end: string, tenantId: string) {
  const { data: accs } = await supabase.from('accounts').select('instagram_id').eq('tenant_id', tenantId);
  let targetAccounts = (accs || []).map((a: { instagram_id: string; username?: string }) => a.instagram_id);
  if (accountId) targetAccounts = targetAccounts.filter((id: string) => id === accountId);
  if (targetAccounts.length === 0) return NextResponse.json({ success: true, data: [] });
  let query = supabase
    .from('media_insights').select('*').in('account_id', targetAccounts)
    .gte('posted_at', `${start}T00:00:00`)
    .lte('posted_at', `${end}T23:59:59`)
    .order('posted_at', { ascending: false })
    .limit(100);
  if (accountId) query = query.eq('account_id', accountId);
  const { data } = await query;

  // アカウント名マッピング
  const { data: accounts } = await supabase.from('accounts').select('instagram_id, username');
  const nameMap = new Map((accounts || []).map((a: { instagram_id: string; username: string }) => [a.instagram_id, a.username]));

  const mediaData = (data || []).map((row: Record<string, unknown>) => ({
    id: row.id,
    accountId: row.account_id,
    username: nameMap.get(row.account_id as string) || row.account_id,
    igMediaId: row.ig_media_id,
    mediaType: row.media_type,
    caption: row.caption,
    permalink: row.permalink,
    thumbnailUrl: row.thumbnail_url,
    postedAt: row.posted_at,
    reach: row.reach,
    likes: row.likes,
    comments: row.comments,
    saves: row.saves,
    shares: row.shares,
    videoViews: row.video_views,
    engagementRate: row.engagement_rate,
  }));

  return NextResponse.json({ success: true, data: mediaData });
}

/**
 * アカウント比較
 * N+1問題を解消: ループ内クエリではなくバッチ3クエリ + JS集計
 */
async function handleComparison(supabase: SupabaseClient, tenantId: string) {
  // 1. テナント内のアカウント情報
  const { data: accounts } = await supabase.from('accounts').select('instagram_id, username, display_name, avatar_url, status, category').eq('tenant_id', tenantId);
  if (!accounts || accounts.length === 0) return NextResponse.json({ success: true, data: [] });

  // テナント内アカウントのIDのみに絞り込む（他 handleXxx と同様のパターン。DBスキャン量とテナント混入を削減）
  const targetAccounts = accounts.map((a: { instagram_id: string }) => a.instagram_id);

  // 2. 全アカウントの最新インサイト (1クエリ)
  const { data: allInsights } = await supabase
    .from('account_insights_daily')
    .select('account_id, date, followers_count, reach, profile_views')
    .in('account_id', targetAccounts)
    .order('date', { ascending: false });

  // アカウントごとの最新インサイトを抽出 (O(N))
  const latestInsightMap = new Map<string, { followers_count: number; reach: number; profile_views: number }>();
  for (const row of allInsights || []) {
    if (!latestInsightMap.has(row.account_id)) {
      latestInsightMap.set(row.account_id, {
        followers_count: row.followers_count,
        reach: row.reach,
        profile_views: row.profile_views,
      });
    }
  }

  // 3. 全アカウントの直近25件のER (1クエリ)
  const { data: allER } = await supabase
    .from('media_insights')
    .select('account_id, engagement_rate')
    .in('account_id', targetAccounts)
    .order('posted_at', { ascending: false });

  // アカウントごとに最大25件のERを集計 (O(N))
  const erMap = new Map<string, { total: number; count: number }>();
  for (const row of allER || []) {
    const existing = erMap.get(row.account_id) || { total: 0, count: 0 };
    if (existing.count < 25) {
      existing.total += row.engagement_rate || 0;
      existing.count++;
      erMap.set(row.account_id, existing);
    }
  }

  // 4. 全アカウントの直近30日投稿数 (1クエリ)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const { data: recentPosts } = await supabase
    .from('media_insights')
    .select('account_id')
    .in('account_id', targetAccounts)
    .gte('posted_at', thirtyDaysAgo.toISOString());

  // アカウントごとの投稿数を集計 (O(N))
  const postCountMap = new Map<string, number>();
  for (const row of recentPosts || []) {
    postCountMap.set(row.account_id, (postCountMap.get(row.account_id) || 0) + 1);
  }

  // 5. 結果を組み立て
  const comparisonData = accounts.map((acc) => {
    const latest = latestInsightMap.get(acc.instagram_id);
    const er = erMap.get(acc.instagram_id);
    const avgER = er && er.count > 0 ? parseFloat((er.total / er.count).toFixed(2)) : 0;

    return {
      accountId: acc.instagram_id,
      username: acc.username,
      displayName: acc.display_name,
      avatarUrl: acc.avatar_url,
      status: acc.status,
      category: acc.category,
      followersCount: latest?.followers_count ?? 0,
      reach: latest?.reach ?? 0,
      profileViews: latest?.profile_views ?? 0,
      avgEngagementRate: avgER,
      recentPostCount: postCountMap.get(acc.instagram_id) || 0,
    };
  });

  // フォロワー数降順ソート
  comparisonData.sort((a, b) => b.followersCount - a.followersCount);

  return NextResponse.json({ success: true, data: comparisonData });
}

/** 投稿時間帯別パフォーマンス (ヒートマップ用) */
async function handlePostingTimes(supabase: SupabaseClient, accountId: string | null, tenantId: string) {
  const { data: accs } = await supabase.from('accounts').select('instagram_id').eq('tenant_id', tenantId);
  let targetAccounts = (accs || []).map((a: { instagram_id: string; username?: string }) => a.instagram_id);
  if (accountId) targetAccounts = targetAccounts.filter((id: string) => id === accountId);
  if (targetAccounts.length === 0) {
    const matrix = [];
    for (let dow = 0; dow < 7; dow++) {
      for (let hour = 0; hour < 24; hour++) {
        matrix.push({ dayOfWeek: dow, hour, avgER: 0, avgReach: 0, count: 0 });
      }
    }
    return NextResponse.json({ success: true, data: matrix });
  }
  let query = supabase.from('media_insights').select('posted_at, engagement_rate, reach').in('account_id', targetAccounts);
  if (accountId) query = query.eq('account_id', accountId);
  const { data } = await query;

  // 曜日(0-6) × 時間帯(0-23) のマトリクスを作成
  const matrix: { dayOfWeek: number; hour: number; avgER: number; avgReach: number; count: number }[] = [];
  const buckets = new Map<string, { totalER: number; totalReach: number; count: number }>();

  for (const row of data || []) {
    if (!row.posted_at) continue;
    const d = new Date(row.posted_at);
    // JST変換
    const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const dow = jst.getUTCDay();
    const hour = jst.getUTCHours();
    const key = `${dow}-${hour}`;
    const existing = buckets.get(key) || { totalER: 0, totalReach: 0, count: 0 };
    existing.totalER += row.engagement_rate || 0;
    existing.totalReach += row.reach || 0;
    existing.count++;
    buckets.set(key, existing);
  }

  for (let dow = 0; dow < 7; dow++) {
    for (let hour = 0; hour < 24; hour++) {
      const bucket = buckets.get(`${dow}-${hour}`);
      matrix.push({
        dayOfWeek: dow,
        hour,
        avgER: bucket ? parseFloat((bucket.totalER / bucket.count).toFixed(2)) : 0,
        avgReach: bucket ? Math.round(bucket.totalReach / bucket.count) : 0,
        count: bucket?.count || 0,
      });
    }
  }

  return NextResponse.json({ success: true, data: matrix });
}
