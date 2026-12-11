/**
 * POST /api/auth/meta/select-account
 *
 * OAuth ログイン後のアカウント選択保存 API。
 * /accounts/select 画面から呼び出される。
 *
 * 役割:
 *   1. リクエスト Cookie の meta_temp_token (長期ユーザートークン) を使って
 *      対象ページの固有 access_token と IG Business 情報を Graph API から取得
 *   2. page_access_token を AES-256-GCM で暗号化し accounts テーブルに保存
 *   3. accounts (instagram_id UNIQUE) を upsert して以下を埋める:
 *        - page_id, page_access_token_encrypted,
 *          app_scoped_user_id, token_expires_at, oauth_migrated_at
 *   4. tenant_meta_tokens にも同一トークンを group_key='oauth_{page_id}' で保存
 *      (既存 getTenantMetaToken() のフォールバック経路で解決可能にする)
 *
 * 設計方針:
 *   - 既存 /api/accounts は壊さず、OAuth 専用 API として新設
 *   - 失敗時は 4xx/5xx を返し、呼び出し側 UI でエラー表示
 *   - レスポンスにはトークン本体を絶対に含めない
 */
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabase, loadSystemConfigFromDB } from '@/lib/instagram';
import { encryptToken, isEncryptionConfigured } from '@/lib/crypto';
import { INSTAGRAM_API_VERSION } from '@/lib/constants';
import { getAuthContext, canManageMembers } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// 長期トークンの Meta 仕様上の有効期限は 60 日。再ログインで延命される。
const LONG_LIVED_TOKEN_DAYS = 60;

interface MetaPageResponse {
  id: string;
  name?: string;
  access_token: string; // ページ固有の長期 access_token
  instagram_business_account?: {
    id: string;
    username?: string;
    name?: string;
    profile_picture_url?: string;
    followers_count?: number;
    media_count?: number;
  };
}

interface MetaMeResponse {
  id?: string;
  error?: { message?: string; code?: number };
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth?.tenantId || !canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: '権限がありません' }, { status: auth ? 403 : 401 });
    await loadSystemConfigFromDB();

    if (!isEncryptionConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error:
            'CONFIG_ENCRYPTION_KEY が未設定です。サーバーの .env.local に 32 byte 暗号化鍵を設定してください。',
        },
        { status: 500 },
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'DB 未設定 (SUPABASE 接続情報を設定画面から登録してください)' },
        { status: 500 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      pageId?: string;
      instagramId?: string;
      tenantId?: string;
      isLast?: boolean; // false のとき Cookie を削除しない（複数件登録の途中）
    };

    const pageId = (body.pageId || '').trim();
    const instagramId = (body.instagramId || '').trim();
    const tenantId = auth.tenantId;
    const isLast = body.isLast !== false; // デフォルト true（後方互換）

    if (!pageId || !instagramId) {
      return NextResponse.json(
        { success: false, error: 'pageId と instagramId は必須です' },
        { status: 400 },
      );
    }

    const cookieStore = await cookies();
    const userAccessToken = cookieStore.get('meta_temp_token')?.value;
    if (!userAccessToken) {
      return NextResponse.json(
        {
          success: false,
          error:
            '認証セッションが見つかりません (Cookie meta_temp_token 不在)。再度「Metaでログイン」からやり直してください。',
        },
        { status: 401 },
      );
    }

    // 1. ページの access_token と IG Business 情報を取得
    //    followers_count, media_count も追加
    const pageRes = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(pageId)}?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}`,
      { headers: { Authorization: `Bearer ${userAccessToken}` } },
    );
    const pageData = (await pageRes.json()) as MetaPageResponse & {
      error?: { message?: string; code?: number };
    };
    if (pageData.error || !pageData.access_token) {
      return NextResponse.json(
        {
          success: false,
          error: `Meta ページ情報の取得に失敗しました: ${pageData.error?.message ?? '応答不正'}`,
        },
        { status: 502 },
      );
    }

    if (!pageData.instagram_business_account || pageData.instagram_business_account.id !== instagramId) {
      return NextResponse.json(
        {
          success: false,
          error: '指定された instagramId と Facebook ページの連携情報が一致しませんでした',
        },
        { status: 400 },
      );
    }

    const pageAccessToken = pageData.access_token;
    const igInfo = pageData.instagram_business_account;

    // 2. 送信元ユーザーの app-scoped user id を取得 (診断・ログ用)
    let appScopedUserId: string | null = null;
    try {
      const meRes = await fetch(
        `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/me`,
        { headers: { Authorization: `Bearer ${userAccessToken}` } },
      );
      const meData = (await meRes.json()) as MetaMeResponse;
      if (!meData.error && meData.id) {
        appScopedUserId = meData.id;
      }
    } catch {
      /* 任意情報なので失敗は無視 */
    }

    // 3. page_access_token を暗号化
    const tokenCiphertext = encryptToken(pageAccessToken);
    const expiresAt = new Date(Date.now() + LONG_LIVED_TOKEN_DAYS * 24 * 60 * 60 * 1000).toISOString();

    // 4. accounts テーブルへ upsert (instagram_id 基準)
    const { data: existing } = await supabase
      .from('accounts')
      .select('id, tenant_id')
      .eq('instagram_id', instagramId)
      .maybeSingle();

    if (existing && existing.tenant_id !== tenantId) {
      return NextResponse.json({ success: false, error: 'このInstagramアカウントは別テナントで登録済みです。' }, { status: 409 });
    }

    const groupKey = `oauth_${pageId}`;
    const baseRow = {
      instagram_id: instagramId,
      username: igInfo.username ?? null,
      display_name: igInfo.name ?? igInfo.username ?? null,
      avatar_url: igInfo.profile_picture_url ?? null,
      tenant_id: tenantId,
      page_id: pageId,
      page_access_token_encrypted: tokenCiphertext,
      app_scoped_user_id: appScopedUserId,
      token_expires_at: expiresAt,
      oauth_migrated_at: new Date().toISOString(),
      token_group_id: groupKey,
      status: 'connected', // 明示的に「接続中」に更新
      followers_count: igInfo.followers_count ?? 0,
      posts_count: igInfo.media_count ?? 0,
    };

    let accountId: string | null = null;
    if (existing) {
      const { error: updErr } = await supabase
        .from('accounts')
        .update(baseRow)
        .eq('id', existing.id)
        .eq('tenant_id', tenantId);
      if (updErr) {
        return NextResponse.json(
          { success: false, error: `accounts 更新失敗: ${updErr.message}` },
          { status: 500 },
        );
      }
      accountId = existing.id;
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from('accounts')
        .insert(baseRow)
        .select('id')
        .single();
      if (insErr || !inserted) {
        return NextResponse.json(
          { success: false, error: `accounts 登録失敗: ${insErr?.message ?? 'unknown'}` },
          { status: 500 },
        );
      }
      accountId = inserted.id;
    }

    // 5. tenant_meta_tokens にも同トークンを保管 (既存 getTenantMetaToken 経路で解決可能に)
    const displayName = igInfo.username ? `OAuth: @${igInfo.username}` : `OAuth Page ${pageId}`;
    const { error: tokenErr } = await supabase.from('tenant_meta_tokens').upsert(
      {
        tenant_id: tenantId,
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
      // accounts 側には保存済みなので処理は続行。警告だけ残す。
      console.warn('[select-account] tenant_meta_tokens upsert 失敗:', tokenErr.message);
    }

    // 6. 一時 Cookie は最後の登録時のみ破棄（複数登録フロー対応）
    const res = NextResponse.json({
      success: true,
      account: {
        id: accountId,
        instagram_id: instagramId,
        page_id: pageId,
        username: igInfo.username ?? null,
        token_group_id: groupKey,
      },
    });
    if (isLast) {
      res.cookies.delete('meta_temp_token');
    }
    return res;
  } catch (err) {
    console.error('[select-account] 予期せぬ例外:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : '予期せぬエラーが発生しました',
      },
      { status: 500 },
    );
  }
}
