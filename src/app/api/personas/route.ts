/**
 * ペルソナ CRUD API
 * GET /api/personas - 一覧取得
 * POST /api/personas - 新規作成
 * PATCH /api/personas - 更新
 * DELETE /api/personas - 削除
 *
 * 全ハンドラにテナントフィルタ必須
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** GET: ペルソナ一覧取得 */
export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
  }

  const { data, error } = await supabase
    .from('personas')
    .select('*')
    .eq('tenant_id', auth.tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data: data || [] });
}

/** POST: ペルソナ新規作成 */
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
  if (!body.name) {
    return NextResponse.json({ success: false, error: 'nameは必須です' }, { status: 400 });
  }
  if (body.account_ids && !Array.isArray(body.account_ids)) {
    return NextResponse.json({ success: false, error: 'account_idsは配列である必要があります' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('personas')
    .insert({
      name: body.name,
      account_ids: body.account_ids || [],
      first_person: body.first_person || '',
      writing_style: body.writing_style || '',
      endings: body.endings || [],
      ng_expressions: body.ng_expressions || [],
      values: body.values || '',
      target_audience: body.target_audience || '',
      themes: body.themes || [],
      cta_style: body.cta_style || '',
      tenant_id: auth.tenantId,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data });
}

/** PATCH: ペルソナ更新 */
export async function PATCH(request: Request) {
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
  if (!body.id) {
    return NextResponse.json({ success: false, error: 'idは必須です' }, { status: 400 });
  }

  const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const allowedFields = ['name', 'account_ids', 'first_person', 'writing_style', 'endings', 'ng_expressions', 'values', 'target_audience', 'themes', 'cta_style'];
  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updateData[field] = body[field];
    }
  }

  const { data, error } = await supabase
    .from('personas')
    .update(updateData)
    .eq('id', body.id)
    .eq('tenant_id', auth.tenantId)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ success: false, error: '指定IDのペルソナが見つかりません' }, { status: 404 });
  }

  return NextResponse.json({ success: true, data });
}

/** DELETE: ペルソナ削除 */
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
    .from('personas')
    .delete()
    .eq('id', id)
    .eq('tenant_id', auth.tenantId);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
