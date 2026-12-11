/**
 * 競合ベンチマーク比較 API
 * GET /api/competitors/compare?accountId=xxx&ids=uuid1,uuid2&startDate&endDate[&format=csv]
 *
 * 背景:
 *   競合ベンチマーク画面の 4 タブ (フォロワー推移/投稿頻度/ER比較/ハッシュタグ・時間帯)
 *   を 1 リクエストで取得し、画面側の往復を減らす。
 *
 * 出力 (JSON):
 *   {
 *     followerSeries:   [{ date, [key]: number, ... }],  // key=username
 *     cadenceBars:      [{ username, postsPerWeek, postCount, periodDays }],
 *     engagementRows:   [{ username, followers, avgER, avgLikes, postCount }],
 *     hashtagOverlap:   [{ username, top: [{ hashtag, count }] }],
 *     postingTimeline:  [{ username, dow, hour, count }]
 *   }
 *
 * format=csv:  cadenceBars + engagementRows をフラット CSV でダウンロード可能にする。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';
import type { SupabaseClient } from '@supabase/supabase-js';
import { queryFollowersDaily, queryMediaInsights, generateDateRange } from '@/lib/analytics-queries';
import { extractHashtags } from '@/lib/stats-utils';
import { toCsv, csvResponse } from '@/lib/csv-utils';

export const dynamic = 'force-dynamic';

type SB = SupabaseClient;

interface CompetitorSnapshotRow {
  competitor_id: string;
  snapshot_date: string;
  followers_count: number | null;
  media_count: number | null;
  avg_likes: number | null;
  avg_comments: number | null;
  media_sample: unknown;
}

interface MediaSampleItem {
  timestamp?: string;
  likes?: number;
  comments?: number;
  hashtags?: string[];
  type?: string;
}

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function GET(request: Request) {
  // 認証チェック
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const url = new URL(request.url);
  const accountId = url.searchParams.get('accountId');
  const idsRaw = url.searchParams.get('ids') || '';
  const format = url.searchParams.get('format');

  // デフォルト: 直近30日
  const end = url.searchParams.get('endDate') || fmt(new Date());
  const defStart = new Date();
  defStart.setDate(defStart.getDate() - 30);
  const start = url.searchParams.get('startDate') || fmt(defStart);

  if (!accountId) {
    return NextResponse.json({ success: false, error: 'accountIdは必須です' }, { status: 400 });
  }

  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  // 不正な形式の id で Postgres の型不一致(22P02)エラー→500 を招かないよう、UUID 形式のみ通す
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const competitorIds = idsRaw.split(',').map(s => s.trim()).filter(Boolean).filter(s => UUID_RE.test(s));

  // ─── 自社データ ───
  const { data: accountRow } = await supabase
    .from('accounts')
    .select('instagram_id, username')
    .eq('instagram_id', accountId)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();
  if (!accountRow) {
    return NextResponse.json({ success: false, error: 'アカウントが見つかりません' }, { status: 404 });
  }
  const ownUsername = (accountRow as { username?: string } | null)?.username || accountId;

  const ownFollowersDaily = await queryFollowersDaily(supabase, accountId, start, end);
  const ownMedia = await queryMediaInsights(supabase, accountId, start, end, 500);

  // ─── 競合データ ───
  let competitors: Array<{ id: string; username: string; nickname: string | null }> = [];
  if (competitorIds.length > 0) {
    const { data: compRows } = await supabase
      .from('competitor_accounts')
      .select('id, competitor_username, nickname')
      .in('id', competitorIds)
      .eq('tenant_id', auth.tenantId);
    competitors = (compRows || []).map((r: { id: string; competitor_username: string; nickname: string | null }) => ({
      id: r.id,
      username: r.competitor_username,
      nickname: r.nickname,
    }));
  }

  // テナント所有確認済みの competitor id のみを対象にスナップショットを取得 (IDOR対策)
  const verifiedCompetitorIds = competitors.map(c => c.id);
  const competitorSnapshots = await fetchCompetitorSnapshots(supabase, verifiedCompetitorIds, start, end);

  // ─── (1) フォロワー推移: 自社(JST日次)+競合(snapshot_date) ───
  const dates = generateDateRange(start, end);
  const followerSeries: Array<Record<string, unknown>> = dates.map(d => ({ date: d }));

  // 自社: forward fill
  const ownByDate = new Map<string, number>();
  for (const r of ownFollowersDaily) ownByDate.set(r.date, r.followers_count);
  let lastOwn: number | null = null;
  for (const point of followerSeries) {
    const v = ownByDate.get(point.date as string);
    if (v != null) lastOwn = v;
    if (lastOwn != null) point[ownUsername] = lastOwn;
  }

  // 競合: スナップショット日は実値、それ以外は forward fill
  const snapshotByComp = new Map<string, Map<string, number>>();
  for (const s of competitorSnapshots) {
    if (s.followers_count == null) continue;
    const m = snapshotByComp.get(s.competitor_id) || new Map<string, number>();
    m.set(s.snapshot_date, s.followers_count);
    snapshotByComp.set(s.competitor_id, m);
  }
  for (const c of competitors) {
    const m = snapshotByComp.get(c.id);
    if (!m) continue;
    const label = c.nickname || c.username;
    let last: number | null = null;
    for (const point of followerSeries) {
      const v = m.get(point.date as string);
      if (v != null) last = v;
      if (last != null) point[label] = last;
    }
  }

  // ─── (2) 投稿頻度: 週あたり投稿本数 ───
  const periodDays = Math.max(1, Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / 86400000) + 1);
  const ownPostCount = ownMedia.length;
  const cadenceBars: Array<{ username: string; postsPerWeek: number; postCount: number; periodDays: number }> = [
    {
      username: ownUsername,
      postCount: ownPostCount,
      postsPerWeek: parseFloat(((ownPostCount / periodDays) * 7).toFixed(1)),
      periodDays,
    },
  ];
  for (const c of competitors) {
    const snaps = competitorSnapshots.filter(s => s.competitor_id === c.id);
    // media_sample は最新スナップショットのものが最も正確。期間内の timestamp で数える。
    const samples = extractMediaSamples(snaps);
    const inRange = samples.filter(m => {
      if (!m.timestamp) return false;
      const d = m.timestamp.slice(0, 10);
      return d >= start && d <= end;
    });
    cadenceBars.push({
      username: c.nickname || c.username,
      postCount: inRange.length,
      postsPerWeek: parseFloat(((inRange.length / periodDays) * 7).toFixed(1)),
      periodDays,
    });
  }

  // ─── (3) ER 比較 ───
  const ownAvgER = ownMedia.length
    ? parseFloat((ownMedia.reduce((s, m) => s + (m.engagement_rate || 0), 0) / ownMedia.length).toFixed(2))
    : 0;
  const ownAvgLikes = ownMedia.length
    ? Math.round(ownMedia.reduce((s, m) => s + (m.likes || 0), 0) / ownMedia.length)
    : 0;
  const ownFollowers = ownFollowersDaily.length
    ? ownFollowersDaily[ownFollowersDaily.length - 1].followers_count
    : 0;

  const engagementRows: Array<{ username: string; followers: number; avgER: number; avgLikes: number; postCount: number }> = [
    { username: ownUsername, followers: ownFollowers, avgER: ownAvgER, avgLikes: ownAvgLikes, postCount: ownPostCount },
  ];
  for (const c of competitors) {
    const snaps = competitorSnapshots.filter(s => s.competitor_id === c.id);
    const samples = extractMediaSamples(snaps);
    const inRange = samples.filter(m => m.timestamp && m.timestamp.slice(0, 10) >= start && m.timestamp.slice(0, 10) <= end);
    const latestSnap = snaps[snaps.length - 1];
    const followers = latestSnap?.followers_count || 0;
    const avgLikes = inRange.length
      ? Math.round(inRange.reduce((s, m) => s + (m.likes || 0), 0) / inRange.length)
      : 0;
    const avgComments = inRange.length
      ? Math.round(inRange.reduce((s, m) => s + (m.comments || 0), 0) / inRange.length)
      : 0;
    // 競合の ER は (likes + comments) / followers * 100 で近似（reach は Discovery API で取得不可）
    const avgER = followers > 0 && inRange.length > 0
      ? parseFloat((((avgLikes + avgComments) / followers) * 100).toFixed(2))
      : 0;
    engagementRows.push({
      username: c.nickname || c.username,
      followers,
      avgER,
      avgLikes,
      postCount: inRange.length,
    });
  }

  // ─── (4) ハッシュタグ TOP20 ───
  const hashtagOverlap: Array<{ username: string; top: Array<{ hashtag: string; count: number }> }> = [];
  hashtagOverlap.push({ username: ownUsername, top: topHashtags(ownMedia.map(m => m.caption || '')) });
  for (const c of competitors) {
    const snaps = competitorSnapshots.filter(s => s.competitor_id === c.id);
    const samples = extractMediaSamples(snaps);
    const tags = samples.flatMap(m => m.hashtags || []);
    const top = aggregateTags(tags);
    hashtagOverlap.push({ username: c.nickname || c.username, top });
  }

  // ─── (5) 投稿時間帯 ───
  const postingTimeline: Array<{ username: string; dow: number; hour: number; count: number }> = [];
  pushTimeline(postingTimeline, ownUsername, ownMedia.map(m => m.posted_at || ''));
  for (const c of competitors) {
    const snaps = competitorSnapshots.filter(s => s.competitor_id === c.id);
    const samples = extractMediaSamples(snaps);
    pushTimeline(postingTimeline, c.nickname || c.username, samples.map(m => m.timestamp || ''));
  }

  if (format === 'csv') {
    type Row = { section: string; username: string; field: string; value: string | number };
    const rows: Row[] = [];
    for (const r of engagementRows) {
      rows.push({ section: 'engagement', username: r.username, field: 'followers', value: r.followers });
      rows.push({ section: 'engagement', username: r.username, field: 'avgER', value: r.avgER });
      rows.push({ section: 'engagement', username: r.username, field: 'avgLikes', value: r.avgLikes });
      rows.push({ section: 'engagement', username: r.username, field: 'postCount', value: r.postCount });
    }
    for (const r of cadenceBars) {
      rows.push({ section: 'cadence', username: r.username, field: 'postsPerWeek', value: r.postsPerWeek });
      rows.push({ section: 'cadence', username: r.username, field: 'postCount', value: r.postCount });
    }
    const csv = toCsv<Row>(rows, [
      { key: 'section', label: 'セクション' },
      { key: 'username', label: 'アカウント' },
      { key: 'field', label: '指標' },
      { key: 'value', label: '値' },
    ]);
    return csvResponse(`competitor-benchmark_${start}_${end}.csv`, csv);
  }

  return NextResponse.json({
    success: true,
    data: {
      period: { start, end, periodDays },
      followerSeries,
      cadenceBars,
      engagementRows,
      hashtagOverlap,
      postingTimeline,
    },
  });
}

/** 期間内の snapshot を取得（range+1日 バッファあり）*/
async function fetchCompetitorSnapshots(
  supabase: SB,
  ids: string[],
  start: string,
  end: string,
): Promise<CompetitorSnapshotRow[]> {
  if (ids.length === 0) return [];
  const { data } = await supabase
    .from('competitor_snapshots')
    .select('competitor_id, snapshot_date, followers_count, media_count, avg_likes, avg_comments, media_sample')
    .in('competitor_id', ids)
    .gte('snapshot_date', start)
    .lte('snapshot_date', end)
    .order('snapshot_date', { ascending: true });
  return (data || []) as CompetitorSnapshotRow[];
}

/** スナップショット配列から media_sample をフラット化（重複は timestamp でユニーク化） */
function extractMediaSamples(snaps: CompetitorSnapshotRow[]): MediaSampleItem[] {
  const seen = new Set<string>();
  const out: MediaSampleItem[] = [];
  for (const s of snaps) {
    const sample = (s.media_sample as MediaSampleItem[] | null) || [];
    for (const m of sample) {
      const key = m.timestamp || `${m.likes}-${m.comments}-${(m.hashtags || []).join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(m);
    }
  }
  return out;
}

/** キャプション配列からタグ集計 TOP20 */
function topHashtags(captions: string[]): Array<{ hashtag: string; count: number }> {
  const tags: string[] = [];
  for (const c of captions) tags.push(...extractHashtags(c));
  return aggregateTags(tags);
}

function aggregateTags(tags: string[]): Array<{ hashtag: string; count: number }> {
  const m = new Map<string, number>();
  for (const t of tags) m.set(t, (m.get(t) || 0) + 1);
  return Array.from(m.entries())
    .map(([hashtag, count]) => ({ hashtag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);
}

function pushTimeline(
  out: Array<{ username: string; dow: number; hour: number; count: number }>,
  username: string,
  timestamps: string[],
) {
  const buckets = new Map<string, number>();
  for (const t of timestamps) {
    if (!t) continue;
    const d = new Date(t);
    if (isNaN(d.getTime())) continue;
    const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const dow = jst.getUTCDay();
    const hour = jst.getUTCHours();
    const k = `${dow}-${hour}`;
    buckets.set(k, (buckets.get(k) || 0) + 1);
  }
  buckets.forEach((count, key) => {
    const [dow, hour] = key.split('-').map(Number);
    out.push({ username, dow, hour, count });
  });
}
