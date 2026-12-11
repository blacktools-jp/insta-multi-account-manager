/**
 * 競合アカウント CRUD + Discovery API
 * GET /api/competitors?accountId=xxx - 競合一覧取得
 * POST /api/competitors - 新規登録（+ Discovery APIでデータ取得）
 * DELETE /api/competitors?id=xxx - 削除
 */
import { NextResponse } from 'next/server';
import { getSupabase, resolveAccountMetaToken } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';
import { fetchCompetitorData } from '@/lib/instagram-discovery';

export const dynamic = 'force-dynamic';

/** GET: 競合アカウント一覧 */
export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get('accountId');
  if (!accountId) {
    return NextResponse.json({ success: false, error: 'accountIdは必須です' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('competitor_accounts')
    .select('*')
    .eq('account_id', accountId)
    .eq('tenant_id', auth.tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data: data || [] });
}

/** POST: 競合アカウント登録 */
export async function POST(request: Request) {
  const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
  }

  const body = await request.json();
  if (!body.account_id) {
    return NextResponse.json({ success: false, error: 'account_idは必須です' }, { status: 400 });
  }
  if (!body.competitor_username) {
    return NextResponse.json({ success: false, error: 'competitor_usernameは必須です' }, { status: 400 });
  }
  const { data: ownerAccount } = await supabase.from('accounts').select('instagram_id, tenant_id').eq('instagram_id', body.account_id).eq('tenant_id', auth.tenantId).maybeSingle();
  if (!ownerAccount) return NextResponse.json({ success: false, error: '対象アカウントが見つかりません' }, { status: 404 });

  // 重複チェック
  const { data: existing } = await supabase
    .from('competitor_accounts')
    .select('id')
    .eq('account_id', body.account_id)
    .eq('competitor_username', body.competitor_username)
    .single();

  if (existing) {
    return NextResponse.json({ success: false, error: 'この競合アカウントは既に登録されています' }, { status: 409 });
  }

  // 登録
  const insertData: Record<string, unknown> = {
    account_id: body.account_id,
    competitor_username: body.competitor_username,
    tenant_id: auth.tenantId,
  };

  // Discovery APIでデータ取得を試みる
  const token = await resolveAccountMetaToken(supabase, ownerAccount.instagram_id, auth.tenantId);
  if (token) {
    const competitorData = await fetchCompetitorData(body.account_id, body.competitor_username, token);
    if (competitorData) {
      insertData.cached_data = competitorData;
      insertData.last_fetched_at = new Date().toISOString();
    }
  }

  const { data, error } = await supabase
    .from('competitor_accounts')
    .insert(insertData)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data });
}

/** DELETE: 競合アカウント削除 */
export async function DELETE(request: Request) {
  const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ success: false, error: 'idは必須です' }, { status: 400 });
  }

  const { error } = await supabase
    .from('competitor_accounts')
    .delete()
    .eq('id', id)
    .eq('tenant_id', auth.tenantId);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
