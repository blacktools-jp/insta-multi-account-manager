/**
 * DM 疎通チェック API
 *
 * GET /api/dm/diagnose?account_id=<accounts.id>
 *
 * アカウント単位で、以下 11 項目を ✅/❌/⚠️ で返す：
 *   1. Meta App Secret 設定
 *   2. Webhook Verify Token 設定
 *   3. アカウント Meta トークン解決
 *   4. トークン有効性（/debug_token）
 *   5. instagram_manage_messages 権限
 *   6. pages_messaging 権限
 *   7. アカウント ID が Instagram 側と一致
 *   8. 自動返信 ON
 *   9. Webhook 受信実績（過去24h）
 *  10. キュー投入実績（過去24h）
 *  11. キュー送信成功（過去24h）
 *
 * 補足情報として、直近24hのキュー status 別件数、
 * 直近の失敗 5 件、直近の受信 3 件も返す。
 *
 * 設計方針:
 *   - トークン本体は絶対にレスポンスに含めない（値漏洩防止）
 *   - 個別チェックが失敗しても他のチェックは続行する（try/catch 粒度を細かく）
 *   - read-only。DB への書き込みは一切行わない。
 */
import { NextResponse } from 'next/server';
import { getAuthContext, canManageMembers } from '@/lib/auth';
import {
  getConfig,
  getSupabase,
  resolveAccountMetaToken,
  loadSystemConfigFromDB,
  sanitizeSecret,
} from '@/lib/instagram';
import { INSTAGRAM_API_VERSION } from '@/lib/constants';

export const dynamic = 'force-dynamic';

type CheckStatus = 'ok' | 'ng' | 'warn' | 'unknown';

interface CheckItem {
  id: number;
  label: string;
  status: CheckStatus;
  detail: string;
  hint?: string;
}

interface QueueStats {
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  skipped: number;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    if (!canManageMembers(auth.tenantRole)) {
      return NextResponse.json({ success: false, error: 'owner/admin権限が必要です' }, { status: 403 });
    }

    await loadSystemConfigFromDB();

    const url = new URL(request.url);
  const accountId = url.searchParams.get('account_id');
  if (!accountId) {
    return NextResponse.json(
      { success: false, error: 'account_id が必要です' },
      { status: 400 },
    );
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'DB未設定（SUPABASE 接続情報を settings で登録してください）' },
      { status: 500 },
    );
  }

  const checks: CheckItem[] = [];
  const config = getConfig();

  // ─── 1. Meta App Secret 設定 ─────────────────────────────
  const appSecret = sanitizeSecret(config.META_APP_SECRET || config.INSTAGRAM_APP_SECRET);
  // 秘密の断片・fingerprintは返さない
  checks.push({
    id: 1,
    label: 'Meta App Secret 設定',
    status: appSecret ? (appSecret.length === 32 ? 'ok' : 'warn') : 'ng',
    detail: appSecret
      ? `設定済み（${appSecret.length}文字）`
      : '未設定',
    hint: !appSecret
      ? '設定ページで INSTAGRAM_APP_SECRET（または META_APP_SECRET）を入力してください。Webhook 署名検証に必須です。'
      : appSecret.length !== 32
        ? `Meta App Secret は通常 32 文字です。現在 ${appSecret.length} 文字で、余分な空白・引用符・改行が含まれている可能性があります。Meta App Dashboard → 設定 → ベーシック → app secret を「表示」して値全体をコピーし、設定画面で保存し直してください。`
        : '不一致が疑われる場合は Meta 管理画面の値で保存し直してください。',
  });

  // ─── 2. Webhook Verify Token 設定 ────────────────────────
  const verifyToken = (config.META_WEBHOOK_VERIFY_TOKEN || config.INSTAGRAM_WEBHOOK_VERIFY_TOKEN || '').trim();
  checks.push({
    id: 2,
    label: 'Webhook Verify Token 設定',
    status: verifyToken ? 'ok' : 'ng',
    detail: verifyToken ? `設定済み（${verifyToken.length}文字）` : '未設定',
    hint: verifyToken
      ? undefined
      : '設定ページで INSTAGRAM_WEBHOOK_VERIFY_TOKEN を入力し、Meta App Dashboard → Webhooks にも同じ値を登録してください。',
  });

  // ─── アカウント取得 ─────────────────────────────────────
  const { data: account, error: accErr } = await supabase
    .from('accounts')
    .select('id, instagram_id, username, tenant_id, token_group_id, dm_auto_reply_enabled, dm_max_replies_per_thread, page_id, page_access_token_encrypted, webhook_subscribed_at, webhook_subscribed_fields')
    .eq('id', accountId)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (accErr || !account) {
    return NextResponse.json({
      success: false,
      error: `アカウントが見つかりません: ${accErr?.message ?? '該当なし'}`,
    }, { status: 404 });
  }

  // ─── 3. アカウント Meta トークン解決 ─────────────────────
  let token: string | null = null;
  try {
    token = account.tenant_id === auth.tenantId
      ? await resolveAccountMetaToken(supabase, account.instagram_id, auth.tenantId)
      : null;
  } catch (e) {
    token = null;
    console.warn('[dm/diagnose] token resolve failed:', e);
  }
  checks.push({
    id: 3,
    label: 'アカウント Meta トークン解決',
    status: token ? 'ok' : 'ng',
    detail: token
      ? `解決成功（token_group_id=${account.token_group_id ?? 'null'}）`
      : 'トークンが取得できませんでした',
    hint: token
      ? undefined
      : '設定ページでトークングループを登録し、このアカウントの token_group_id を正しく紐付けてください。',
  });

  // ─── 4〜6. トークン有効性 & scope チェック ──────────────
  // 判定方針:
  //   ユーザートークン → /me/permissions でスコープ一覧を取得
  //   ページアクセストークン（OAuth）→ /me/permissions は非対応のためアカウントIDルックアップで有効性を確認。
  //   instagram_manage_messages の確認は conversations API（開発モードで誤 190 を返すことがある）を使わず、
  //   Webhook購読フィールドに 'messages' が含まれているかで代替する（購読には同権限が必要なため）。
  let isValid: boolean | null = null;
  let scopes: string[] = [];
  let hasManageMessages = false;
  let hasPagesMessaging = false;
  let debugTokenErrorMsg: string | null = null;

  if (token) {
    try {
      const permRes = await fetch(
        `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/me/permissions`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const permJson: {
        data?: Array<{ permission: string; status: string }>;
        error?: { message?: string; code?: number };
      } = await permRes.json();

      if (!permJson.error && permJson.data) {
        // ユーザートークン：権限一覧を解析
        isValid = true;
        scopes = permJson.data
          .filter((p) => p.status === 'granted')
          .map((p) => p.permission);
        hasManageMessages = scopes.includes('instagram_manage_messages');
        hasPagesMessaging = scopes.includes('pages_messaging');
      } else if (permJson.error?.code === 190 || permJson.error?.code === 102) {
        // トークン失効（コードが明示的に示している場合のみ即 NG）
        isValid = false;
        debugTokenErrorMsg = `[${permJson.error.code}] ${permJson.error.message ?? ''}`;
      } else {
        // ページアクセストークン（OAuth）：/me/permissions 非対応のため別経路で検証
        // 有効性確認: IG アカウント ID ルックアップ（item 7 と同じ方法）
        if (account.instagram_id) {
          const igRes = await fetch(
            `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(account.instagram_id)}?fields=id`,
            { headers: { Authorization: `Bearer ${token}` } },
          );
          const igJson: { id?: string; error?: { message?: string; code?: number } } = await igRes.json();

          if (!igJson.error && igJson.id === account.instagram_id) {
            isValid = true;
            // instagram_manage_messages の確認:
            // conversations API は開発モードで誤って 190 を返すため使わない。
            // 代わりに Webhook 購読フィールドを確認する。
            // messages フィールドを購読するには instagram_manage_messages が必須なため、
            // 購読済みであれば権限が付与されていると判断できる。
            const subscribedFields = (account.webhook_subscribed_fields as string | null) ?? '';
            if (subscribedFields.includes('messages')) {
              hasManageMessages = true;
              hasPagesMessaging = true;
              scopes = ['instagram_manage_messages', 'pages_messaging'];
            } else if (account.page_id && account.page_access_token_encrypted) {
              // Webhook 未購読の場合は subscribed_apps API で直接確認
              try {
                const { decryptToken } = await import('@/lib/crypto');
                const pageToken = decryptToken(account.page_access_token_encrypted);
                const subRes = await fetch(
                  `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(account.page_id)}/subscribed_apps`,
                  { headers: { Authorization: `Bearer ${pageToken}` } },
                );
                const subJson: {
                  data?: Array<{ subscribed_fields?: string[] }>;
                  error?: { message?: string; code?: number };
                } = await subRes.json();
                if (!subJson.error) {
                  const fields = new Set<string>();
                  for (const app of subJson.data ?? []) {
                    for (const f of app.subscribed_fields ?? []) fields.add(f);
                  }
                  if (fields.has('messages')) {
                    hasManageMessages = true;
                    hasPagesMessaging = true;
                    scopes = ['instagram_manage_messages', 'pages_messaging'];
                  }
                }
              } catch { /* 確認失敗は権限不明として扱う */ }
            }
          } else if (igJson.error?.code === 190 || igJson.error?.code === 102) {
            isValid = false;
            debugTokenErrorMsg = `[${igJson.error.code}] ${igJson.error.message ?? ''}`;
          } else {
            isValid = false;
            debugTokenErrorMsg = igJson.error?.message ?? 'アカウントID確認失敗';
          }
        } else {
          debugTokenErrorMsg = permJson.error?.message ?? '/me/permissions エラー（ページトークン非対応の可能性）';
        }
      }
    } catch (e) {
      debugTokenErrorMsg = e instanceof Error ? e.message : 'unknown';
    }
  }

  checks.push({
    id: 4,
    label: 'トークン有効性',
    status: isValid === true ? 'ok' : isValid === false ? 'ng' : 'unknown',
    detail: isValid === true
      ? 'is_valid: true'
      : isValid === false
        ? `is_valid: false（${debugTokenErrorMsg ?? '通信エラー or 期限切れ'}）`
        : token
          ? `確認失敗: ${debugTokenErrorMsg ?? '応答なし'}`
          : 'トークン未解決のためスキップ',
    hint: isValid === true
      ? undefined
      : '設定画面から「Metaでログイン」を再実行してトークンを更新してください。複数アカウントは1回のログインでまとめて更新できます。',
  });

  checks.push({
    id: 5,
    label: 'instagram_manage_messages 権限',
    status: !token || isValid === null ? 'unknown' : hasManageMessages ? 'ok' : 'ng',
    detail: scopes.length > 0
      ? `scopes: ${scopes.join(', ')}`
      : isValid === true
        ? 'Webhook未購読のため確認不可（項目9.5でWebhook購読を先に行ってください）'
        : 'scope 情報を取得できませんでした',
    hint: hasManageMessages
      ? undefined
      : isValid === true
        ? '項目9.5の「Webhookを自動購読する」を先に実行してください。購読後に再診断すると権限が確認できます。'
        : '設定画面から「Metaでログイン」を再実行してトークンを更新してください。',
  });

  checks.push({
    id: 6,
    label: 'pages_messaging 権限',
    status: !token || isValid === null
      ? 'unknown'
      : hasPagesMessaging
        ? 'ok'
        : 'warn',
    detail: hasPagesMessaging
      ? 'scope 付与あり'
      : 'scope 付与なし（Instagram Login 方式なら不要）',
    hint: hasPagesMessaging
      ? undefined
      : 'Facebook ページログイン方式のトークンを使う場合は pages_messaging も必要。Instagram ビジネスログイン方式のみなら無視して構いません。',
  });

  // ─── 7. アカウント ID が Instagram 側と一致 ──────────────
  let igMatch: boolean | null = null;
  let igMatchDetail = '';
  if (token && account.instagram_id) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(account.instagram_id)}?fields=id,username&access_token=${encodeURIComponent(token)}`,
      );
      const json: {
        id?: string;
        username?: string;
        error?: { message?: string; code?: number };
      } = await res.json();
      if (json.error) {
        igMatch = false;
        igMatchDetail = `[${json.error.code ?? '?'}] ${json.error.message ?? 'unknown'}`;
      } else {
        igMatch = json.id === account.instagram_id;
        igMatchDetail = igMatch
          ? `id=${json.id}, username=${json.username ?? '(不明)'}`
          : `不一致: API応答 id=${json.id ?? '(なし)'} / DB=${account.instagram_id}`;
      }
    } catch (e) {
      igMatch = null;
      igMatchDetail = e instanceof Error ? e.message : 'unknown';
    }
  }
  checks.push({
    id: 7,
    label: 'アカウント ID が Instagram 側と一致',
    status: igMatch === true ? 'ok' : igMatch === false ? 'ng' : 'unknown',
    detail: igMatchDetail || (token ? '確認失敗' : 'トークン未解決のためスキップ'),
    hint: igMatch === true
      ? undefined
      : 'accounts.instagram_id には Instagram Business Account ID（数字17桁、例: 17841400000000000）を設定してください。ユーザー名ではありません。',
  });

  // ─── 8. 自動返信 ON ───────────────────────────────────
  checks.push({
    id: 8,
    label: 'DM 自動返信 ON',
    status: account.dm_auto_reply_enabled ? 'ok' : 'ng',
    detail: account.dm_auto_reply_enabled ? '有効' : '無効',
    hint: account.dm_auto_reply_enabled
      ? undefined
      : 'このページ下部の「自動返信を有効化」をONにして保存してください。',
  });

  // ─── 9. Webhook 受信実績（過去24h） ─────────────────────
  let inboundCount = 0;
  const sinceIso = new Date(Date.now() - TWENTY_FOUR_HOURS_MS).toISOString();

  const { count } = await supabase
    .from('dm_messages')
    .select('id, dm_threads!inner(account_id)', { count: 'exact', head: true })
    .eq('dm_threads.account_id', account.id)
    .eq('direction', 'in')
    .gte('created_at', sinceIso);
  inboundCount = count || 0;
  checks.push({
    id: 9,
    label: 'Webhook 受信実績（過去24h）',
    status: inboundCount > 0 ? 'ok' : 'warn',
    detail: `受信 ${inboundCount} 件`,
    hint: inboundCount > 0
      ? undefined
      : 'Meta App Dashboard → Webhooks → Instagram で messages フィールドを購読し、Webhook URL を https://<あなたのドメイン>/insta-manager/api/webhook/instagram に設定してください。',
  });

  // ─── 9.5. Webhook 購読状況（subscribed_apps） ───────────
  // Phase A: OAuth 連携済 (page_id あり) のアカウントのみリアルタイム確認。
  // 未連携アカウントは従来通り項目9の受信実績のみで判定する。
  let webhookMessagesSubscribed: boolean | null = null;
  let webhookCheckDetail = '';
  if (account.page_id && account.page_access_token_encrypted) {
    try {
      const { decryptToken } = await import('@/lib/crypto');
      const pageToken = decryptToken(account.page_access_token_encrypted);
      const res = await fetch(
        `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${encodeURIComponent(account.page_id)}/subscribed_apps?access_token=${encodeURIComponent(pageToken)}`,
      );
      const json: {
        data?: Array<{ name?: string; subscribed_fields?: string[] }>;
        error?: { message?: string; code?: number };
      } = await res.json();
      if (json.error) {
        webhookCheckDetail = `[${json.error.code ?? '?'}] ${json.error.message ?? 'unknown'}`;
        webhookMessagesSubscribed = false;
      } else {
        const union = new Set<string>();
        for (const app of json.data ?? []) {
          for (const f of app.subscribed_fields ?? []) union.add(f);
        }
        webhookMessagesSubscribed = union.has('messages');
        webhookCheckDetail = union.size > 0
          ? `購読済フィールド: ${Array.from(union).join(', ')}`
          : '購読されているフィールドがありません';
      }
    } catch (e) {
      webhookMessagesSubscribed = null;
      webhookCheckDetail = `購読状況取得失敗: ${e instanceof Error ? e.message : 'unknown'}`;
    }
  } else {
    webhookCheckDetail = 'OAuth 未連携のため確認不可（Metaでログインして連携してください）';
  }
  checks.push({
    id: 95,
    label: 'Webhook 自動購読（messages）',
    status: webhookMessagesSubscribed === true ? 'ok' : webhookMessagesSubscribed === false ? 'ng' : 'warn',
    detail: webhookCheckDetail,
    hint: webhookMessagesSubscribed === true
      ? undefined
      : account.page_id
        ? 'ページ下部の「Webhookを自動購読する」ボタンを押してください。失敗する場合はスコープ権限（instagram_manage_messages / pages_manage_metadata）を確認してください。'
        : '設定画面の「Metaでログイン」からアカウントを再連携してください。OAuth 経由でページトークンが保存されると、このチェックが実行できます。',
  });

  // ─── 10・11. キュー集計（過去24h） ──────────────────────
  const queueStats: QueueStats = {
    pending: 0,
    processing: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
  };

  const { data: queueRows } = await supabase
    .from('dm_reply_queue')
    .select('status, created_at, dm_threads!inner(account_id)')
    .eq('dm_threads.account_id', account.id)
    .gte('created_at', sinceIso);

  for (const row of (queueRows || []) as Array<{ status: string }>) {
    if (row.status in queueStats) {
      queueStats[row.status as keyof QueueStats]++;
    }
  }
  const totalQueued =
    queueStats.pending + queueStats.processing + queueStats.sent + queueStats.failed + queueStats.skipped;

  checks.push({
    id: 10,
    label: 'キュー投入実績（過去24h）',
    status: totalQueued > 0 ? 'ok' : 'warn',
    detail: `合計 ${totalQueued} 件（pending=${queueStats.pending} / sent=${queueStats.sent} / failed=${queueStats.failed} / skipped=${queueStats.skipped}）`,
    hint: totalQueued > 0
      ? undefined
      : '受信はあるがキュー投入されていない場合、dm_auto_reply_enabled=false または返信上限到達の可能性があります。',
  });

  checks.push({
    id: 11,
    label: 'キュー送信成功（過去24h）',
    status: queueStats.sent > 0 ? 'ok' : queueStats.failed > 0 ? 'ng' : 'warn',
    detail: `sent=${queueStats.sent} / failed=${queueStats.failed}`,
    hint: queueStats.sent > 0
      ? undefined
      : queueStats.failed > 0
        ? '下の「直近の失敗」欄の error_reason を確認してください。[200] や permission 系なら権限不足、[190] ならトークン期限切れです。'
        : '送信試行自体がまだ起きていません。cron（毎分実行）が動作しているか、または遅延時間待ちの可能性があります。',
  });

  // ─── 直近の失敗 5 件 ───────────────────────────────────
  let recentFailures: Array<{ created_at: string; error_reason: string; attempt_count: number }> = [];
  const { data: fails } = await supabase
    .from('dm_reply_queue')
    .select('created_at, error_reason, attempt_count, dm_threads!inner(account_id)')
    .eq('dm_threads.account_id', account.id)
    .eq('status', 'failed')
    .order('created_at', { ascending: false })
    .limit(5);
  recentFailures = (fails || []) as typeof recentFailures;

  // ─── 直近の受信 3 件 ───────────────────────────────────
  let recentInbound: Array<{ created_at: string; text: string; participant_username: string | null }> = [];
  const { data: inbound } = await supabase
    .from('dm_messages')
    .select('created_at, text, thread_id, dm_threads!inner(account_id, participant_username)')
    .eq('dm_threads.account_id', account.id)
    .eq('direction', 'in')
    .order('created_at', { ascending: false })
    .limit(3);
  recentInbound = ((inbound || []) as Array<{
    created_at: string;
    text: string | null;
    dm_threads: { participant_username: string | null } | { participant_username: string | null }[] | null;
  }>).map(row => {
    const threadRel = Array.isArray(row.dm_threads) ? row.dm_threads[0] : row.dm_threads;
    return {
      created_at: row.created_at,
      text: row.text ?? '',
      participant_username: threadRel?.participant_username ?? null,
    };
  });

  return NextResponse.json({
    success: true,
    account: {
      id: account.id,
      instagram_id: account.instagram_id,
      username: account.username,
      token_group_id: account.token_group_id,
    },
    checks,
    queue_stats_24h: queueStats,
    recent_failures: recentFailures,
    recent_inbound: recentInbound,
  });
  } catch (err: unknown) {
    console.error('[dm/diagnose] unexpected error:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '予期せぬエラーが発生しました' },
      { status: 500 }
    );
  }
}
