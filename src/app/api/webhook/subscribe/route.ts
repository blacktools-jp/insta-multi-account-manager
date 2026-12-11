/**
 * Webhook 自動購読 API
 *
 * POST   /api/webhook/subscribe       body: { accountId }
 *   対象アカウントの page_access_token (暗号化済) を復号し、
 *   Meta Graph API /{page-id}/subscribed_apps に対して
 *   Instagram メッセージング関連フィールドを購読登録する。
 *   成功時は accounts.webhook_subscribed_at / webhook_subscribed_fields を更新。
 *
 * GET    /api/webhook/subscribe?account_id=XXX
 *   現在の購読状況 (subscribed_apps の応答) を返す。
 *   accounts に購読済フラグがない場合もリアルタイムで Meta 側を参照する。
 *
 * DELETE /api/webhook/subscribe?account_id=XXX
 *   購読解除。accounts 側のフラグもクリアする。
 *
 * 設計方針:
 *   - 手入力の META_TOKENS_JSON 経路しかないアカウントは対象外 (page_id 必須)
 *   - トークン本体は絶対にレスポンスに含めない
 *   - Meta 仕様上 DELETE / POST とも 200 を返すため error フィールドを明示確認
 */
import { NextResponse } from 'next/server';
import { getSupabase, loadSystemConfigFromDB } from '@/lib/instagram';
import { decryptToken, isEncryptionConfigured } from '@/lib/crypto';
import { INSTAGRAM_API_VERSION } from '@/lib/constants';
import { getAuthContext, canManageMembers } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Instagram Business Messaging で必要な購読フィールド。
// messages: DM 受信 / messaging_postbacks: クイックリプライ等 / message_reactions: リアクション通知
// comments: コメント自動返信機能のトリガー（コメント→プライベートリプライDM）
const DEFAULT_FIELDS = ['messages', 'messaging_postbacks', 'message_reactions', 'comments'] as const;

type AccountRow = {
  id: string;
  page_id: string | null;
  page_access_token_encrypted: string | null;
  instagram_id: string | null;
};

async function loadAccountWithToken(accountId: string, tenantId: string): Promise<
  | { ok: true; account: AccountRow; pageToken: string }
  | { ok: false; status: number; error: string }
> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, status: 500, error: 'DB 未設定' };
  if (!isEncryptionConfigured()) {
    return {
      ok: false,
      status: 500,
      error: 'CONFIG_ENCRYPTION_KEY が未設定のため暗号化トークンを復号できません',
    };
  }

  const { data: account, error } = await supabase
    .from('accounts')
    .select('id, page_id, page_access_token_encrypted, instagram_id')
    .eq('id', accountId)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (error || !account) {
    return { ok: false, status: 404, error: `アカウントが見つかりません: ${error?.message ?? ''}` };
  }
  if (!account.page_id || !account.page_access_token_encrypted) {
    return {
      ok: false,
      status: 400,
      error:
        'このアカウントは OAuth 経由で連携されていません (page_id / page_access_token 未登録)。設定画面から「Metaでログイン」してアカウントを再連携してください。',
    };
  }

  try {
    const pageToken = decryptToken(account.page_access_token_encrypted);
    return { ok: true, account: account as AccountRow, pageToken };
  } catch (e) {
    return {
      ok: false,
      status: 500,
      error: `トークン復号に失敗しました (鍵不一致または改ざん): ${e instanceof Error ? e.message : 'unknown'}`,
    };
  }
}

// ───────────────────────────────────────────────────────────────
// POST: 購読登録
// ───────────────────────────────────────────────────────────────
export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth?.tenantId || !canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: '権限がありません' }, { status: auth ? 403 : 401 });
    await loadSystemConfigFromDB();

    const body = (await request.json().catch(() => ({}))) as {
      accountId?: string;
      fields?: string[];
    };
    const accountId = (body.accountId || '').trim();
    const fields = Array.isArray(body.fields) && body.fields.length > 0 ? body.fields : [...DEFAULT_FIELDS];

    if (!accountId) {
      return NextResponse.json({ success: false, error: 'accountId は必須です' }, { status: 400 });
    }

    const loaded = await loadAccountWithToken(accountId, auth.tenantId);
    if (!loaded.ok) {
      return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
    }
    const { account, pageToken } = loaded;

    // Meta Graph API: POST /{page-id}/subscribed_apps?subscribed_fields=...
    const url = `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(
      account.page_id!,
    )}/subscribed_apps`;
    const params = new URLSearchParams({ subscribed_fields: fields.join(',') });
    const res = await fetch(url, {
      method: 'POST',
      body: params,
      headers: { Authorization: `Bearer ${pageToken}` },
    });
    const json = (await res.json()) as {
      success?: boolean;
      error?: { message?: string; code?: number; type?: string };
    };

    if (json.error || json.success !== true) {
      return NextResponse.json(
        {
          success: false,
          error: `Meta 購読登録失敗: [${json.error?.code ?? '?'}] ${json.error?.message ?? '応答不正'}`,
        },
        { status: 502 },
      );
    }

    const supabase = getSupabase()!;
    const { error: updateErr } = await supabase
      .from('accounts')
      .update({
        webhook_subscribed_at: new Date().toISOString(),
        webhook_subscribed_fields: fields,
      })
      .eq('id', account.id);
    if (updateErr) {
      console.warn('[webhook/subscribe:POST] accounts 更新失敗:', updateErr.message);
    }

    return NextResponse.json({ success: true, fields });
  } catch (err) {
    console.error('[webhook/subscribe:POST] 予期せぬ例外:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'unknown' },
      { status: 500 },
    );
  }
}

// ───────────────────────────────────────────────────────────────
// GET: 購読状況の確認
// ───────────────────────────────────────────────────────────────
export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth?.tenantId || !canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: '権限がありません' }, { status: auth ? 403 : 401 });
    await loadSystemConfigFromDB();
    const url = new URL(request.url);
    const accountId = url.searchParams.get('account_id') || '';
    if (!accountId) {
      return NextResponse.json({ success: false, error: 'account_id は必須です' }, { status: 400 });
    }

    const loaded = await loadAccountWithToken(accountId, auth.tenantId);
    if (!loaded.ok) {
      return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
    }
    const { account, pageToken } = loaded;

    const metaUrl = `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(
      account.page_id!,
    )}/subscribed_apps`;
    const res = await fetch(metaUrl, { headers: { Authorization: `Bearer ${pageToken}` } });
    const json = (await res.json()) as {
      data?: Array<{ name?: string; subscribed_fields?: string[] }>;
      error?: { message?: string; code?: number };
    };

    if (json.error) {
      return NextResponse.json(
        {
          success: false,
          error: `Meta 購読状況取得失敗: [${json.error.code ?? '?'}] ${json.error.message ?? '応答不正'}`,
        },
        { status: 502 },
      );
    }

    const subscribedFieldsUnion = new Set<string>();
    for (const app of json.data ?? []) {
      for (const f of app.subscribed_fields ?? []) subscribedFieldsUnion.add(f);
    }

    return NextResponse.json({
      success: true,
      apps: json.data ?? [],
      subscribed_fields: Array.from(subscribedFieldsUnion),
      messages_subscribed: subscribedFieldsUnion.has('messages'),
    });
  } catch (err) {
    console.error('[webhook/subscribe:GET] 予期せぬ例外:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'unknown' },
      { status: 500 },
    );
  }
}

// ───────────────────────────────────────────────────────────────
// DELETE: 購読解除
// ───────────────────────────────────────────────────────────────
export async function DELETE(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth?.tenantId || !canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: '権限がありません' }, { status: auth ? 403 : 401 });
    await loadSystemConfigFromDB();
    const url = new URL(request.url);
    const accountId = url.searchParams.get('account_id') || '';
    if (!accountId) {
      return NextResponse.json({ success: false, error: 'account_id は必須です' }, { status: 400 });
    }

    const loaded = await loadAccountWithToken(accountId, auth.tenantId);
    if (!loaded.ok) {
      return NextResponse.json({ success: false, error: loaded.error }, { status: loaded.status });
    }
    const { account, pageToken } = loaded;

    const metaUrl = `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(
      account.page_id!,
    )}/subscribed_apps`;
    const res = await fetch(metaUrl, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${pageToken}` },
    });
    const json = (await res.json()) as {
      success?: boolean;
      error?: { message?: string; code?: number };
    };

    if (json.error || json.success !== true) {
      return NextResponse.json(
        {
          success: false,
          error: `Meta 購読解除失敗: [${json.error?.code ?? '?'}] ${json.error?.message ?? '応答不正'}`,
        },
        { status: 502 },
      );
    }

    const supabase = getSupabase()!;
    await supabase
      .from('accounts')
      .update({ webhook_subscribed_at: null, webhook_subscribed_fields: null })
      .eq('id', account.id);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[webhook/subscribe:DELETE] 予期せぬ例外:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'unknown' },
      { status: 500 },
    );
  }
}
