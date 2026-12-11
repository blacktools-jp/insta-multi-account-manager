/**
 * 競合アカウントの時系列スナップショット取得
 * GET /api/competitors/[id]/snapshots?startDate&endDate
 *
 * 背景:
 *   competitor_accounts.cached_data は最新1件しか保持しないため、
 *   フォロワー数推移グラフ用の履歴は competitor_snapshots から取得する。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  // 認証チェック
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const { id } = await params;
  // 不正な形式の id で Postgres の型不一致(22P02)エラー→500 での生エラー露出を防ぐ
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ success: false, error: '無効なID形式です' }, { status: 400 });
  }

  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  // 競合アカウントが呼び出し元テナントに属するか確認してからスナップショットを返す (IDOR対策)
  const { data: competitor, error: competitorErr } = await supabase
    .from('competitor_accounts')
    .select('id')
    .eq('id', id)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (competitorErr) return NextResponse.json({ success: false, error: competitorErr.message }, { status: 500 });
  if (!competitor) return NextResponse.json({ success: false, error: '競合アカウントが見つかりません' }, { status: 404 });

  const url = new URL(request.url);
  const startDate = url.searchParams.get('startDate');
  const endDate = url.searchParams.get('endDate');

  let query = supabase
    .from('competitor_snapshots')
    .select('snapshot_date, followers_count, media_count, avg_likes, avg_comments')
    .eq('competitor_id', id)
    .order('snapshot_date', { ascending: true });

  if (startDate) query = query.gte('snapshot_date', startDate);
  if (endDate) query = query.lte('snapshot_date', endDate);

  const { data, error } = await query;
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, data: data || [] });
}
