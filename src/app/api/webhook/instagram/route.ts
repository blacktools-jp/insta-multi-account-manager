/**
 * Instagram Graph API - DM Webhook エンドポイント
 *
 * GET: Meta ダッシュボードからの verify challenge に応答
 *   /api/webhook/instagram?hub.mode=subscribe&hub.verify_token=<TOKEN>&hub.challenge=<STR>
 *   INSTAGRAM_WEBHOOK_VERIFY_TOKEN と一致すれば challenge をプレーンテキストで返す。
 *
 * POST: DM など messaging イベントを受信
 *   1. raw body を req.text() で取得（JSON.parse より前）
 *   2. X-Hub-Signature-256 を INSTAGRAM_APP_SECRET で HMAC-SHA256 検証。失敗は 403
 *   3. entry[].messaging[] をループ:
 *      - echo (自送信) はスキップ
 *      - recipient.id で accounts を検索（未登録はスキップ）
 *      - dm_threads を upsert、dm_messages(direction='in') を ig_message_id UNIQUE で冪等insert
 *      - 新規挿入された場合のみ、dm_auto_reply_enabled=true AND is_stopped=false
 *        AND ai_reply_count < dm_max_replies_per_thread なら dm_reply_queue へ投入
 *        (scheduled_at = now + random(min,max)分)
 */
import { NextResponse } from 'next/server';
import { getConfig, getSupabase, loadSystemConfigFromDB, sanitizeSecret } from '@/lib/instagram';
import { verifyHubSignature, verifyWebhookToken } from '@/lib/webhook-verify';
import { pickRandomScheduledAt } from '@/lib/instagram-dm';

export const dynamic = 'force-dynamic';

// ───────────────────────────────────────────────────────────────
// GET: Meta の Webhook verify
// ───────────────────────────────────────────────────────────────
export async function GET(request: Request) {
  await loadSystemConfigFromDB();
  const config = getConfig();
  const configuredToken = (config.META_WEBHOOK_VERIFY_TOKEN || config.INSTAGRAM_WEBHOOK_VERIFY_TOKEN || '').trim();

  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  if (!configuredToken) {
    // verify token が未設定なら検証不能。空トークン一致による不正な購読有効化を防ぐため、
    // 比較に進まず常に拒否する（設定不備のため 403）。
    console.error('[webhook] Webhook verify token is not configured.');
    return new NextResponse('forbidden', { status: 403 });
  }
  if (mode === 'subscribe' && token && verifyWebhookToken(token, configuredToken) && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
  return new NextResponse('forbidden', { status: 403 });
}

// ───────────────────────────────────────────────────────────────
// POST: DM 受信イベント
// ───────────────────────────────────────────────────────────────
interface IgMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
  };
}

// コメントイベントの型定義
interface IgCommentValue {
  id?: string;        // コメントID
  text?: string;      // コメント本文
  from?: { id?: string; username?: string };
  media?: { id?: string };
  timestamp?: number;
}

interface IgCommentChange {
  field?: string;
  value?: IgCommentValue;
}

interface IgEntry {
  id?: string;
  time?: number;
  messaging?: IgMessagingEvent[];
  changes?: IgCommentChange[];
}

interface IgWebhookPayload {
  object?: string;
  entry?: IgEntry[];
}

export async function POST(request: Request) {
  await loadSystemConfigFromDB();
  const config = getConfig();
  const appSecret = sanitizeSecret(config.META_APP_SECRET || config.INSTAGRAM_APP_SECRET);
  if (!appSecret) console.warn('[Webhook POST] META_APP_SECRET is not configured; signature verification cannot succeed.');

  // 署名検証のため raw body を取得
  const rawBody = await request.text();
  const supabase = getSupabase();

  // デバッグ用: 到達自体を記録 (署名検証前)
  if (supabase) {
    try {
      await supabase.from('system_kv').upsert({
        key: 'last_webhook_access',
        value: { time: new Date().toISOString(), method: 'POST', bodyLen: rawBody.length },
        updated_at: new Date().toISOString(),
      }, { onConflict: 'key' });
    } catch { /* ignore */ }
  }
  const signature = request.headers.get('x-hub-signature-256');

  // PII / ログインジェクション対策: Raw body と Signature の値は出力しない
  console.log(`[Webhook POST] ペイロード受信。bodyLen=${rawBody.length}, sigPresent=${!!signature}`);

  if (!verifyHubSignature(rawBody, signature, appSecret)) {
    // PII / ログインジェクション対策として body は出さず、メタ情報のみ記録する。
    console.error(
      `[Webhook POST] Signature verification failed. secretConfigured=${!!appSecret} sigPresent=${!!signature} bodyLen=${rawBody.length}`,
    );
    // 署名失敗も記録
    if (supabase) {
      try {
        await supabase.from('system_kv').upsert({
          key: 'last_webhook_error',
          value: { type: 'signature_failed', time: new Date().toISOString() },
          updated_at: new Date().toISOString(),
        }, { onConflict: 'key' });
      } catch { /* ignore */ }
    }
    return NextResponse.json({ success: false, error: 'signature verification failed' }, { status: 403 });
  }

  let payload: IgWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as IgWebhookPayload;
  } catch {
    return NextResponse.json({ success: false, error: 'invalid json' }, { status: 400 });
  }

  // Meta は 2xx を返さないと再送し続けるが、DB未接続では正しく処理できない。
  // ここでは 500 を返して Meta に再配送を任せる（＝安易に 200 を返さない）。
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'db not configured' }, { status: 500 });
  }

  const entries = payload.entry || [];
  const results: { account_ig_id?: string; status: string; reason?: string }[] = [];

  for (const entry of entries) {
    // ─── コメントイベント処理 ───────────────────────────────────
    const changesList = entry.changes || [];
    for (const change of changesList) {
      if (change.field !== 'comments') continue;
      const val = change.value;
      if (!val) continue;

      try {
        const commentId = val.id;
        const commentText = val.text;
        const fromId = val.from?.id;
        const fromUsername = val.from?.username;
        const ts = typeof val.timestamp === 'number' ? new Date(val.timestamp) : new Date();

        // コメントIDもテキストも送信者IDも必要
        if (!commentId || !commentText || !fromId) {
          results.push({ status: 'skipped', reason: 'comment: unsupported payload' });
          continue;
        }

        // entry.id がIGビジネスアカウントID（受信側）
        // Meta の ID は数字のみ。PostgREST の .or() フィルタへ生で埋め込むため、
        // カンマや演算子を含む不正値によるフィルタインジェクションを防ぐ目的で厳格に検証する。
        const recipientId = entry.id;
        if (!recipientId || !/^\d+$/.test(recipientId)) {
          results.push({ status: 'skipped', reason: 'comment: invalid or missing entry.id' });
          continue;
        }

        // accounts から受信側アカウントを検索
        const { data: acct, error: acctErr } = await supabase
          .from('accounts')
          .select('id, instagram_id, page_id, tenant_id, comment_auto_reply_enabled, comment_reply_keywords, dm_delay_min_minutes, dm_delay_max_minutes, dm_max_replies_per_thread')
          .or(`instagram_id.eq.${recipientId},page_id.eq.${recipientId}`)
          .maybeSingle();

        if (acctErr || !acct) {
          results.push({
            account_ig_id: recipientId,
            status: acctErr ? 'failed' : 'skipped',
            reason: acctErr ? `comment account query: ${acctErr.message}` : 'comment: account not registered',
          });
          continue;
        }

        // 自分自身のコメント（from.id === 自IG Account ID）はスキップ
        if (fromId === acct.instagram_id) {
          results.push({ status: 'skipped', reason: 'comment: self comment' });
          continue;
        }

        // コメント自動返信が無効なアカウントはスキップ
        if (!acct.comment_auto_reply_enabled) {
          results.push({ account_ig_id: recipientId, status: 'stored_no_reply', reason: 'comment: auto reply disabled' });
          continue;
        }

        // キーワードフィルタ（空配列の場合は全コメント対象）
        const keywords: unknown[] = Array.isArray(acct.comment_reply_keywords) ? acct.comment_reply_keywords : [];
        if (keywords.length > 0) {
          const lowerText = commentText.toLowerCase();
          // jsonb 由来で文字列以外が混入しても toLowerCase でクラッシュしないよう型を確認する
          const matched = keywords.some((kw) => typeof kw === 'string' && lowerText.includes(kw.toLowerCase()));
          if (!matched) {
            results.push({ account_ig_id: recipientId, status: 'skipped', reason: 'comment: no keyword match' });
            continue;
          }
        }

        // dm_threads を participant_ig_id=fromId で upsert（source='comment'）
        const commentThreadId = `${acct.instagram_id}:${fromId}`;
        const { data: existingCommentThread } = await supabase
          .from('dm_threads')
          .select('id, ai_reply_count, is_stopped')
          .eq('account_id', acct.id)
          .eq('ig_thread_id', commentThreadId)
          .maybeSingle();

        let cThreadId: string;
        if (existingCommentThread) {
          cThreadId = existingCommentThread.id;
          await supabase
            .from('dm_threads')
            .update({ last_message_at: ts.toISOString() })
            .eq('id', cThreadId);
        } else {
          const { data: newCThread, error: insThreadErr } = await supabase
            .from('dm_threads')
            .insert({
              tenant_id: acct.tenant_id || null,
              account_id: acct.id,
              ig_thread_id: commentThreadId,
              participant_ig_id: fromId,
              participant_username: fromUsername || null,
              last_message_at: ts.toISOString(),
              source: 'comment',
            })
            .select('id')
            .single();
          if (insThreadErr || !newCThread) {
            results.push({ account_ig_id: recipientId, status: 'failed', reason: `comment thread insert: ${insThreadErr?.message ?? 'unknown'}` });
            continue;
          }
          cThreadId = newCThread.id;
        }

        // dm_messages に冪等insert（ig_message_id=コメントID、direction='in'）
        const { data: commentMsgUpserted, error: commentMsgErr } = await supabase
          .from('dm_messages')
          .upsert(
            {
              thread_id: cThreadId,
              ig_message_id: commentId,
              direction: 'in',
              text: commentText,
              is_ai_generated: false,
              created_at: ts.toISOString(),
            },
            { onConflict: 'ig_message_id', ignoreDuplicates: true },
          )
          .select('id');

        if (commentMsgErr) {
          results.push({ account_ig_id: recipientId, status: 'failed', reason: `comment message insert: ${commentMsgErr.message}` });
          continue;
        }

        // 重複チェック: 同一コメントIDのキュージョブが既にあればスキップ
        const { data: existingQueue } = await supabase
          .from('dm_reply_queue')
          .select('id')
          .eq('trigger_comment_id', commentId)
          .maybeSingle();

        if (existingQueue) {
          results.push({ account_ig_id: recipientId, status: 'duplicate' });
          continue;
        }

        // コメントメッセージIDを取得
        let commentMsgId: string | undefined;
        if (Array.isArray(commentMsgUpserted) && commentMsgUpserted.length > 0) {
          commentMsgId = commentMsgUpserted[0].id as string;
        } else {
          const { data: existingMsg } = await supabase
            .from('dm_messages')
            .select('id')
            .eq('ig_message_id', commentId)
            .single();
          commentMsgId = existingMsg?.id;
        }

        // dm_reply_queue にコメント起点ジョブを投入
        const commentScheduledAt = pickRandomScheduledAt(
          new Date(),
          acct.dm_delay_min_minutes ?? 3,
          acct.dm_delay_max_minutes ?? 15,
        );
        const { error: commentQueueErr } = await supabase.from('dm_reply_queue').insert({
          thread_id: cThreadId,
          trigger_message_id: commentMsgId || null,
          scheduled_at: commentScheduledAt,
          status: 'pending',
          trigger_type: 'comment',
          trigger_comment_id: commentId,
        });
        if (commentQueueErr) {
          results.push({ account_ig_id: recipientId, status: 'failed', reason: `comment queue insert: ${commentQueueErr.message}` });
          continue;
        }

        results.push({ account_ig_id: recipientId, status: 'queued' });
      } catch (e) {
        console.error('[webhook/instagram] コメントイベント 予期せぬ例外:', e);
        results.push({ status: 'failed', reason: e instanceof Error ? e.message : 'unknown' });
      }
    }

    // ─── メッセージング（DM）イベント処理 ────────────────────────
    const messagingList = entry.messaging || [];
    for (const msg of messagingList) {
      try {
        const senderId = msg.sender?.id;
        const recipientId = msg.recipient?.id;
        const messageId = msg.message?.mid;
        const text = msg.message?.text;
        const isEcho = msg.message?.is_echo === true;
        const ts = typeof msg.timestamp === 'number' ? new Date(msg.timestamp) : new Date();

        // echo (自分が送った out メッセージの通知) はスキップ
        if (isEcho) {
          results.push({ status: 'skipped', reason: 'echo' });
          continue;
        }
        // text が無い（リアクション・添付等）は現段階では非対応
        if (!text || !senderId || !recipientId || !messageId) {
          results.push({ status: 'skipped', reason: 'unsupported payload' });
          continue;
        }
        // recipientId は後段で PostgREST の .or() フィルタへ生で埋め込むため、
        // Meta の数字のみ ID であることを検証してフィルタインジェクションを防ぐ。
        if (!/^\d+$/.test(recipientId)) {
          results.push({ status: 'skipped', reason: 'invalid recipient id' });
          continue;
        }

        // 自送信防止: recipient == 自分のIGアカウント、sender == 自分、なら out なのでスキップ
        if (senderId === recipientId) {
          results.push({ status: 'skipped', reason: 'self-to-self' });
          continue;
        }

        // recipient.id = 自 IG Business Account または Page ID。accounts から引く
        const { data: account, error: accErr } = await supabase
          .from('accounts')
          .select('id, instagram_id, page_id, tenant_id, dm_auto_reply_enabled, dm_delay_min_minutes, dm_delay_max_minutes, dm_max_replies_per_thread')
          .or(`instagram_id.eq.${recipientId},page_id.eq.${recipientId}`)
          .maybeSingle();

        if (accErr || !account) {
          console.warn(`[Webhook POST] Account lookup failed for recipientId: ${recipientId}${accErr ? `: ${accErr.message}` : ''}`);
          if (!accErr) {
            try {
              const now = new Date().toISOString();
              await supabase.from('system_kv').upsert({
                key: 'last_unknown_recipient',
                value: { recipientId, time: now },
                updated_at: now,
              }, { onConflict: 'key' });
            } catch { /* ignore */ }
          }
          results.push({
            account_ig_id: recipientId,
            status: accErr ? 'failed' : 'skipped',
            reason: accErr ? 'query error' : 'account not registered'
          });
          continue;
        }

        // sender == 自分のIGアカウントの場合も out の誤通知とみなしスキップ
        if (senderId === account.instagram_id) {
          results.push({ status: 'skipped', reason: 'sender is self' });
          continue;
        }

        // dm_threads の upsert（相手×アカウント単位）
        // ig_thread_id は Meta 公式には会話IDが別途発行されるが、
        // Instagram Messaging では sender/recipient の組から再現可能なため
        // 「<account.instagram_id>:<participant_ig_id>」を合成キーとする。
        const igThreadId = `${account.instagram_id}:${senderId}`;

        const { data: existingThread } = await supabase
          .from('dm_threads')
          .select('id, ai_reply_count, is_stopped')
          .eq('account_id', account.id)
          .eq('ig_thread_id', igThreadId)
          .maybeSingle();

        let threadId: string;
        if (existingThread) {
          threadId = existingThread.id;
          await supabase
            .from('dm_threads')
            .update({ last_message_at: ts.toISOString() })
            .eq('id', threadId);
        } else {
          const { data: newThread, error: insThreadErr } = await supabase
            .from('dm_threads')
            .insert({
              tenant_id: account.tenant_id || null,
              account_id: account.id,
              ig_thread_id: igThreadId,
              participant_ig_id: senderId,
              last_message_at: ts.toISOString(),
            })
            .select('id')
            .single();
          if (insThreadErr || !newThread) {
            results.push({ account_ig_id: recipientId, status: 'failed', reason: `thread insert: ${insThreadErr?.message ?? 'unknown'}` });
            continue;
          }
          threadId = newThread.id;
        }

        // dm_messages に冪等 insert（ig_message_id UNIQUE + ON CONFLICT DO NOTHING）
        // Supabase クライアントは raw ON CONFLICT をサポートしないため upsert で代用。
        const { data: upserted, error: insMsgErr } = await supabase
          .from('dm_messages')
          .upsert(
            {
              thread_id: threadId,
              ig_message_id: messageId,
              direction: 'in',
              text,
              is_ai_generated: false,
              created_at: ts.toISOString(),
            },
            { onConflict: 'ig_message_id', ignoreDuplicates: true },
          )
          .select('id');

        if (insMsgErr) {
          results.push({ account_ig_id: recipientId, status: 'failed', reason: `message insert: ${insMsgErr.message}` });
          continue;
        }

        // ignoreDuplicates=true で既存行があると upserted は空配列になる → 再送判定
        let newMessageId: string;
        if (Array.isArray(upserted) && upserted.length > 0) {
          newMessageId = upserted[0].id as string;
        } else {
          const { data: existingMsg } = await supabase
            .from('dm_messages')
            .select('id')
            .eq('ig_message_id', messageId)
            .single();
          if (!existingMsg) {
            results.push({ account_ig_id: recipientId, status: 'failed', reason: 'message id fetch failed' });
            continue;
          }
          newMessageId = existingMsg.id;
          
          const { data: q } = await supabase
            .from('dm_reply_queue')
            .select('id')
            .eq('trigger_message_id', newMessageId)
            .maybeSingle();
            
          if (q) {
            results.push({ account_ig_id: recipientId, status: 'duplicate' });
            continue;
          }
        }

        // 自動返信の条件チェック
        if (!account.dm_auto_reply_enabled) {
          results.push({ account_ig_id: recipientId, status: 'stored_no_reply', reason: 'auto reply disabled' });
          continue;
        }
        if (existingThread?.is_stopped) {
          results.push({ account_ig_id: recipientId, status: 'stored_no_reply', reason: 'thread stopped' });
          continue;
        }
        const currentReplyCount = existingThread?.ai_reply_count ?? 0;
        if (currentReplyCount >= (account.dm_max_replies_per_thread ?? 0)) {
          results.push({ account_ig_id: recipientId, status: 'stored_no_reply', reason: 'reply limit reached' });
          continue;
        }

        // ランダム遅延でキュー投入
        const scheduledAt = pickRandomScheduledAt(
          new Date(),
          account.dm_delay_min_minutes ?? 3,
          account.dm_delay_max_minutes ?? 15,
        );
        const { error: queueErr } = await supabase.from('dm_reply_queue').insert({
          thread_id: threadId,
          trigger_message_id: newMessageId,
          scheduled_at: scheduledAt,
          status: 'pending',
        });
        if (queueErr) {
          results.push({ account_ig_id: recipientId, status: 'failed', reason: `queue insert: ${queueErr.message}` });
          continue;
        }

        results.push({ account_ig_id: recipientId, status: 'queued' });
      } catch (e) {
        console.error('[webhook/instagram] 予期せぬ例外:', e);
        results.push({ status: 'failed', reason: e instanceof Error ? e.message : 'unknown' });
      }
    }
  }

  // Meta は 200 を要求する。個別失敗はログに残すが HTTP は 200。
  console.log('[Webhook POST] Complete. Results:', JSON.stringify(results, null, 2));
  return NextResponse.json({ success: true, processed: results.length, results });
}
