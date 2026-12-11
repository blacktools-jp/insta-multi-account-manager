import { BASE_PATH } from '@/lib/constants';

/**
 * メディアの再処理（FFMPEG動画変換）をAPIに依頼する共通関数。
 * @param mediaId - 対象メディアのID
 * @param accountId - 対象アカウントのInstagram ID
 * @returns APIレスポンス（success, error等）
 * @throws Error - HTTPエラーまたはAPIエラー時
 */
export async function retryMediaProcessing(
  mediaId: string,
  accountId: string,
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch(`${BASE_PATH}/api/library/retry`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ mediaId, accountId }),
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || `HTTPエラー: ${res.status}`);
  }
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  return data;
}
