/**
 * DM 返信キュー消化ワーカー
 *
 * cron から毎分呼ばれ、status='pending' AND scheduled_at<=now() のジョブを
 * 最大 DM_BATCH_PER_TICK 件処理する。
 *
 * 処理内容:
 *   1. pending ジョブを取得し、楽観ロックで processing に遷移
 *   2. スレッド・アカウント・最近のメッセージ履歴を取得
 *   3. 返信可否の最終チェック（is_stopped / ai_reply_count / Meta 24h ポリシー）
 *   4. AI で返信本文を生成（system_config の AI_PROVIDER/AI_MODEL を使用）
 *   5. Instagram Graph API でDM送信
 *   6. 送信成功: dm_messages(out) 挿入、dm_threads.ai_reply_count++ & is_stopped 更新
 *   7. 失敗: attempt_count++、3回で failed に遷移
 *
 * 危険ポイント:
 *   - AI キー未設定やトークン未設定は「安易にスキップ」せず failed にする
 *     （サイレントに処理を進めると運用で気づけないため）
 *   - 24 時間ポリシー超過のみ例外的に skipped（Metaポリシー違反回避）
 *
 * Meta DM 送信の仕様:
 *   - エンドポイント: POST graph.facebook.com/<ver>/{PAGE_ID}/messages
 *   - トークン: accounts.page_access_token_encrypted を復号したページアクセストークン
 *   - システムユーザートークン（投稿用の getTenantMetaToken/getMetaToken）では送信不可
 *   - page_id / page_access_token_encrypted が未登録の場合は再連携が必要なため即 failed
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptToken, isEncryptionConfigured } from '@/lib/crypto';
import { getAIProvider, type AIConfig } from '@/lib/ai-client';
import {
  sendDirectMessage,
  sendPrivateReply,
  buildDmSystemPrompt,
  toChatMessages,
} from '@/lib/instagram-dm';

/** 1 tick で処理する最大ジョブ数 (publish 側の INSIGHT_BATCH_PER_TICK 準拠) */
export const DM_BATCH_PER_TICK = 5;

/** 直近メッセージ履歴の取得件数 (AI へ渡す文脈の深さ) */
const HISTORY_LIMIT = 10;

/** 1 ジョブの最大リトライ回数 */
const MAX_ATTEMPTS = 3;

/** Meta DM ポリシー: 最後の相手メッセージから 24h 以内のみ返信可 */
const META_24H_POLICY_MS = 24 * 3600 * 1000;

interface QueueRow {
  id: string;
  thread_id: string;
  trigger_message_id: string | null;
  scheduled_at: string;
  status: string;
  attempt_count: number;
  /** キュー投入のトリガー種別: dm=DM受信起点、comment=コメント起点 */
  trigger_type: 'dm' | 'comment';
  /** コメント起点の場合のMetaコメントID */
  trigger_comment_id: string | null;
}

interface ThreadRow {
  id: string;
  tenant_id: string | null;
  account_id: string;
  ig_thread_id: string;
  participant_ig_id: string;
  participant_username: string | null;
  last_message_at: string | null;
  ai_reply_count: number;
  is_stopped: boolean;
}

interface AccountRow {
  id: string;
  instagram_id: string;
  tenant_id: string | null;
  token_group_id: string | null;
  dm_auto_reply_enabled: boolean;
  dm_system_prompt: string | null;
  dm_goal: string | null;
  dm_max_replies_per_thread: number;
  /** Facebook ページ ID（DM 送信エンドポイントに使用） */
  page_id: string | null;
  /** AES-256-GCM で暗号化されたページアクセストークン（instagram_manage_messages 権限必須） */
  page_access_token_encrypted: string | null;
  /** コメント自動返信機能の有効/無効フラグ */
  comment_auto_reply_enabled: boolean;
  /** コメント起点DM の固定文テンプレート（NULL の場合は AI 生成） */
  comment_dm_template: string | null;
}

interface MessageRow {
  direction: 'in' | 'out';
  text: string | null;
  created_at: string;
}

/**
 * cron から呼ばれるエントリポイント。
 * 返り値は処理したジョブ数（ログ目的）。例外は投げずに内部でログするのみ。
 */
export async function processDmReplyQueue(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  config: AIConfig & Record<string, string | undefined>,
): Promise<{ processed: number; sent: number; failed: number; skipped: number }> {
  const stats = { processed: 0, sent: 0, failed: 0, skipped: 0 };

  // 1. pending ジョブを取得
  const nowIso = new Date().toISOString();
  const { data: pendingJobs, error: pendErr } = await supabase
    .from('dm_reply_queue')
    .select('id, thread_id, trigger_message_id, scheduled_at, status, attempt_count, trigger_type, trigger_comment_id')
    .eq('status', 'pending')
    .lte('scheduled_at', nowIso)
    .order('scheduled_at', { ascending: true })
    .limit(DM_BATCH_PER_TICK);

  if (pendErr) {
    console.error('[dm-queue] pending取得失敗:', pendErr.message);
    return stats;
  }
  if (!pendingJobs || pendingJobs.length === 0) return stats;

  for (const job of pendingJobs as QueueRow[]) {
    // 楽観ロック: status=pending のジョブのみ processing へ
    const { data: locked, error: lockErr } = await supabase
      .from('dm_reply_queue')
      .update({ status: 'processing' })
      .eq('id', job.id)
      .eq('status', 'pending')
      .select('id');
    if (lockErr || !locked || locked.length === 0) continue;

    stats.processed++;

    try {
      await processOne(supabase, config, job, stats);
    } catch (e) {
      console.error('[dm-queue] 予期せぬ例外:', e);
      await markFailed(supabase, job, `unexpected: ${e instanceof Error ? e.message : 'unknown'}`);
      stats.failed++;
    }
  }
  return stats;
}

/** 1 ジョブを処理する本体 */
async function processOne(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  config: AIConfig & Record<string, string | undefined>,
  job: QueueRow,
  stats: { processed: number; sent: number; failed: number; skipped: number },
): Promise<void> {
  // スレッド取得
  const { data: thread, error: threadErr } = await supabase
    .from('dm_threads')
    .select('id, tenant_id, account_id, ig_thread_id, participant_ig_id, participant_username, last_message_at, ai_reply_count, is_stopped')
    .eq('id', job.thread_id)
    .single();

  if (threadErr || !thread) {
    await markFailed(supabase, job, `thread not found: ${threadErr?.message ?? 'null'}`);
    stats.failed++;
    return;
  }
  const t = thread as ThreadRow;

  // アカウント取得（DM 送信に必要な page_id / page_access_token_encrypted も取得する）
  const { data: account, error: accErr } = await supabase
    .from('accounts')
    .select('id, instagram_id, tenant_id, token_group_id, dm_auto_reply_enabled, dm_system_prompt, dm_goal, dm_max_replies_per_thread, page_id, page_access_token_encrypted, comment_auto_reply_enabled, comment_dm_template')
    .eq('id', t.account_id)
    .single();
  if (accErr || !account) {
    await markFailed(supabase, job, `account not found: ${accErr?.message ?? 'null'}`);
    stats.failed++;
    return;
  }
  const a = account as AccountRow;

  // ─── コメント起点の場合の有効フラグチェック ───
  // comment_auto_reply_enabled が false の場合はスキップ
  if (job.trigger_type === 'comment' && !a.comment_auto_reply_enabled) {
    await markSkipped(supabase, job, 'comment auto reply disabled');
    stats.skipped++;
    return;
  }

  // 返信可否の最終チェック（DM起点の場合のみ dm_auto_reply_enabled を確認）
  if (job.trigger_type !== 'comment' && !a.dm_auto_reply_enabled) {
    await markSkipped(supabase, job, 'auto reply disabled');
    stats.skipped++;
    return;
  }
  if (t.is_stopped) {
    await markSkipped(supabase, job, 'thread stopped');
    stats.skipped++;
    return;
  }
  if (t.ai_reply_count >= a.dm_max_replies_per_thread) {
    await markSkipped(supabase, job, 'reply limit reached');
    stats.skipped++;
    return;
  }

  // ─── 会話履歴取得（時系列降順 → 反転して昇順に変換） ───
  // 24h ポリシー判定を履歴取得後に行うため、先に履歴を取得する。
  // thread.last_message_at は自分の送信時刻でも更新されるため基準として使用しない。
  const { data: recentMsgs, error: msgsErr } = await supabase
    .from('dm_messages')
    .select('direction, text, created_at')
    .eq('thread_id', t.id)
    .order('created_at', { ascending: false })
    .limit(HISTORY_LIMIT);

  if (msgsErr) {
    await bumpAttemptOrFail(supabase, job, `history fetch: ${msgsErr.message}`);
    stats.failed++;
    return;
  }
  const history = ((recentMsgs || []) as MessageRow[])
    .slice()
    .reverse()
    .filter(r => r.direction === 'in' || r.direction === 'out') as { direction: 'in' | 'out'; text: string | null; created_at: string }[];

  // コメント起点かつ初回送信（outメッセージが存在しない）かを判定
  const isFirstCommentReply =
    job.trigger_type === 'comment' &&
    !history.some(r => r.direction === 'out');

  if (isFirstCommentReply) {
    // ─── コメント起点 初回: プライベートリプライ（comment_id宛）─────
    // コメントから7日以内のみ送信可（Meta ポリシー）
    // コメントの受信時刻は dm_messages の inbound created_at で判定する
    const lastInboundForComment = [...history].reverse().find(r => r.direction === 'in');
    if (lastInboundForComment) {
      const META_7DAY_POLICY_MS = 7 * 24 * 3600 * 1000;
      const diffMs = Date.now() - new Date(lastInboundForComment.created_at).getTime();
      if (diffMs > META_7DAY_POLICY_MS) {
        await markSkipped(supabase, job, 'コメントから7日超過(Metaポリシー)');
        stats.skipped++;
        return;
      }
    }

    if (!job.trigger_comment_id) {
      await markFailed(supabase, job, 'コメント起点ジョブに trigger_comment_id が未設定です');
      stats.failed++;
      return;
    }

    // ページトークン取得と復号
    if (!isEncryptionConfigured()) {
      await markFailed(supabase, job, 'CONFIG_ENCRYPTION_KEY が未設定のためページトークンを復号できません。サーバーの .env.local に CONFIG_ENCRYPTION_KEY を設定して PM2 を再起動してください。');
      stats.failed++;
      return;
    }
    if (!a.page_id || !a.page_access_token_encrypted) {
      await markFailed(supabase, job, 'ページトークン未登録: アカウント設定の「Metaでログイン」で再連携してください。');
      stats.failed++;
      return;
    }
    let pageTokenForComment: string;
    try {
      pageTokenForComment = decryptToken(a.page_access_token_encrypted);
    } catch (e) {
      await markFailed(supabase, job, `ページトークン復号失敗（鍵不一致または改ざん）: ${e instanceof Error ? e.message : 'unknown'} — 「Metaでログイン」で再連携してください。`);
      stats.failed++;
      return;
    }

    // テンプレートがあれば AI 生成をスキップ、なければ AI 生成
    let commentDraft: string;
    if (a.comment_dm_template && a.comment_dm_template.trim()) {
      // 固定文テンプレートを使用（AI 不使用）
      commentDraft = a.comment_dm_template.trim();
    } else {
      // AI 生成（テンプレート未設定時）
      try {
        const provider = getAIProvider(config as AIConfig);
        const systemPrompt = buildDmSystemPrompt({
          systemPrompt: a.dm_system_prompt,
          goal: a.dm_goal,
          participantUsername: t.participant_username,
        });
        const chatMessages = toChatMessages(history as { direction: 'in' | 'out'; text: string | null }[]);
        commentDraft = (await provider.generateChat(chatMessages, systemPrompt)).trim();
        if (!commentDraft) throw new Error('AIから空の応答が返されました');
      } catch (e) {
        await bumpAttemptOrFail(supabase, job, `ai: ${e instanceof Error ? e.message : 'unknown'}`);
        stats.failed++;
        return;
      }
    }

    // ai_draft を保存しておく（送信失敗時にも残る）
    await supabase.from('dm_reply_queue').update({ ai_draft: commentDraft }).eq('id', job.id);

    // プライベートリプライ送信（recipient: { comment_id }）
    const commentSendRes = await sendPrivateReply(
      a.page_id,
      pageTokenForComment,
      job.trigger_comment_id,
      commentDraft,
    );
    if (!commentSendRes.success) {
      await bumpAttemptOrFail(supabase, job, `send: ${commentSendRes.error ?? 'unknown'}`);
      stats.failed++;
      return;
    }

    // dm_messages(out) 挿入 + dm_threads カウント更新
    const commentSentAt = new Date().toISOString();
    const { error: commentOutInsErr } = await supabase.from('dm_messages').insert({
      thread_id: t.id,
      ig_message_id: commentSendRes.igMessageId || null,
      direction: 'out',
      text: commentDraft,
      is_ai_generated: !a.comment_dm_template,
      created_at: commentSentAt,
      sent_at: commentSentAt,
    });
    if (commentOutInsErr) {
      console.error('[dm-queue] コメント返信 out message insert 失敗:', commentOutInsErr.message);
    }

    const nextCommentCount = t.ai_reply_count + 1;
    const shouldCommentStop = nextCommentCount >= a.dm_max_replies_per_thread;
    await supabase
      .from('dm_threads')
      .update({ ai_reply_count: nextCommentCount, is_stopped: shouldCommentStop, last_message_at: commentSentAt })
      .eq('id', t.id);

    await supabase
      .from('dm_reply_queue')
      .update({ status: 'sent', processed_at: commentSentAt })
      .eq('id', job.id);
    stats.sent++;
    return;
  }

  // ─── DM起点 または コメント起点2通目以降: 通常のDMフロー ─────

  // 最後が user(in) で終わっていないと AI への投入が不自然になる
  if (history.length === 0 || history[history.length - 1].direction !== 'in') {
    await markSkipped(supabase, job, 'no pending inbound message');
    stats.skipped++;
    return;
  }

  // ─── Meta 24 時間ポリシー ───
  // 判定基準: 最新の inbound（direction='in'）メッセージの created_at を使用する。
  // thread.last_message_at は自分の送信（direction='out'）でも更新されるため、
  // それを使うと 24h 制限が実質無効化される（送信するたびに基準時刻が延びる）。
  const lastInbound = [...history].reverse().find(r => r.direction === 'in');
  if (lastInbound) {
    const diffMs = Date.now() - new Date(lastInbound.created_at).getTime();
    if (diffMs > META_24H_POLICY_MS) {
      await markSkipped(supabase, job, 'meta 24h policy exceeded');
      stats.skipped++;
      return;
    }
  }

  // ─── ページトークンの取得と復号 ───
  // Meta 仕様: DM 送信は page_access_token（ページアクセストークン）が必須。
  // システムユーザートークン（getTenantMetaToken / getMetaToken）では 400 エラーになる。
  // トークンは accounts.page_access_token_encrypted に暗号化保存されている。
  if (!isEncryptionConfigured()) {
    // 環境変数 CONFIG_ENCRYPTION_KEY 未設定: 再起動しても解決しないため即 failed
    await markFailed(supabase, job, 'CONFIG_ENCRYPTION_KEY が未設定のためページトークンを復号できません。サーバーの .env.local に CONFIG_ENCRYPTION_KEY を設定して PM2 を再起動してください。');
    stats.failed++;
    return;
  }
  if (!a.page_id || !a.page_access_token_encrypted) {
    // page_id / page_access_token_encrypted 未登録: OAuth 再連携しないと解決しないため即 failed
    await markFailed(supabase, job, 'ページトークン未登録: アカウント設定の「Metaでログイン」で再連携してください。');
    stats.failed++;
    return;
  }
  let pageToken: string;
  try {
    pageToken = decryptToken(a.page_access_token_encrypted);
  } catch (e) {
    // 鍵不一致・改ざん: 再連携しないと解決しないため即 failed
    await markFailed(supabase, job, `ページトークン復号失敗（鍵不一致または改ざん）: ${e instanceof Error ? e.message : 'unknown'} — 「Metaでログイン」で再連携してください。`);
    stats.failed++;
    return;
  }

  // AI プロバイダ生成
  let aiDraft: string;
  try {
    const provider = getAIProvider(config as AIConfig);
    const systemPrompt = buildDmSystemPrompt({
      systemPrompt: a.dm_system_prompt,
      goal: a.dm_goal,
      participantUsername: t.participant_username,
    });
    // history の型を toChatMessages が要求する型に合わせてキャスト
    const chatMessages = toChatMessages(history as { direction: 'in' | 'out'; text: string | null }[]);
    aiDraft = (await provider.generateChat(chatMessages, systemPrompt)).trim();
    if (!aiDraft) throw new Error('AIから空の応答が返されました');
  } catch (e) {
    await bumpAttemptOrFail(supabase, job, `ai: ${e instanceof Error ? e.message : 'unknown'}`);
    stats.failed++;
    return;
  }

  // ai_draft を保存しておく（送信失敗時にも残る）
  await supabase.from('dm_reply_queue').update({ ai_draft: aiDraft }).eq('id', job.id);

  // ─── Graph API でDM送信 ───
  // 第1引数は page_id（Facebook ページ ID）、トークンはページアクセストークンを使用
  const sendRes = await sendDirectMessage(a.page_id, pageToken, t.participant_ig_id, aiDraft);
  if (!sendRes.success) {
    await bumpAttemptOrFail(supabase, job, `send: ${sendRes.error ?? 'unknown'}`);
    stats.failed++;
    return;
  }

  // dm_messages(out) 挿入 + dm_threads カウント更新
  const sentAt = new Date().toISOString();
  const { error: outInsErr } = await supabase.from('dm_messages').insert({
    thread_id: t.id,
    ig_message_id: sendRes.igMessageId || null,
    direction: 'out',
    text: aiDraft,
    is_ai_generated: true,
    created_at: sentAt,
    sent_at: sentAt,
  });
  if (outInsErr) {
    // 送信は成功しているので failed にはせず、ログに残して sent にする
    console.error('[dm-queue] out message insert failed:', outInsErr.message);
  }

  const nextCount = t.ai_reply_count + 1;
  const shouldStop = nextCount >= a.dm_max_replies_per_thread;
  await supabase
    .from('dm_threads')
    .update({ ai_reply_count: nextCount, is_stopped: shouldStop, last_message_at: sentAt })
    .eq('id', t.id);

  await supabase
    .from('dm_reply_queue')
    .update({ status: 'sent', processed_at: sentAt })
    .eq('id', job.id);
  stats.sent++;
}

// ─── ユーティリティ ────────────────────────────────────────────

async function markFailed(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  job: QueueRow,
  reason: string,
): Promise<void> {
  await supabase
    .from('dm_reply_queue')
    .update({
      status: 'failed',
      error_reason: reason,
      attempt_count: job.attempt_count + 1,
      processed_at: new Date().toISOString(),
    })
    .eq('id', job.id);
}

async function markSkipped(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  job: QueueRow,
  reason: string,
): Promise<void> {
  await supabase
    .from('dm_reply_queue')
    .update({
      status: 'skipped',
      error_reason: reason,
      processed_at: new Date().toISOString(),
    })
    .eq('id', job.id);
}

/**
 * リトライ上限未満なら attempt_count++ して pending に戻す（再試行）。
 * 上限到達なら failed 確定。
 */
async function bumpAttemptOrFail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  job: QueueRow,
  reason: string,
): Promise<void> {
  const nextAttempt = job.attempt_count + 1;
  if (nextAttempt >= MAX_ATTEMPTS) {
    await supabase
      .from('dm_reply_queue')
      .update({
        status: 'failed',
        error_reason: reason,
        attempt_count: nextAttempt,
        processed_at: new Date().toISOString(),
      })
      .eq('id', job.id);
    return;
  }
  await supabase
    .from('dm_reply_queue')
    .update({
      status: 'pending',
      error_reason: reason,
      attempt_count: nextAttempt,
      // 次回再試行は 5 分後に（失敗が繰り返し cron を圧迫しないよう）
      scheduled_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    })
    .eq('id', job.id);
}
