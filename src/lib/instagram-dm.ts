/**
 * Instagram Graph API - DM 送信と会話ヘルパー
 *
 * 送信系 API:
 *   - Direct Message: POST https://graph.facebook.com/<ver>/{PAGE_ID}/messages
 *     body: { recipient: { id }, message: { text } }
 *     access_token は Authorization: Bearer ヘッダで渡す（URLへの埋め込みはログ漏洩リスクがあるため禁止）
 *
 * Meta 仕様:
 *   - エンドポイントは IG ビジネスアカウント ID ではなく Facebook ページ ID を使用する
 *   - トークンは instagram_manage_messages 権限を持つページアクセストークンが必須
 *   - システムユーザートークン（投稿用）では 400 エラーになるため使用禁止
 *
 * DM 送信は Meta のメッセージングレート（1秒1件目安）が存在する。
 * publish 用 rate limit とは別系統なので独立した記録が必要。
 */
import { INSTAGRAM_API_VERSION } from '@/lib/constants';
import type { ChatMessage } from '@/lib/ai-providers/types';

/** DM 送信結果 */
export interface SendDmResult {
  success: boolean;
  igMessageId?: string;
  error?: string;
}

/**
 * Facebook ページ経由で相手 IG ユーザへ DM を送る。
 *
 * Meta 仕様に基づく正しい実装:
 *   - URL: POST graph.facebook.com/<ver>/{pageId}/messages
 *   - トークン: ページアクセストークン（instagram_manage_messages 権限必須）
 *   - トークン渡し方: Authorization: Bearer ヘッダ（URL クエリへの埋め込みはログ漏洩リスクのため使用しない）
 *
 * @param pageId       Facebook ページ ID（accounts.page_id に保存されている値）
 * @param accessToken  ページアクセストークン（accounts.page_access_token_encrypted を復号した値）
 * @param recipientIgId  受信者 Instagram Scoped ID（Webhook ペイロードの sender.id）
 * @param text  送信する本文
 */
export async function sendDirectMessage(
  pageId: string,
  accessToken: string,
  recipientIgId: string,
  text: string,
): Promise<SendDmResult> {
  if (!text || text.trim().length === 0) {
    return { success: false, error: '送信テキストが空です' };
  }

  // URL にトークンを含めない（PM2 ログ・nginx アクセスログへの漏洩を防ぐ）
  const url = `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${pageId}/messages`;
  const body = {
    recipient: { id: recipientIgId },
    message: { text },
  };

  let res: Response;
  let data: Record<string, unknown>;

  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Bearer ヘッダでトークンを渡す（Meta Graph API は Bearer 認証に対応）
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });
    data = await res.json() as Record<string, unknown>;
  } catch (networkErr) {
    // ネットワーク例外（DNS 解決失敗・タイムアウト等）を捕捉して success:false を返す
    const msg = networkErr instanceof Error ? networkErr.message : 'ネットワークエラー';
    console.error('[instagram-dm] ネットワーク例外:', JSON.stringify({
      page_id: pageId,
      recipient: recipientIgId,
      error: msg,
    }));
    return { success: false, error: `ネットワークエラー: ${msg}` };
  }

  if (data.error) {
    // PM2 ログにも詳細を出す（DB の error_reason だけでは気づきにくいため）
    const errObj = data.error as Record<string, unknown>;
    console.error('[instagram-dm] send failed:', JSON.stringify({
      page_id: pageId,
      recipient: recipientIgId,
      error: data.error,
    }));
    return { success: false, error: `[${errObj.code ?? '?'}] ${errObj.message ?? 'unknown'}` };
  }
  // レスポンス例: { recipient_id, message_id }
  return { success: true, igMessageId: data.message_id as string | undefined };
}

/**
 * AI へ渡す system prompt を組み立てる。
 * アカウント固有のキャラ設定 (dm_system_prompt) と会話ゴール (dm_goal) を連結し、
 * 相手の username など軽い文脈も末尾に付加する。
 * 空のフィールドは省く（誤った空文字注入を避けるため）。
 */
export function buildDmSystemPrompt(input: {
  systemPrompt: string | null | undefined;
  goal: string | null | undefined;
  participantUsername: string | null | undefined;
}): string {
  const parts: string[] = [];
  if (input.systemPrompt && input.systemPrompt.trim()) {
    parts.push(input.systemPrompt.trim());
  }
  if (input.goal && input.goal.trim()) {
    parts.push(`【会話のゴール】\n${input.goal.trim()}`);
  }
  if (input.participantUsername && input.participantUsername.trim()) {
    parts.push(`【相手のユーザー名】@${input.participantUsername.trim()}`);
  }
  parts.push(
    [
      '【出力ルール】',
      '- 出力は相手への返信本文のみ。引用符や前置き、宛名（「〇〇さん」など）は付けない。',
      '- Instagram DM として自然な日本語で、1〜3文程度。',
      '- URL・電話番号・メールアドレス等の個人情報は含めない。',
    ].join('\n'),
  );
  return parts.join('\n\n');
}

/**
 * dm_messages のレコード列を ChatMessage[] に変換する（時系列昇順前提）。
 * direction='in'  -> role='user'
 * direction='out' -> role='assistant'
 */
export function toChatMessages(
  rows: { direction: 'in' | 'out'; text: string | null }[],
): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const r of rows) {
    if (!r.text) continue;
    out.push({ role: r.direction === 'in' ? 'user' : 'assistant', content: r.text });
  }
  return out;
}

/**
 * コメントへのプライベートリプライを送信する（Meta プライベートリプライ API）。
 *
 * Meta 仕様:
 *   - エンドポイント: POST graph.facebook.com/<ver>/{PAGE_ID}/messages
 *   - recipient: { comment_id: "<コメントID>" }  ← DM送信時の { id } とは異なる
 *   - コメントから7日以内のみ送信可能（超過時は Meta が 400 を返す）
 *   - トークン: ページアクセストークン（instagram_manage_messages 権限必須）
 *   - URL にトークンを含めない（PM2 ログ・nginx アクセスログへの漏洩を防ぐ）
 *
 * @param pageId      Facebook ページ ID（accounts.page_id）
 * @param accessToken ページアクセストークン（復号済み）
 * @param commentId   返信対象のコメント ID（Webhook の value.id）
 * @param text        送信する本文
 */
export async function sendPrivateReply(
  pageId: string,
  accessToken: string,
  commentId: string,
  text: string,
): Promise<SendDmResult> {
  if (!text || text.trim().length === 0) {
    return { success: false, error: '送信テキストが空です' };
  }

  const url = `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${pageId}/messages`;
  const body = {
    recipient: { comment_id: commentId },
    message: { text },
  };

  let res: Response;
  let data: Record<string, unknown>;

  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });
    data = await res.json() as Record<string, unknown>;
  } catch (networkErr) {
    const msg = networkErr instanceof Error ? networkErr.message : 'ネットワークエラー';
    console.error('[instagram-dm] プライベートリプライ ネットワーク例外:', JSON.stringify({
      page_id: pageId,
      comment_id: commentId,
      error: msg,
    }));
    return { success: false, error: `ネットワークエラー: ${msg}` };
  }

  if (data.error) {
    const errObj = data.error as Record<string, unknown>;
    console.error('[instagram-dm] プライベートリプライ送信失敗:', JSON.stringify({
      page_id: pageId,
      comment_id: commentId,
      error: data.error,
    }));
    return { success: false, error: `[${errObj.code ?? '?'}] ${errObj.message ?? 'unknown'}` };
  }

  return { success: true, igMessageId: data.message_id as string | undefined };
}

/**
 * [min, max] 分の範囲でランダムな scheduled_at (ISO) を返す。
 * min < 1 は即時送信ループ化リスクのため 1 にクリップ。
 * max < min の場合は min を採用。
 */
export function pickRandomScheduledAt(
  now: Date,
  minMinutes: number,
  maxMinutes: number,
): string {
  const safeMin = Math.max(1, Math.floor(minMinutes));
  const safeMax = Math.max(safeMin, Math.floor(maxMinutes));
  const rangeMs = (safeMax - safeMin) * 60_000;
  const offsetMs = safeMin * 60_000 + Math.floor(Math.random() * (rangeMs + 1));
  return new Date(now.getTime() + offsetMs).toISOString();
}
