/**
 * Threads 即時投稿 API（CLI 向け）
 *
 * POST /api/threads/publish
 *  - mediaType: TEXT | IMAGE
 *  - TEXT: text 必須
 *  - IMAGE: imageUrl 必須（公開 URL）、text 任意
 *  - textOverflow: reject（既定）| truncate
 *
 * 認証: X-API-KEY + accountId
 * 資格情報: accounts.threads_user_id / threads_access_token_encrypted
 *
 * Instagram 同時投稿は行わない。
 * HTTP: バリデーション 400 / Graph 失敗 502 / サーバー 500
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';
import { decryptToken } from '@/lib/crypto';
import {
  publishThreadsPost,
  validateThreadsText,
  truncateThreadsText,
  THREADS_TEXT_MAX_LENGTH,
  type ThreadsMediaType,
  type TextOverflowMode,
} from '@/lib/threads';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const accountId = body.accountId as string | undefined;
    const mediaType = (body.mediaType as string | undefined)?.toUpperCase() as
      | ThreadsMediaType
      | undefined;
    let text = body.text as string | undefined;
    const originalTextLen = text != null ? String(text).length : 0;
    const imageUrl = (body.imageUrl as string | undefined) || (body.image_url as string | undefined);
    const textOverflowRaw = (body.textOverflow as string | undefined)?.toLowerCase();
    const textOverflow: TextOverflowMode =
      textOverflowRaw === 'truncate' ? 'truncate' : 'reject';

    if (!accountId) {
      return NextResponse.json(
        { success: false, error: 'accountId は必須です。' },
        { status: 400 },
      );
    }
    if (!mediaType || !['TEXT', 'IMAGE'].includes(mediaType)) {
      return NextResponse.json(
        { success: false, error: 'mediaType は TEXT または IMAGE を指定してください。' },
        { status: 400 },
      );
    }

    // ── 事前バリデーション（400） ──
    if (mediaType === 'TEXT') {
      if (textOverflow === 'truncate' && text) {
        text = truncateThreadsText(text);
      }
      const textErr = validateThreadsText(text, true);
      if (textErr) {
        return NextResponse.json({ success: false, error: textErr }, { status: 400 });
      }
    } else {
      if (!imageUrl || !String(imageUrl).trim()) {
        return NextResponse.json(
          { success: false, error: 'IMAGE 投稿には imageUrl が必須です。' },
          { status: 400 },
        );
      }
      try {
        const u = new URL(String(imageUrl));
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          return NextResponse.json(
            { success: false, error: 'imageUrl は http(s) の公開 URL である必要があります。' },
            { status: 400 },
          );
        }
      } catch {
        return NextResponse.json(
          { success: false, error: 'imageUrl が不正な URL です。' },
          { status: 400 },
        );
      }
      if (textOverflow === 'truncate' && text) {
        text = truncateThreadsText(text);
      }
      const textErr = validateThreadsText(text, false);
      if (textErr) {
        return NextResponse.json({ success: false, error: textErr }, { status: 400 });
      }
    }

    const textTruncated =
      textOverflow === 'truncate' && originalTextLen > THREADS_TEXT_MAX_LENGTH;

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。' }, { status: 500 });
    }

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const { data: account, error: accErr } = await supabase
      .from('accounts')
      .select('instagram_id, threads_user_id, threads_access_token_encrypted')
      .eq('instagram_id', accountId)
      .maybeSingle();

    if (accErr) {
      if (/threads_user_id|threads_access_token/i.test(accErr.message)) {
        return NextResponse.json(
          {
            success: false,
            error:
              'DB に Threads 用カラムがありません。migrations/034_accounts_threads_columns.sql を Supabase で実行してください。',
          },
          { status: 500 },
        );
      }
      return NextResponse.json({ success: false, error: accErr.message }, { status: 500 });
    }
    if (!account) {
      return NextResponse.json({ success: false, error: 'Account not found.' }, { status: 404 });
    }
    if (!account.threads_user_id || !account.threads_access_token_encrypted) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Threads 資格情報が未設定です。PUT /api/threads/credentials で threadsUserId と accessToken を登録してください。',
        },
        { status: 400 },
      );
    }

    let accessToken: string;
    try {
      accessToken = decryptToken(account.threads_access_token_encrypted);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return NextResponse.json(
        {
          success: false,
          error: `Threads トークンの復号に失敗しました: ${msg}`,
        },
        { status: 500 },
      );
    }

    const result = await publishThreadsPost({
      threadsUserId: account.threads_user_id,
      accessToken,
      mediaType,
      text,
      imageUrl,
    });

    // best-effort 監査ログ
    try {
      await supabase.from('api_request_log').insert({
        triggered_by: 'threads-publish',
        request_count: result.apiCalls || 0,
        accounts_processed: 1,
        accounts_succeeded: result.success ? 1 : 0,
      });
    } catch (logErr) {
      console.warn('[threads/publish] api_request_log 保存失敗:', logErr);
    }

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error,
          containerId: result.containerId,
          apiCalls: result.apiCalls,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      threadsMediaId: result.threadsMediaId,
      containerId: result.containerId,
      mediaType,
      apiCalls: result.apiCalls,
      textTruncated,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
