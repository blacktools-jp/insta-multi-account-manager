/**
 * 共通投稿API（ストーリー / フィード兼用）
 * Instagram Graph API を使用（バージョンは constants.ts で一元管理）
 */
import { NextResponse } from 'next/server';
import { getSupabase, resolveAccountMetaToken, postFirstComment, isAiGeneratedLabelEnabled } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';
import { INSTAGRAM_API_VERSION } from '@/lib/constants';

/** Instagram APIエラーを日本語メッセージに変換 */
function translateIgError(code: number, message: string): string {
  switch (code) {
    case 190:
      return 'アクセストークンが無効または期限切れです。設定画面からトークンを更新してください。';
    case 4:
      return 'APIレート制限に達しました。しばらく待ってから再試行してください。';
    case 9:
      return '権限が不足しています。instagram_content_publish 権限を確認してください。';
    case 2207026:
      return 'メディアURLにアクセスできません。Supabase Storageの公開設定を確認してください。';
    default:
      return `Instagram APIエラー (${code}): ${message}`;
  }
}

/** 動画コンテナのステータスをポーリング（指数バックオフ） */
async function pollContainerStatus(containerId: string, token: string): Promise<{ ready: boolean; error?: string }> {
  const maxAttempts = 20;
  const BASE_DELAY = 2000;
  const MAX_DELAY = 8000;

  let totalWaitMs = 0;
  for (let i = 0; i < maxAttempts; i++) {
    const delay = Math.min(BASE_DELAY * Math.pow(1.5, i), MAX_DELAY);
    totalWaitMs += delay;
    await new Promise(resolve => setTimeout(resolve, delay));

    const res = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${containerId}?fields=status_code,status&access_token=${token}`
    );
    if (!res.ok) {
      return { ready: false, error: `Instagram API\u901a\u4fe1\u30a8\u30e9\u30fc: ${res.status}` };
    }
    const data = await res.json();

    if (data.status_code === 'FINISHED') {
      return { ready: true };
    }
    if (data.status_code === 'ERROR') {
      return { ready: false, error: data.status || '\u52d5\u753b\u306e\u51e6\u7406\u4e2d\u306b\u30a8\u30e9\u30fc\u304c\u767a\u751f\u3057\u307e\u3057\u305f' };
    }
    // IN_PROGRESS の場合は継続
  }

  const totalSec = Math.round(totalWaitMs / 1000);
  return { ready: false, error: `\u52d5\u753b\u306e\u51e6\u7406\u304c\u30bf\u30a4\u30e0\u30a2\u30a6\u30c8\u3057\u307e\u3057\u305f\uff08\u7d04${totalSec}\u79d2\u7d4c\u904e\uff09\u3002\u518d\u751f\u6210\u30dc\u30bf\u30f3\u3067\u52d5\u753b\u3092\u518d\u5909\u63db\u3057\u3066\u304b\u3089\u518d\u5ea6\u304a\u8a66\u3057\u304f\u3060\u3055\u3044\u3002` };
}

export async function POST(request: Request) {
  try {
    const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const { accountId, mediaUrl, contentType, postType, caption, mediaLibraryId, tokenGroupId, firstComment } = body;

    // バリデーション
    if (!accountId || !mediaUrl || !postType) {
      return NextResponse.json(
        { success: false, error: 'accountId, mediaUrl, postType は必須です。' },
        { status: 400 }
      );
    }
    if (!['story', 'feed', 'reels', 'carousel'].includes(postType)) {
      return NextResponse.json(
        { success: false, error: 'postType は story, feed, reels, carousel のいずれかを指定してください。' },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。設定画面からDBを設定してください。' }, { status: 500 });
    }

    const token = await resolveAccountMetaToken(supabase, accountId, auth.tenantId);
    if (!token) {
      return NextResponse.json({ success: false, error: 'アクセストークンが設定されていません。設定画面からMeta APIを設定してください。' }, { status: 500 });
    }

    // accountId から instagram_id を取得（accounts テーブルの instagram_id を使う）
    const igUserId = accountId;

    const isVideo = contentType?.startsWith('video') || false;

    // ── オプティミスティックロック (二重投稿防止) ──
    if (mediaLibraryId) {
      // tenant_id フィルタを追加してテナント越え更新を防止
      const { data: lockData, error: lockErr } = await supabase
        .from('media_library')
        .update({ status: 'publishing' })
        .eq('id', mediaLibraryId)
        .eq('tenant_id', auth.tenantId)
        .eq('status', 'queued')
        .select();

      if (lockErr || !lockData || lockData.length === 0) {
        return NextResponse.json({ success: false, error: 'このメディアは既に投稿中または投稿済みです(競合)' }, { status: 409 });
      }
    }

    // ── Step 1: メディアコンテナ作成 ──
    const containerParams = new URLSearchParams({ access_token: token });

    if (postType === 'story') {
      containerParams.set('media_type', 'STORIES');
      if (isVideo) {
        containerParams.set('video_url', mediaUrl);
      } else {
        containerParams.set('image_url', mediaUrl);
      }
    } else if (postType === 'reels') {
      // リール投稿（動画が必須だが、画像の場合はフォールバックとしてfeed扱いかエラーになる）
      containerParams.set('media_type', 'REELS');
      if (isVideo) {
        containerParams.set('video_url', mediaUrl);
      } else {
        // 画像をリール指定した場合は Graph API エラーになる可能性が高いが、一応送信を試みるか、エラーにする
        containerParams.set('image_url', mediaUrl);
      }
    } else {
      // フィード投稿
      if (isVideo) {
        containerParams.set('video_url', mediaUrl);
        containerParams.set('media_type', 'REELS'); // Metaの仕様上通常の動画FeedもREELS扱い
      } else {
        containerParams.set('image_url', mediaUrl);
      }
    }
    if (caption) {
      containerParams.set('caption', caption);
    }

    // AI生成ラベル: 対象アカウントはコンテナ作成時に is_ai_generated=true を付与
    if (isAiGeneratedLabelEnabled(igUserId)) {
      containerParams.set('is_ai_generated', 'true');
    }

    const containerRes = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${igUserId}/media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: containerParams.toString(),
      }
    );
    const containerData = await containerRes.json();

    if (containerData.error) {
      const errorMsg = translateIgError(containerData.error.code, containerData.error.message);

      // 失敗を記録（tenant_id を付与してテナント境界を維持）
      await supabase.from('post_history').insert({
        account_id: accountId,
        tenant_id: auth.tenantId,
        post_type: postType,
        media_url: mediaUrl,
        media_library_id: mediaLibraryId || null,
        caption: caption || null,
        status: 'failed',
        error_message: errorMsg,
        token_group_id: tokenGroupId || null,
      });

      return NextResponse.json({ success: false, error: errorMsg }, { status: 400 });
    }

    const containerId = containerData.id;

    // post_history に pending で記録（tenant_id を付与してテナント境界を維持）
    const { data: historyRow, error: historyError } = await supabase.from('post_history').insert({
      account_id: accountId,
      tenant_id: auth.tenantId,
      post_type: postType,
      media_url: mediaUrl,
      media_library_id: mediaLibraryId || null,
      caption: caption || null,
      ig_container_id: containerId,
      status: 'pending',
      token_group_id: tokenGroupId || null,
    }).select().single();

    if (historyError) {
      console.error('履歴インサートエラー:', historyError);
      return NextResponse.json({ success: false, error: `投稿履歴の保存に失敗しました: ${historyError.message}` }, { status: 500 });
    }

    // ── Step 2: 動画の場合はポーリング ──
    if (isVideo) {
      const pollResult = await pollContainerStatus(containerId, token);
      if (!pollResult.ready) {
        // ポーリング失敗
        if (historyRow) {
          await supabase.from('post_history')
            .update({ status: 'failed', error_message: pollResult.error })
            .eq('id', historyRow.id);
        }
        return NextResponse.json({ success: false, error: pollResult.error }, { status: 500 });
      }
    }

    // ── Step 3: 公開 ──
    const publishParams = new URLSearchParams({
      creation_id: containerId,
      access_token: token,
    });

    const publishRes = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${igUserId}/media_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: publishParams.toString(),
      }
    );
    const publishData = await publishRes.json();

    if (publishData.error) {
      const errorMsg = translateIgError(publishData.error.code, publishData.error.message);
      if (historyRow) {
        await supabase.from('post_history')
          .update({ status: 'failed', error_message: errorMsg })
          .eq('id', historyRow.id);
      }
      return NextResponse.json({ success: false, error: errorMsg }, { status: 400 });
    }

    // ── ファーストコメント投稿（即時公開フロー） ──
    // mediaLibraryId が指定されている場合は DB から first_comment を取得する。
    // リクエストボディの firstComment が直接指定された場合はそちらを優先する。
    let firstCommentText: string | null = firstComment || null;
    if (!firstCommentText && mediaLibraryId) {
      try {
        const { data: libData } = await supabase
          .from('media_library')
          .select('first_comment')
          .eq('id', mediaLibraryId)
          .eq('tenant_id', auth.tenantId)
          .maybeSingle();
        firstCommentText = libData?.first_comment || null;
      } catch (fcFetchErr) {
        console.warn('[publish] ファーストコメント取得失敗:', fcFetchErr);
      }
    }

    // first_comment が設定されていれば投稿（失敗しても主投稿は成功扱い）
    let firstCommentPosted = false;
    let firstCommentError: string | null = null;
    if (firstCommentText) {
      const fcResult = await postFirstComment(publishData.id, firstCommentText, token);
      firstCommentPosted = fcResult.success;
      firstCommentError = fcResult.error || null;
      if (!fcResult.success) {
        console.warn(`[publish] ファーストコメント失敗 (mediaId=${publishData.id}):`, fcResult.error);
      }
    }

    // 成功: 履歴を更新（ファーストコメント結果も記録）
    if (historyRow) {
      await supabase.from('post_history')
        .update({
          status: 'published',
          ig_media_id: publishData.id,
          published_at: new Date().toISOString(),
          first_comment_posted: firstCommentPosted,
          first_comment_error: firstCommentError,
        })
        .eq('id', historyRow.id);
    }

    // media_library のステータスを更新（tenant_id フィルタでテナント越え更新を防止）
    if (mediaLibraryId) {
      await supabase.from('media_library')
        .update({ status: 'published' })
        .eq('id', mediaLibraryId)
        .eq('tenant_id', auth.tenantId);
    }

    return NextResponse.json({
      success: true,
      data: {
        igMediaId: publishData.id,
        containerId,
        historyId: historyRow?.id,
        firstCommentPosted,
        firstCommentError,
      },
      message: postType === 'story' ? 'ストーリーを投稿しました' : 'フィードに投稿しました',
    });

  } catch (err: unknown) {
    console.error('投稿エラー:', err);
    const errorMsg = err instanceof Error ? err.message : '不明なエラーが発生しました';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
