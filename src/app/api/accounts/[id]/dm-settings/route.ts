/**
 * アカウント別 DM 自動返信設定の GET/PUT API
 *
 * パス: /api/accounts/[id]/dm-settings
 *   - [id] は accounts.id (UUID) を想定
 *
 * PUT body:
 *   {
 *     dm_auto_reply_enabled: boolean,
 *     dm_system_prompt: string | null,
 *     dm_goal: string | null,
 *     dm_delay_min_minutes: number,
 *     dm_delay_max_minutes: number,
 *     dm_max_replies_per_thread: number
 *   }
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext, requireTenantAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const FIELDS = [
  'id',
  'instagram_id',
  'username',
  'display_name',
  'dm_auto_reply_enabled',
  'dm_system_prompt',
  'dm_goal',
  'dm_delay_min_minutes',
  'dm_delay_max_minutes',
  'dm_max_replies_per_thread',
  'comment_auto_reply_enabled',
  'comment_reply_keywords',
  'comment_dm_template',
].join(', ');

export async function GET(request: Request, { params }: Params) {
  // 認証チェック
  const auth = await getAuthContext(request);
  if (!auth || !auth.tenantId) return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });

  const { id } = await params;
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  // tenant_id フィルタを追加してテナント越え参照を防止
  const { data, error } = await supabase
    .from('accounts')
    .select(FIELDS)
    .eq('id', id)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ success: false, error: 'アカウントが見つかりません' }, { status: 404 });
  return NextResponse.json({ success: true, data });
}

export async function PUT(request: Request, { params }: Params) {
  // 認証チェック
  const auth = await requireTenantAuth(request, { write: true });
  if (auth instanceof Response) return auth;

  const { id } = await params;
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'invalid json' }, { status: 400 });
  }

  // 明示的にホワイトリストだけ許可（不正カラム書き換え防止）
  const minRaw = Number(body.dm_delay_min_minutes);
  const maxRaw = Number(body.dm_delay_max_minutes);
  const limitRaw = Number(body.dm_max_replies_per_thread);

  if (!Number.isFinite(minRaw) || !Number.isFinite(maxRaw) || !Number.isFinite(limitRaw)) {
    return NextResponse.json({ success: false, error: '遅延・上限は数値で指定してください' }, { status: 400 });
  }
  if (minRaw < 1) {
    return NextResponse.json({ success: false, error: '最小遅延は1分以上にしてください' }, { status: 400 });
  }
  if (maxRaw < minRaw) {
    return NextResponse.json({ success: false, error: '最大遅延は最小遅延以上にしてください' }, { status: 400 });
  }
  if (limitRaw < 1) {
    return NextResponse.json({ success: false, error: 'スレッド返信上限は1以上にしてください' }, { status: 400 });
  }

  // コメント自動返信: キーワード配列のバリデーション
  // カンマ区切り文字列または配列を受け付けて、string[] に正規化する
  let commentKeywords: string[] = [];
  if (Array.isArray(body.comment_reply_keywords)) {
    commentKeywords = (body.comment_reply_keywords as unknown[])
      .map((k) => String(k).trim())
      .filter((k) => k.length > 0);
  } else if (typeof body.comment_reply_keywords === 'string' && body.comment_reply_keywords.trim()) {
    commentKeywords = body.comment_reply_keywords
      .split(',')
      .map((k: string) => k.trim())
      .filter((k: string) => k.length > 0);
  }

  const update = {
    dm_auto_reply_enabled: Boolean(body.dm_auto_reply_enabled),
    dm_system_prompt: typeof body.dm_system_prompt === 'string' ? body.dm_system_prompt : null,
    dm_goal: typeof body.dm_goal === 'string' ? body.dm_goal : null,
    dm_delay_min_minutes: Math.floor(minRaw),
    dm_delay_max_minutes: Math.floor(maxRaw),
    dm_max_replies_per_thread: Math.floor(limitRaw),
    comment_auto_reply_enabled: Boolean(body.comment_auto_reply_enabled),
    comment_reply_keywords: commentKeywords,
    comment_dm_template: typeof body.comment_dm_template === 'string' ? body.comment_dm_template : null,
  };

  // tenant_id フィルタを追加してテナント越え更新を防止
  const { data, error } = await supabase
    .from('accounts')
    .update(update)
    .eq('id', id)
    .eq('tenant_id', auth.tenantId)
    .select(FIELDS)
    .maybeSingle();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ success: false, error: 'アカウントが見つかりません' }, { status: 404 });
  return NextResponse.json({ success: true, data });
}
