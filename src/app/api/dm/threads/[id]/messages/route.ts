/**
 * DM スレッドの会話履歴 API
 *
 * GET /api/dm/threads/[id]/messages?limit=50
 *   - 時系列昇順で返す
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

  // スレッドが呼び出し元テナントに属するか確認してから会話履歴を返す (IDOR対策)
  const { data: thread, error: threadErr } = await supabase
    .from('dm_threads')
    .select('id')
    .eq('id', id)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (threadErr) return NextResponse.json({ success: false, error: threadErr.message }, { status: 500 });
  if (!thread) return NextResponse.json({ success: false, error: 'スレッドが見つかりません' }, { status: 404 });

  const url = new URL(request.url);
  const limitRaw = Number(url.searchParams.get('limit') || '50');
  const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 50, 1), 200);

  const { data, error } = await supabase
    .from('dm_messages')
    .select('id, direction, text, is_ai_generated, created_at, sent_at, ig_message_id')
    .eq('thread_id', id)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data || [] });
}
