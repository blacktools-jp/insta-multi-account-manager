/**
 * POST /api/auth/tenant/switch
 * ---------------------------------------------------------------
 * アクティブなテナント（ワークスペース）を切り替える。
 * insta_active_tenant Cookie を更新し、以降のリクエストで使用するテナントを変更する。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext, TENANT_COOKIE, shouldUseSecureCookies } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: '認証が必要です' },
        { status: 401 },
      );
    }

    const { tenantId } = await request.json();
    if (!tenantId || typeof tenantId !== 'string') {
      return NextResponse.json(
        { success: false, error: 'tenantId は必須です' },
        { status: 400 },
      );
    }

    // 所属確認
    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'DB未設定です' },
        { status: 500 },
      );
    }

    const { data: member } = await supabase
      .from('tenant_members')
      .select('tenant_id, role, tenants(name)')
      .eq('user_id', auth.userId)
      .eq('tenant_id', tenantId)
      .single();

    if (!member) {
      return NextResponse.json(
        { success: false, error: '指定されたワークスペースに所属していません' },
        { status: 403 },
      );
    }

    const tenantData = member.tenants as unknown as { name: string } | null;

    // テナント Cookie を設定
    const base = `Path=/; HttpOnly; SameSite=Lax`;
    const secure = shouldUseSecureCookies(request) ? '; Secure' : '';
    const tenantCookie = `${TENANT_COOKIE}=${encodeURIComponent(tenantId)}; ${base}; Max-Age=${60 * 60 * 24 * 30}${secure}`;

    const res = NextResponse.json({
      success: true,
      tenantId: member.tenant_id,
      role: member.role,
      tenantName: tenantData?.name || '名称未設定',
    });
    res.headers.append('Set-Cookie', tenantCookie);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
