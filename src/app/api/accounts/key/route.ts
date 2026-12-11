import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';
import { canManageMembers } from '@/lib/auth';

/**
 * 固有APIキーの秘匿取得
 * テナントフィルタ必須
 */
export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    if (!canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: '権限がありません' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    if (!accountId) {
      return NextResponse.json({ success: false, error: 'accountId is required' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });

    const { data, error } = await supabase
      .from('accounts')
      .select('webhook_api_key')
      .eq('instagram_id', accountId)
      .eq('tenant_id', auth.tenantId)
      .single();

    if (error || !data) {
      return NextResponse.json({ success: false, error: 'Account not found or no key' }, { status: 404 });
    }

    return NextResponse.json({ success: true, hasKey: Boolean(data.webhook_api_key), key: null });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * 固有APIキーの再生成（失効・リセット）
 */
export async function PATCH(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    if (!canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: '権限がありません' }, { status: 403 });

    const { accountId } = await request.json();
    if (!accountId) {
      return NextResponse.json({ success: false, error: 'accountId is required' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });

    const newKey = crypto.randomUUID();

    const { error } = await supabase
      .from('accounts')
      .update({ webhook_api_key: `sha256:${crypto.createHash('sha256').update(newKey).digest('hex')}` })
      .eq('instagram_id', accountId)
      .eq('tenant_id', auth.tenantId);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, key: newKey, message: '新しいAPIキーを再生成しました' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
