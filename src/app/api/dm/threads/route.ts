/**
 * DM スレッド一覧 API
 *
 * GET /api/dm/threads?accountId=<accounts.id>&limit=50
 *   - accountId 指定時はそのアカウントに紐づくスレッドのみ
 *   - 最終更新の新しい順
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) {
    return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  const url = new URL(request.url);
  const accountId = url.searchParams.get('accountId');
  const limitRaw = Number(url.searchParams.get('limit') || '50');
  const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 50, 1), 200);

  let query = supabase
    .from('dm_threads')
    .select('id, account_id, ig_thread_id, participant_ig_id, participant_username, last_message_at, ai_reply_count, is_stopped, updated_at, accounts:account_id(instagram_id, username, display_name)')
    .eq('tenant_id', auth.tenantId)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(limit);

  if (accountId) {
    query = query.eq('account_id', accountId);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data || [] });
}
