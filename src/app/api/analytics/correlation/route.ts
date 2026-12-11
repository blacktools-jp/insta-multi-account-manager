/**
 * 相関分析 API
 * GET /api/analytics/correlation?accountId=xxx&startDate&endDate[&format=csv]
 *
 * 出力:
 *   {
 *     postTypeScatter: [{ mediaType, igMediaId, postedAt, followerDelta, reach, engagementRate }],
 *     weeklyCadence:   { points: [{ weekStart, postCount, avgER }], r, slope, intercept },
 *     heatmap:         [{ dayOfWeek, hour, avgReach, avgER, count }],
 *     hashtagBuzz:     [{ hashtag, postCount, buzzCount, buzzRate, avgER }]
 *   }
 *
 * 背景: 相関分析ビューで散布図・回帰直線・ヒートマップ・ランキングを描画するため、
 *       全 4 ブロックを 1 リクエストで返す。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';
import {
  queryFollowersDaily,
  queryMediaInsights,
  aggregateHeatmap,
  aggregateWeeklyCadence,
  rankHashtagBuzz,
  fmtDate,
} from '@/lib/analytics-queries';
import { linearRegression, pearson } from '@/lib/stats-utils';
import { toCsv, csvResponse } from '@/lib/csv-utils';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const url = new URL(request.url);
  const accountId = url.searchParams.get('accountId');
  const format = url.searchParams.get('format');

  const end = url.searchParams.get('endDate') || fmtDate(new Date());
  const defStart = new Date();
  defStart.setDate(defStart.getDate() - 30);
  const start = url.searchParams.get('startDate') || fmtDate(defStart);

  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  // 相関分析は「投稿タイプ×フォロワー増減」で投稿翌7日のフォロワー変化を見るため、
  // フォロワーデータは期間末+7日まで取得。
  const extendedEnd = new Date(end);
  extendedEnd.setDate(extendedEnd.getDate() + 7);
  const extendedEndStr = fmtDate(extendedEnd);

  // 自テナントのアカウントだけに限定する（指定IDの所有確認＋未指定時の全件露出防止）
  const { data: owned } = await supabase.from('accounts').select('instagram_id').eq('tenant_id', auth.tenantId);
  const ownedIds = (owned || []).map((a: { instagram_id: string }) => a.instagram_id);
  if (accountId && !ownedIds.includes(accountId)) {
    return NextResponse.json({ success: false, error: '対象アカウントが見つかりません' }, { status: 404 });
  }
  const scope = accountId ? accountId : ownedIds;

  const [media, followers] = await Promise.all([
    queryMediaInsights(supabase, scope, start, end, 500),
    queryFollowersDaily(supabase, scope, start, extendedEndStr),
  ]);

  // アカウント別・日付別のフォロワー数マップ
  const followerMap = new Map<string, number>(); // `${accId}_${date}` → followers
  for (const r of followers) followerMap.set(`${r.account_id}_${r.date}`, r.followers_count);

  const allAccountIds = accountId ? [accountId] : Array.from(new Set(media.map(m => m.account_id)));
  const followersByAcc = new Map<string, { date: string; count: number }[]>();
  for (const accId of allAccountIds) {
    const rows = followers
      .filter(r => r.account_id === accId)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(r => ({ date: r.date, count: r.followers_count }));
    followersByAcc.set(accId, rows);
  }

  /** 指定日以前の最新フォロワー数を返す（forward fill） */
  function followersOnOrBefore(accId: string, dateStr: string): number | null {
    const rows = followersByAcc.get(accId);
    if (!rows || rows.length === 0) return null;
    let last: number | null = null;
    for (const r of rows) {
      if (r.date <= dateStr) last = r.count;
      else break;
    }
    return last;
  }

  // ─── (1) 投稿タイプ × フォロワー増減 (投稿日→投稿日+7日) ───
  const postTypeScatter: Array<{
    mediaType: string;
    igMediaId: string;
    postedAt: string;
    followerDelta: number;
    reach: number;
    engagementRate: number;
  }> = [];
  for (const m of media) {
    if (!m.posted_at) continue;
    const baseDate = m.posted_at.slice(0, 10);
    const plus7 = new Date(baseDate);
    plus7.setDate(plus7.getDate() + 7);
    const plus7Str = fmtDate(plus7);
    const before = followersOnOrBefore(m.account_id, baseDate);
    const after = followersOnOrBefore(m.account_id, plus7Str);
    if (before == null || after == null) continue;
    postTypeScatter.push({
      mediaType: (m.media_type || 'UNKNOWN').toUpperCase(),
      igMediaId: m.ig_media_id,
      postedAt: m.posted_at,
      followerDelta: after - before,
      reach: m.reach || 0,
      engagementRate: m.engagement_rate || 0,
    });
  }

  // ─── (2) 投稿本数/週 × 平均ER ───
  const weeklyPoints = aggregateWeeklyCadence(media);
  const xs = weeklyPoints.map(p => p.postCount);
  const ys = weeklyPoints.map(p => p.avgER);
  const reg = linearRegression(xs, ys);
  const r = pearson(xs, ys);

  // ─── (3) 投稿時間帯 ヒートマップ (metricはクライアント側で切替) ───
  const heatmap = aggregateHeatmap(media);

  // ─── (4) ハッシュタグ バズ率ランキング ───
  const hashtagBuzz = rankHashtagBuzz(media).slice(0, 30);

  if (format === 'csv') {
    type Row = { section: string; key: string; value: string | number };
    const rows: Row[] = [];
    rows.push({ section: 'weekly', key: 'pearsonR', value: parseFloat(r.toFixed(3)) });
    rows.push({ section: 'weekly', key: 'slope', value: parseFloat(reg.slope.toFixed(3)) });
    rows.push({ section: 'weekly', key: 'intercept', value: parseFloat(reg.intercept.toFixed(3)) });
    rows.push({ section: 'weekly', key: 'r2', value: parseFloat(reg.r2.toFixed(3)) });
    for (const p of weeklyPoints) {
      rows.push({ section: 'weekly-point', key: `${p.weekStart}_postCount`, value: p.postCount });
      rows.push({ section: 'weekly-point', key: `${p.weekStart}_avgER`, value: p.avgER });
    }
    for (const h of hashtagBuzz) {
      rows.push({ section: 'hashtag', key: `${h.hashtag}_postCount`, value: h.postCount });
      rows.push({ section: 'hashtag', key: `${h.hashtag}_buzzRate`, value: h.buzzRate });
    }
    const csv = toCsv<Row>(rows, [
      { key: 'section', label: 'セクション' },
      { key: 'key', label: 'キー' },
      { key: 'value', label: '値' },
    ]);
    return csvResponse(`correlation_${start}_${end}.csv`, csv);
  }

  return NextResponse.json({
    success: true,
    data: {
      period: { start, end },
      postTypeScatter,
      weeklyCadence: {
        points: weeklyPoints,
        r: parseFloat(r.toFixed(3)),
        slope: parseFloat(reg.slope.toFixed(3)),
        intercept: parseFloat(reg.intercept.toFixed(3)),
        r2: parseFloat(reg.r2.toFixed(3)),
      },
      heatmap,
      hashtagBuzz,
    },
  });
}
