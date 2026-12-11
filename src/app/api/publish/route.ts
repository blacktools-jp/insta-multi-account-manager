import { NextResponse } from 'next/server';
import { getSupabase, resolveAccountMetaToken, publishMedia, publishCarousel } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';

/**
 * POST: Instagram に即座に投稿する
 * body: { mediaId: string } — media_library テーブルのID
 */
export async function POST(request: Request) {
  try {
    const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { mediaId } = await request.json();
    if (!mediaId) {
      return NextResponse.json({ success: false, error: 'mediaId が必要です。' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    // メディア情報を取得
    const { data: media, error: mediaErr } = await supabase
      .from('media_library')
      .select('*')
      .eq('id', mediaId)
      .eq('tenant_id', auth.tenantId)
      .single();

    if (mediaErr || !media) {
      return NextResponse.json({ success: false, error: 'メディアが見つかりません。' }, { status: 404 });
    }

    if (media.status === 'published') {
      return NextResponse.json({ success: false, error: 'このメディアは投稿済みです。' }, { status: 400 });
    }

    if (media.status === 'publishing') {
      return NextResponse.json({ success: false, error: 'このメディアは現在投稿処理中です。' }, { status: 409 });
    }

    // publishingロック
    await supabase.from('media_library').update({ status: 'publishing' }).eq('id', mediaId);

    // アカウント情報からトークングループを取得
    const { data: account } = await supabase
      .from('accounts')
      .select('instagram_id, token_group_id')
      .eq('instagram_id', media.account_id)
      .single();

    if (!account) {
      await supabase.from('media_library').update({ status: 'queued' }).eq('id', mediaId);
      return NextResponse.json({ success: false, error: 'アカウントが見つかりません。' }, { status: 404 });
    }

    const token = await resolveAccountMetaToken(supabase, media.account_id, auth.tenantId);
    if (!token) {
      await supabase.from('media_library').update({ status: 'queued' }).eq('id', mediaId);
      return NextResponse.json({ success: false, error: 'アクセストークンが設定されていません。' }, { status: 500 });
    }

    // カルーセルグループかどうかを判定
    if (media.carousel_group_id) {
      // カルーセル投稿: 同グループの全アイテムを取得
      const { data: carouselItems, error: carouselErr } = await supabase
        .from('media_library')
        .select('*')
        .eq('carousel_group_id', media.carousel_group_id)
        .eq('account_id', media.account_id)
        .order('carousel_order', { ascending: true });

      if (carouselErr || !carouselItems || carouselItems.length < 2) {
        await supabase.from('media_library').update({ status: 'queued' }).eq('id', mediaId);
        return NextResponse.json({ success: false, error: 'カルーセルには2枚以上のメディアが必要です' }, { status: 400 });
      }

      // 全アイテムを一括ロック
      const { data: lockedItems, error: lockErr } = await supabase
        .from('media_library')
        .update({ status: 'publishing' })
        .eq('carousel_group_id', media.carousel_group_id)
        .eq('status', 'queued')
        .select();

      // ロック対象のmediaIdは既にpublishingに更新済みなので、ロック数 = carouselItems.length - 1 でOK
      if (lockErr || !lockedItems || (lockedItems.length + 1) < carouselItems.length) {
        // ロールバック
        await supabase.from('media_library')
          .update({ status: 'queued' })
          .eq('carousel_group_id', media.carousel_group_id);
        return NextResponse.json({ success: false, error: 'カルーセルの一部メディアがロックできませんでした(競合)' }, { status: 409 });
      }

      const items = carouselItems.map(item => ({
        fileUrl: item.file_url,
        contentType: item.content_type,
      }));
      const carouselCaption = carouselItems[0].caption || '';

      // バックグラウンドで投稿処理を実行（Nginxの60秒タイムアウト回避）
      publishCarousel(
        account.instagram_id,
        token,
        items,
        carouselCaption
      ).then(async (result) => {
        const now = new Date().toISOString();
        if (result.success) {
          await supabase.from('media_library').update({
            status: 'published',
            published_at: now,
            ig_media_id: result.igMediaId,
          }).in('id', carouselItems.map(item => item.id));
        } else {
          await supabase.from('media_library').update({
            status: 'failed',
            error_message: result.error,
            failed_at: now,
          }).in('id', carouselItems.map(item => item.id));
        }
      });

      return NextResponse.json({
        success: true,
        message: 'カルーセルの投稿処理をバックグラウンドで開始しました。',
      });
    }

    // 通常の単体投稿
    // バックグラウンドで投稿処理を実行（Nginxの60秒タイムアウト回避）
    publishMedia(
      account.instagram_id,
      token,
      media.file_url,
      media.content_type,
      media.caption || '',
      (media.placement as 'feed' | 'reels' | 'story') || 'feed'
    ).then(async (result) => {
      const now = new Date().toISOString();
      if (result.success) {
        await supabase.from('media_library').update({
          status: 'published',
          published_at: now,
          ig_media_id: result.igMediaId,
        }).eq('id', mediaId);
      } else {
        await supabase.from('media_library').update({
          status: 'failed',
          error_message: result.error,
          failed_at: now,
        }).eq('id', mediaId);
      }
    });

    return NextResponse.json({
      success: true,
      message: '投稿処理をバックグラウンドで開始しました。',
    });

  } catch (err: unknown) {
    console.error('Publish error:', err);
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
