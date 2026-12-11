/**
 * POST /api/accounts/[id]/token
 *
 * アカウントのアクセストークンを手動で更新する。
 * Graph API Explorer などで取得したトークンを貼り付けて保存するための API。
 *
 * body: { token: string }
 */
import { NextResponse } from 'next/server';
import { getSupabase, loadSystemConfigFromDB } from '@/lib/instagram';
import { encryptToken, isEncryptionConfigured } from '@/lib/crypto';
import { requireTenantAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const LONG_LIVED_TOKEN_DAYS = 60;

export async function POST(request: Request, { params }: Params) {
  try {
    await loadSystemConfigFromDB();

    // Refererチェックを廃止し、getAuthContext() による JWT 認証に置き換え
    const auth = await requireTenantAuth(request, { write: true, management: true });
    if (auth instanceof Response) return auth;

    if (!isEncryptionConfigured()) {
      return NextResponse.json(
        { success: false, error: 'CONFIG_ENCRYPTION_KEY が未設定です' },
        { status: 500 },
      );
    }

    const { id: accountId } = await params;

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    const body = (await request.json().catch(() => ({}))) as { token?: string };
    const token = (body.token || '').trim();
    if (!token) {
      return NextResponse.json({ success: false, error: 'token は必須です' }, { status: 400 });
    }

    // 対象アカウントを取得（tenant_id フィルタでテナント越えアクセスを防止）
    const { data: account, error: accErr } = await supabase
      .from('accounts')
      .select('id, tenant_id, token_group_id, username, page_id')
      .eq('id', accountId)
      .eq('tenant_id', auth.tenantId)
      .maybeSingle();

    if (accErr || !account) {
      return NextResponse.json(
        { success: false, error: `アカウントが見つかりません: ${accErr?.message ?? '該当なし'}` },
        { status: 404 },
      );
    }

    const tokenCiphertext = encryptToken(token);
    const expiresAt = new Date(Date.now() + LONG_LIVED_TOKEN_DAYS * 24 * 60 * 60 * 1000).toISOString();

    // token_group_id が未設定なら生成
    const groupKey = account.token_group_id || `manual_${accountId}`;

    // accounts テーブルを更新
    const { error: updErr } = await supabase
      .from('accounts')
      .update({
        page_access_token_encrypted: tokenCiphertext,
        token_group_id: groupKey,
        token_expires_at: expiresAt,
        oauth_migrated_at: new Date().toISOString(),
      })
      .eq('id', accountId)
      .eq('tenant_id', auth.tenantId);

    if (updErr) {
      return NextResponse.json(
        { success: false, error: `accounts 更新失敗: ${updErr.message}` },
        { status: 500 },
      );
    }

    // tenant_meta_tokens にも保存（token解決パスで参照される）
    const displayName = account.username
      ? `手動更新: @${account.username}`
      : `手動更新: ${accountId}`;

    const { error: tokenErr } = await supabase.from('tenant_meta_tokens').upsert(
      {
        tenant_id: account.tenant_id,
        group_key: groupKey,
        display_name: displayName,
        token_ciphertext: tokenCiphertext,
        encryption_version: 1,
        last_rotated_at: new Date().toISOString(),
        expires_at: expiresAt,
      },
      { onConflict: 'tenant_id,group_key' },
    );

    if (tokenErr) {
      console.warn('[token/update] tenant_meta_tokens upsert 失敗:', tokenErr.message);
      return NextResponse.json(
        { success: false, error: `tenant_meta_tokens 更新失敗: ${tokenErr.message}` },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true, token_group_id: groupKey });
  } catch (err) {
    console.error('[token/update] 予期せぬ例外:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '予期せぬエラー' },
      { status: 500 },
    );
  }
}
