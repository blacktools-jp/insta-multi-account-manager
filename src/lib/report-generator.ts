/**
 * 定期レポート生成ロジック。
 *
 * 背景:
 *   週次・月次レポートを cron から自動生成し、reports テーブルに保存する。
 *   また UI から手動トリガ (POST /api/reports) でも同じ関数を呼ぶ。
 *
 * 変化:
 *   KPI 集計・トップ投稿抽出・ルールベース要約を 1 関数に集約。
 *   外部 AI は呼ばない。Supabase 以外の I/O もなし。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { queryFollowersDaily, queryMediaInsights } from '@/lib/analytics-queries';

type SB = SupabaseClient;

export type ReportType = 'weekly' | 'monthly';

/** レポートに保存する KPI ブロック */
export interface ReportKpi {
  totalFollowers: number;
  prevTotalFollowers: number;
  followerDelta: number;
  followerDeltaPct: number;
  avgEngagementRate: number;
  totalReach: number;
  totalPosts: number;
  accountCount: number;
}

/** top_posts に格納する 1 投稿 */
export interface ReportTopPost {
  igMediaId: string;
  accountId: string;
  mediaType: string;
  caption: string;
  permalink: string;
  thumbnailUrl: string;
  postedAt: string;
  reach: number;
  likes: number;
  comments: number;
  engagementRate: number;
}

export interface GenerateReportArgs {
  accountId: string | null;
  reportType: ReportType;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;   // YYYY-MM-DD
  tenantId?: string | null;
}

export interface GenerateReportResult {
  id: string;
  status: 'ready' | 'failed';
  error?: string;
}

/** 前期間 (同日数) を返す */
function previousPeriod(start: string, end: string): { prevStart: string; prevEnd: string } {
  const s = new Date(start);
  const e = new Date(end);
  const days = Math.ceil((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
  const prevEnd = new Date(s.getTime() - 24 * 60 * 60 * 1000);
  const prevStart = new Date(prevEnd.getTime() - days * 24 * 60 * 60 * 1000);
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { prevStart: fmt(prevStart), prevEnd: fmt(prevEnd) };
}

/** アカウントごとの最新フォロワー数を Map にする */
function latestByAccount(rows: { account_id: string; date: string; followers_count: number }[]): Map<string, number> {
  const map = new Map<string, { count: number; date: string }>();
  for (const r of rows) {
    const c = map.get(r.account_id);
    if (!c || r.date > c.date) map.set(r.account_id, { count: r.followers_count, date: r.date });
  }
  const out = new Map<string, number>();
  map.forEach((v, k) => out.set(k, v.count));
  return out;
}

/**
 * レポートを生成して reports テーブルに UPSERT する。
 * 成功時は status='ready'、失敗時は status='failed' + error_message を記録。
 */
export async function generateReport(
  supabase: SB,
  args: GenerateReportArgs,
): Promise<GenerateReportResult> {
  const { accountId, reportType, periodStart, periodEnd, tenantId } = args;

  // UPSERT 用の基本行 (status=pending で先に確保)
  const baseRow: Record<string, unknown> = {
    tenant_id: tenantId ?? null,
    account_id: accountId,
    report_type: reportType,
    period_start: periodStart,
    period_end: periodEnd,
    status: 'pending',
  };

  let upserted: { id: string } | null = null;
  let upsertErr: { message: string } | null = null;
  if (tenantId) {
    let existingQuery = supabase.from('reports').select('id, tenant_id');
    existingQuery = accountId ? existingQuery.eq('account_id', accountId) : existingQuery.is('account_id', null);
    const { data: existing, error: lookupErr } = await existingQuery
      .eq('report_type', reportType).eq('period_start', periodStart).maybeSingle();
    if (lookupErr) return { id: '', status: 'failed', error: lookupErr.message };
    // 所有確認済みアカウントの旧NULL行だけ自テナントへ引き取る。全体集計のNULL行は移行SQLに委ねる。
    const claimNull = !!existing && existing.tenant_id === null && !!accountId;
    if (existing && existing.tenant_id !== tenantId && !claimNull) {
      return { id: '', status: 'failed', error: '別テナントのレポートは更新できません' };
    }
    const result = existing
      ? await (claimNull
          ? supabase.from('reports').update(baseRow).eq('id', existing.id).is('tenant_id', null)
          : supabase.from('reports').update(baseRow).eq('id', existing.id).eq('tenant_id', tenantId)).select().single()
      : await supabase.from('reports').insert(baseRow).select().single();
    upserted = result.data;
    upsertErr = result.error;
  } else {
    const result = await supabase.from('reports').upsert(baseRow, { onConflict: 'account_id,report_type,period_start' }).select().single();
    upserted = result.data;
    upsertErr = result.error;
  }

  if (upsertErr || !upserted) {
    return { id: '', status: 'failed', error: upsertErr?.message || 'reports upsert failed' };
  }

  try {
    // 手動生成の全体集計は自テナントのアカウントだけに限定する
    let scope: string | string[] | null = accountId;
    if (tenantId && !accountId) {
      const { data: owned } = await supabase.from('accounts').select('instagram_id').eq('tenant_id', tenantId);
      scope = (owned || []).map((a: { instagram_id: string }) => a.instagram_id);
    }
    const followersCurrent = await queryFollowersDaily(supabase, scope, periodStart, periodEnd);
    const { prevStart, prevEnd } = previousPeriod(periodStart, periodEnd);
    const followersPrev = await queryFollowersDaily(supabase, scope, prevStart, prevEnd);
    const media = await queryMediaInsights(supabase, scope, periodStart, periodEnd, 500);

    const curMap = latestByAccount(followersCurrent);
    const prevMap = latestByAccount(followersPrev);
    const totalFollowers = Array.from(curMap.values()).reduce((a, b) => a + b, 0);
    const prevTotalFollowers = Array.from(prevMap.values()).reduce((a, b) => a + b, 0);
    const followerDelta = totalFollowers - prevTotalFollowers;
    const followerDeltaPct = prevTotalFollowers > 0
      ? parseFloat(((followerDelta / prevTotalFollowers) * 100).toFixed(1))
      : 0;

    const totalReach = media.reduce((s, m) => s + (m.reach || 0), 0);
    const avgER = media.length
      ? parseFloat((media.reduce((s, m) => s + (m.engagement_rate || 0), 0) / media.length).toFixed(2))
      : 0;

    const kpi: ReportKpi = {
      totalFollowers,
      prevTotalFollowers,
      followerDelta,
      followerDeltaPct,
      avgEngagementRate: avgER,
      totalReach,
      totalPosts: media.length,
      accountCount: curMap.size,
    };

    const topPosts: ReportTopPost[] = media
      .slice() // copy
      .sort((a, b) => (b.engagement_rate || 0) - (a.engagement_rate || 0))
      .slice(0, 5)
      .map(m => ({
        igMediaId: m.ig_media_id,
        accountId: m.account_id,
        mediaType: m.media_type || '',
        caption: m.caption || '',
        permalink: m.permalink || '',
        thumbnailUrl: m.thumbnail_url || '',
        postedAt: m.posted_at || '',
        reach: m.reach || 0,
        likes: m.likes || 0,
        comments: m.comments || 0,
        engagementRate: m.engagement_rate || 0,
      }));

    const label = reportType === 'weekly' ? '先週' : '先月';
    const followerLine = prevTotalFollowers > 0
      ? `${label}比フォロワー ${followerDelta >= 0 ? '+' : ''}${followerDelta.toLocaleString()}人 (${followerDeltaPct >= 0 ? '+' : ''}${followerDeltaPct}%)`
      : `フォロワー合計 ${totalFollowers.toLocaleString()}人`;
    const erLine = `平均エンゲージメント率 ${avgER}%、総リーチ ${totalReach.toLocaleString()}`;
    const postLine = `期間内の投稿 ${media.length}件、対象アカウント ${curMap.size}件`;
    const topLine = topPosts[0]
      ? `ER 最高は ${topPosts[0].mediaType || 'POST'} (${topPosts[0].engagementRate}%)`
      : '期間内の投稿なし';
    const summary = [followerLine, erLine, postLine, topLine].join('。') + '。';

    let readyQuery = supabase
      .from('reports')
      .update({
        kpi,
        top_posts: topPosts,
        summary,
        status: 'ready',
        error_message: null,
        generated_at: new Date().toISOString(),
      })
      .eq('id', upserted.id);
    if (tenantId) readyQuery = readyQuery.eq('tenant_id', tenantId);
    const { error: updateErr } = await readyQuery;

    if (updateErr) {
      return { id: upserted.id, status: 'failed', error: updateErr.message };
    }
    return { id: upserted.id, status: 'ready' };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    let failedQuery = supabase
      .from('reports')
      .update({ status: 'failed', error_message: msg })
      .eq('id', upserted.id);
    if (tenantId) failedQuery = failedQuery.eq('tenant_id', tenantId);
    await failedQuery;
    return { id: upserted.id, status: 'failed', error: msg };
  }
}

/** 指定日(JST) を含む週(月曜〜日曜) の [start, end] を返す */
export function weekBoundsFor(date: Date): { start: string; end: string } {
  const d = new Date(date);
  // 月曜始まり
  const dow = d.getDay();
  const diffToMon = (dow + 6) % 7;
  const start = new Date(d);
  start.setDate(start.getDate() - diffToMon);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const fmt = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  return { start: fmt(start), end: fmt(end) };
}

/** 指定日(JST) の「先週」を返す（月曜〜日曜） */
export function previousWeekBounds(today: Date): { start: string; end: string } {
  const lastWeek = new Date(today);
  lastWeek.setDate(lastWeek.getDate() - 7);
  return weekBoundsFor(lastWeek);
}

/** 指定日(JST) の「先月」を返す（月初〜月末） */
export function previousMonthBounds(today: Date): { start: string; end: string } {
  const y = today.getFullYear();
  const m = today.getMonth(); // 0-11
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0); // 前月末日
  const fmt = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  return { start: fmt(start), end: fmt(end) };
}
