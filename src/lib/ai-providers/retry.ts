/**
 * AIプロバイダー共通リトライユーティリティ
 * 指数バックオフ付きリトライ（429/500系エラー対応）
 */

const MAX_RETRIES = 3;

/**
 * リトライ可能なエラーか判定
 * 429 (Rate Limit) や 500系はリトライ対象
 */
function isRetryableError(err: unknown): boolean {
  if (err && typeof err === 'object') {
    const status = (err as Record<string, unknown>).status as number | undefined;
    if (status !== undefined) {
      // 429 または 500系はリトライ
      if (status === 429 || status >= 500) return true;
      // 400系（429除く）はリトライしない
      if (status >= 400 && status < 500) return false;
    }
    // ネットワークエラー等はリトライ
    const code = (err as Record<string, unknown>).code as string | undefined;
    if (code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ENOTFOUND') return true;
  }
  return true; // 不明なエラーはリトライ対象
}

/**
 * 指数バックオフ付きリトライでfnを実行
 */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));

      if (!isRetryableError(err)) {
        throw lastError;
      }

      if (attempt < MAX_RETRIES) {
        // 指数バックオフ + ジッター（サンダリングハード回避）
        const baseDelay = Math.pow(2, attempt) * 1000; // 1s, 2s, 4s
        const delay = baseDelay * (0.5 + Math.random() * 0.5);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
    }
  }

  throw lastError || new Error('AI生成に失敗しました');
}
