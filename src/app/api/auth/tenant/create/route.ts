/**
 * POST /api/auth/tenant/create
 * ---------------------------------------------------------------
 * 新しいテナント（ワークスペース）を作成し、作成者を Owner として登録する。
 * PL/pgSQL 関数 create_tenant_with_owner を使用し、TOCTOU 問題を防止。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext, TENANT_COOKIE, isSelfTenantCreationAllowed, isSystemAdmin, shouldUseSecureCookies } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: '認証が必要です' },
        { status: 401 },
      );
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定です' }, { status: 500 });
    const { count: tenantCount } = await supabase.from('tenants').select('id', { count: 'exact', head: true });
    const bootstrap = tenantCount === 0;
    const systemAdmin = await isSystemAdmin(auth, supabase);
    if (!systemAdmin && !bootstrap && !isSelfTenantCreationAllowed(process.env.ALLOW_SELF_TENANT_CREATION)) {
      return NextResponse.json({ success: false, error: 'テナント作成権限がありません' }, { status: 403 });
    }

    const { name } = await request.json();
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: 'テナント名を入力してください' },
        { status: 400 },
      );
    }

    // PL/pgSQL 関数を呼び出し（トランザクション化済み）
    const { data, error } = await supabase.rpc('create_tenant_with_owner', {
      p_tenant_name: name.trim(),
      p_user_id: auth.userId,
    });

    if (error) {
      // テナント名重複の場合
      if (error.message.includes('すでに使用されています')) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { success: false, error: `テナント作成エラー: ${error.message}` },
        { status: 500 },
      );
    }

    const newTenantId = data as string;

    // テナント Cookie を設定
    const base = `Path=/; HttpOnly; SameSite=Lax`;
    const secure = shouldUseSecureCookies(request) ? '; Secure' : '';
    const tenantCookie = `${TENANT_COOKIE}=${encodeURIComponent(newTenantId)}; ${base}; Max-Age=${60 * 60 * 24 * 30}${secure}`;

    const res = NextResponse.json({
      success: true,
      tenantId: newTenantId,
      message: `ワークスペース「${name.trim()}」を作成しました`,
    });
    res.headers.append('Set-Cookie', tenantCookie);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
