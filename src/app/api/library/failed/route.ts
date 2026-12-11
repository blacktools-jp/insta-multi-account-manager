import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';

// 失敗した投稿の取得
export async function GET(request: Request) {
  try {
    // 認証チェック
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');

    if (!accountId) {
      return NextResponse.json({ success: false, error: 'accountId が必要です' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    // tenant_id フィルタを追加してテナント越え参照を防止
    const { data, error } = await supabase
      .from('media_library')
      .select('id, media_type, content_type, file_url, caption, created_at, error_message')
      .eq('account_id', accountId)
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'failed')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unknown Error' }, { status: 500 });
  }
}

// 失敗した投稿のリセット（ステータスを queued または draft に戻す）
export async function POST(request: Request) {
  try {
    // 認証チェック
    const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { accountId, action } = await request.json(); // action = 'reset_draft' | 'reset_queued'

    if (!accountId || !action) {
      return NextResponse.json({ success: false, error: '不正なリクエストです' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    // 対象 accountId がリクエスト元テナントに属するか確認
    const { data: accountCheck, error: accountErr } = await supabase
      .from('accounts')
      .select('id')
      .eq('instagram_id', accountId)
      .eq('tenant_id', auth.tenantId)
      .maybeSingle();

    if (accountErr || !accountCheck) {
      return NextResponse.json({ success: false, error: '対象アカウントが見つからないか、アクセス権がありません' }, { status: 403 });
    }

    const newStatus = action === 'reset_draft' ? 'draft' : 'queued';

    // 失敗したものをまとめて更新（tenant_id フィルタ付き）
    const { error } = await supabase
      .from('media_library')
      .update({ status: newStatus, error_message: null })
      .eq('account_id', accountId)
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'failed');

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'リセットが完了しました' });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unknown Error' }, { status: 500 });
  }
}
