/**
 * Threads Graph API 投稿クライアント
 * CLI / 外部 API から TEXT・IMAGE 投稿するために使用する。
 * Instagram Graph API とはホスト・エンドポイント・ユーザーIDが異なるため分離する。
 *
 * 公式: https://developers.facebook.com/docs/threads/posts
 *   1. POST /{threads-user-id}/threads        … コンテナ作成
 *   2. (任意) GET /{container-id}?fields=status … 処理待ち
 *   3. POST /{threads-user-id}/threads_publish … 公開
 */
import { THREADS_API_VERSION } from '@/lib/constants';

const THREADS_GRAPH = `https://graph.threads.net/${THREADS_API_VERSION}`;

/** Threads テキスト投稿の文字数上限（絵文字は UTF-8 バイト数換算の公式仕様あり） */
export const THREADS_TEXT_MAX_LENGTH = 500;

export type ThreadsMediaType = 'TEXT' | 'IMAGE';

export interface PublishThreadsParams {
  threadsUserId: string;
  accessToken: string;
  mediaType: ThreadsMediaType;
  /** TEXT 必須。IMAGE では任意のキャプション */
  text?: string;
  /** IMAGE 必須。Meta から到達可能な公開 URL */
  imageUrl?: string;
}

export interface PublishThreadsResult {
  success: boolean;
  threadsMediaId?: string;
  containerId?: string;
  error?: string;
  apiCalls: number;
}

/**
 * テキスト長の簡易バリデーション。
 * 公式は絵文字を UTF-8 バイト数で数えるが、ここでは code unit 長で先に弾く。
 */
export function validateThreadsText(text: string | undefined, required: boolean): string | null {
  if (required && (!text || !text.trim())) {
    return 'text は必須です。';
  }
  if (text != null && text.length > THREADS_TEXT_MAX_LENGTH) {
    return `text は ${THREADS_TEXT_MAX_LENGTH} 文字以内にしてください（現在 ${text.length} 文字）。`;
  }
  return null;
}

/** AI 長文向け: 先頭 THREADS_TEXT_MAX_LENGTH code unit に切り詰める */
export function truncateThreadsText(text: string): string {
  if (text.length <= THREADS_TEXT_MAX_LENGTH) return text;
  return text.slice(0, THREADS_TEXT_MAX_LENGTH);
}

export type TextOverflowMode = 'reject' | 'truncate';

/** コンテナの status をポーリング（画像処理待ち用） */
async function waitForContainerReady(
  containerId: string,
  accessToken: string,
): Promise<{ ready: boolean; error?: string; apiCalls: number }> {
  const maxAttempts = 12; // 最大約 2 分（10秒 × 12）
  const delayMs = 10_000;
  let apiCalls = 0;

  for (let i = 0; i < maxAttempts; i++) {
    // 初回も少し待ってから確認（作成直後は IN_PROGRESS になりやすい）
    await new Promise((r) => setTimeout(r, delayMs));

    const url =
      `${THREADS_GRAPH}/${containerId}` +
      `?fields=status,error_message&access_token=${encodeURIComponent(accessToken)}`;
    const res = await fetch(url);
    apiCalls++;
    const data = await res.json().catch(() => ({}));

    if (data.error) {
      return {
        ready: false,
        error: data.error.message || JSON.stringify(data.error),
        apiCalls,
      };
    }

    const status = data.status as string | undefined;
    if (status === 'FINISHED') {
      return { ready: true, apiCalls };
    }
    if (status === 'ERROR' || status === 'EXPIRED') {
      return {
        ready: false,
        error: data.error_message
          ? `コンテナ処理失敗 (${status}): ${data.error_message}`
          : `コンテナ処理失敗 (${status || 'unknown'})`,
        apiCalls,
      };
    }
    // IN_PROGRESS / その他 → 継続
  }

  return {
    ready: false,
    error: 'コンテナ処理がタイムアウトしました。imageUrl が公開URLか、メディア仕様を確認してください。',
    apiCalls,
  };
}

/**
 * Threads に TEXT または IMAGE を投稿する。
 */
export async function publishThreadsPost(
  params: PublishThreadsParams,
): Promise<PublishThreadsResult> {
  const { threadsUserId, accessToken, mediaType, text, imageUrl } = params;
  let apiCalls = 0;

  if (!threadsUserId || !accessToken) {
    return { success: false, error: 'threadsUserId と accessToken は必須です。', apiCalls };
  }

  if (mediaType === 'TEXT') {
    const textErr = validateThreadsText(text, true);
    if (textErr) return { success: false, error: textErr, apiCalls };
  } else if (mediaType === 'IMAGE') {
    if (!imageUrl || !imageUrl.trim()) {
      return { success: false, error: 'IMAGE 投稿には imageUrl が必須です。', apiCalls };
    }
    try {
      const u = new URL(imageUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return { success: false, error: 'imageUrl は http(s) の公開 URL である必要があります。', apiCalls };
      }
    } catch {
      return { success: false, error: 'imageUrl が不正な URL です。', apiCalls };
    }
    const textErr = validateThreadsText(text, false);
    if (textErr) return { success: false, error: textErr, apiCalls };
  } else {
    return { success: false, error: 'mediaType は TEXT または IMAGE を指定してください。', apiCalls };
  }

  // Step 1: コンテナ作成
  const createParams = new URLSearchParams({
    access_token: accessToken,
    media_type: mediaType,
  });
  if (mediaType === 'TEXT') {
    createParams.set('text', text!.trim());
  } else {
    createParams.set('image_url', imageUrl!.trim());
    if (text?.trim()) {
      createParams.set('text', text.trim());
    }
  }

  const createRes = await fetch(
    `${THREADS_GRAPH}/${encodeURIComponent(threadsUserId)}/threads`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: createParams.toString(),
    },
  );
  apiCalls++;
  const createData = await createRes.json().catch(() => ({}));
  if (createData.error) {
    return {
      success: false,
      error: createData.error.message || JSON.stringify(createData.error),
      apiCalls,
    };
  }
  const containerId = createData.id as string | undefined;
  if (!containerId) {
    return {
      success: false,
      error: 'コンテナ ID が返されませんでした。',
      apiCalls,
    };
  }

  // Step 2: 画像は処理完了を待つ（TEXT はスキップ可）
  if (mediaType === 'IMAGE') {
    const wait = await waitForContainerReady(containerId, accessToken);
    apiCalls += wait.apiCalls;
    if (!wait.ready) {
      return {
        success: false,
        containerId,
        error: wait.error || 'コンテナ処理失敗',
        apiCalls,
      };
    }
  }

  // Step 3: 公開
  const publishParams = new URLSearchParams({
    creation_id: containerId,
    access_token: accessToken,
  });
  const publishRes = await fetch(
    `${THREADS_GRAPH}/${encodeURIComponent(threadsUserId)}/threads_publish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: publishParams.toString(),
    },
  );
  apiCalls++;
  const publishData = await publishRes.json().catch(() => ({}));
  if (publishData.error) {
    return {
      success: false,
      containerId,
      error: publishData.error.message || JSON.stringify(publishData.error),
      apiCalls,
    };
  }

  const threadsMediaId = publishData.id as string | undefined;
  if (!threadsMediaId) {
    return {
      success: false,
      containerId,
      error: '公開後の media ID が返されませんでした。',
      apiCalls,
    };
  }

  return {
    success: true,
    threadsMediaId,
    containerId,
    apiCalls,
  };
}
