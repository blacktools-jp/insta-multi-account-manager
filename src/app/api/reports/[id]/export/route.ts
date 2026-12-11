/**
 * レポート CSV ダウンロード API
 * GET /api/reports/[id]/export
 *
 * KPI + top_posts をフラット CSV 1ファイルで返す。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext, isSystemAdmin } from '@/lib/auth';
import { toCsv, csvResponse } from '@/lib/csv-utils';
import type { ReportKpi, ReportTopPost } from '@/lib/report-generator';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  // 認証チェック（エクスポート前にテナント所有を確認）
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const { id } = await params;
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  let query = supabase
    .from('reports')
    .select('id, report_type, period_start, period_end, status, summary, kpi, top_posts, generated_at')
    .eq('id', id);
  if (await isSystemAdmin(auth, supabase)) query = query.or(`tenant_id.eq.${auth.tenantId},tenant_id.is.null`);
  else query = query.eq('tenant_id', auth.tenantId);
  const { data, error } = await query.maybeSingle();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ success: false, error: 'レポートが見つかりません' }, { status: 404 });

  const kpi = (data.kpi || {}) as Partial<ReportKpi>;
  const topPosts = (data.top_posts || []) as ReportTopPost[];

  type Row = { section: string; key: string; value: string | number };
  const rows: Row[] = [];

  // メタ情報
  rows.push({ section: 'meta', key: 'レポート種別', value: data.report_type === 'weekly' ? '週次' : '月次' });
  rows.push({ section: 'meta', key: '期間', value: `${data.period_start} 〜 ${data.period_end}` });
  rows.push({ section: 'meta', key: 'ステータス', value: data.status });
  rows.push({ section: 'meta', key: '生成日時', value: data.generated_at || '' });
  rows.push({ section: 'meta', key: '要約', value: data.summary || '' });

  // KPI
  rows.push({ section: 'kpi', key: '総フォロワー', value: kpi.totalFollowers ?? 0 });
  rows.push({ section: 'kpi', key: '前期間フォロワー', value: kpi.prevTotalFollowers ?? 0 });
  rows.push({ section: 'kpi', key: 'フォロワー差分', value: kpi.followerDelta ?? 0 });
  rows.push({ section: 'kpi', key: 'フォロワー増減率(%)', value: kpi.followerDeltaPct ?? 0 });
  rows.push({ section: 'kpi', key: '平均ER(%)', value: kpi.avgEngagementRate ?? 0 });
  rows.push({ section: 'kpi', key: '総リーチ', value: kpi.totalReach ?? 0 });
  rows.push({ section: 'kpi', key: '総投稿数', value: kpi.totalPosts ?? 0 });
  rows.push({ section: 'kpi', key: '対象アカウント数', value: kpi.accountCount ?? 0 });

  // トップ投稿
  topPosts.forEach((p, i) => {
    const prefix = `top${i + 1}`;
    rows.push({ section: 'top_posts', key: `${prefix}_タイプ`, value: p.mediaType });
    rows.push({ section: 'top_posts', key: `${prefix}_投稿日時`, value: p.postedAt });
    rows.push({ section: 'top_posts', key: `${prefix}_ER(%)`, value: p.engagementRate });
    rows.push({ section: 'top_posts', key: `${prefix}_リーチ`, value: p.reach });
    rows.push({ section: 'top_posts', key: `${prefix}_いいね`, value: p.likes });
    rows.push({ section: 'top_posts', key: `${prefix}_コメント`, value: p.comments });
    rows.push({ section: 'top_posts', key: `${prefix}_パーマリンク`, value: p.permalink });
    rows.push({ section: 'top_posts', key: `${prefix}_キャプション`, value: p.caption });
  });

  const csv = toCsv<Row>(rows, [
    { key: 'section', label: 'セクション' },
    { key: 'key', label: '項目' },
    { key: 'value', label: '値' },
  ]);
  return csvResponse(`report_${data.report_type}_${data.period_start}.csv`, csv);
}
