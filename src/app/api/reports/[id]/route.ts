/**
 * レポート詳細取得 API
 * GET /api/reports/[id]
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext, isSystemAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  // 認証チェック
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const { id } = await params;
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  let query = supabase
    .from('reports')
    .select('id, tenant_id, account_id, report_type, period_start, period_end, status, kpi, top_posts, summary, generated_at, created_at, error_message')
    .eq('id', id);
  if (await isSystemAdmin(auth, supabase)) query = query.or(`tenant_id.eq.${auth.tenantId},tenant_id.is.null`);
  else query = query.eq('tenant_id', auth.tenantId);
  const { data, error } = await query.maybeSingle();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ success: false, error: 'レポートが見つかりません' }, { status: 404 });
  return NextResponse.json({ success: true, data });
}
