/**
 * DM スレッドの自動返信を停止/再開する
 *
 * POST /api/dm/threads/[id]/stop
 *   body: { stop: boolean }  // true=停止, false=再開
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  // 認証チェック
  const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const { id } = await params;
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  let body: { stop?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'invalid json' }, { status: 400 });
  }
  const stop = body.stop !== false; // 既定: true（停止）

  // tenant_id フィルタを追加してテナント越え更新を防止
  const { data, error } = await supabase
    .from('dm_threads')
    .update({ is_stopped: stop })
    .eq('id', id)
    .eq('tenant_id', auth.tenantId)
    .select('id, is_stopped')
    .maybeSingle();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ success: false, error: 'スレッドが見つかりません' }, { status: 404 });
  return NextResponse.json({ success: true, data });
}
