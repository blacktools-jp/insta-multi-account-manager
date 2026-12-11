/**
 * レポート一覧取得 + 手動生成 API
 *
 * GET /api/reports?type=weekly|monthly&limit=50
 * POST /api/reports
 *   body: { type: 'weekly'|'monthly', periodStart: 'YYYY-MM-DD', periodEnd: 'YYYY-MM-DD', accountId?: string }
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext, isSystemAdmin, authorizeTenantContext } from '@/lib/auth';
import { generateReport, type ReportType } from '@/lib/report-generator';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  const url = new URL(request.url);
  const type = url.searchParams.get('type');
  const limitRaw = Number(url.searchParams.get('limit') || '50');
  const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 50, 1), 200);

  let query = supabase
    .from('reports')
    .select('id, tenant_id, account_id, report_type, period_start, period_end, status, kpi, summary, generated_at, created_at, error_message')
    .order('period_start', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (await isSystemAdmin(auth, supabase)) query = query.or(`tenant_id.eq.${auth.tenantId},tenant_id.is.null`);
  else query = query.eq('tenant_id', auth.tenantId);

  if (type === 'weekly' || type === 'monthly') {
    query = query.eq('report_type', type);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data || [] });
}

export async function POST(request: Request) {
  const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
  if (auth instanceof Response) return auth;

  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  let body: { type?: string; periodStart?: string; periodEnd?: string; accountId?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'JSONパース失敗' }, { status: 400 });
  }

  const { type, periodStart, periodEnd, accountId } = body;
  if (type !== 'weekly' && type !== 'monthly') {
    return NextResponse.json({ success: false, error: "typeは 'weekly' または 'monthly'" }, { status: 400 });
  }
  if (!periodStart || !periodEnd) {
    return NextResponse.json({ success: false, error: 'periodStart/periodEnd は必須' }, { status: 400 });
  }
  if (accountId) {
    const { data: owned } = await supabase.from('accounts').select('instagram_id').eq('instagram_id', accountId).eq('tenant_id', auth.tenantId).maybeSingle();
    if (!owned) return NextResponse.json({ success: false, error: '対象アカウントが見つかりません' }, { status: 404 });
  }

  const result = await generateReport(supabase, {
    accountId: accountId ?? null,
    reportType: type as ReportType,
    periodStart,
    periodEnd,
    tenantId: auth.tenantId,
  });

  if (result.status === 'failed') {
    return NextResponse.json({ success: false, error: result.error || 'generate failed', id: result.id }, { status: 500 });
  }
  return NextResponse.json({ success: true, id: result.id });
}
