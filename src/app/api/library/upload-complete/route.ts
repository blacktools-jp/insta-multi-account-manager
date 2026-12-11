/**
 * POST /api/library/upload-complete
 * ---------------------------------------------------------------
 * 署名付き URL 経由で Supabase Storage に直アップロードした後に呼び出す。
 * media_library テーブルへ新規 insert または replaceId 指定時は既存レコードを
 * 「昇格」させる (テキスト → 動画)。
 *
 * 本エンドポイントは実ファイルを扱わないため OOM の心配がない。
 * /api/library/upload の軽量版ペア。
 *
 * 認証: X-API-KEY (外部ワーカー) または Referer チェック (内部 UI)
 *
 * リクエスト:
 *   POST /insta-manager/api/library/upload-complete
 *   Content-Type: application/json
 *   {
 *     "accountId": "17841400000000000",
 *     "path": "1700000000000_uuid.mp4",   // upload-url で返された path
 *     "publicUrl": "https://...",           // upload-url で返された publicUrl
 *     "fileName": "video.mp4",              // 表示用
 *     "contentType": "video/mp4",
 *     "placement": "feed",                  // 省略時 feed
 *     "replaceId": "<uuid>"                 // 既存テキスト行を動画に昇格する場合
 *   }
 *
 * レスポンス:
 *   { "success": true, "id": "<uuid>", "url": "<publicUrl>", "replaced": boolean }
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';
import { scheduleReelsNormalization } from '@/lib/video';
import { matchesMediaMagic, MAX_UPLOAD_BYTES } from '@/lib/security-utils';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp',
  'video/mp4', 'video/quicktime',
]);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      accountId,
      path,
      fileName,
      contentType,
      placement = 'feed',
      replaceId = null,
    } = body;

    if (!accountId || !path || !fileName || !contentType) {
      return NextResponse.json(
        { success: false, error: 'accountId, path, publicUrl, fileName, contentType are required.' },
        { status: 400 }
      );
    }
    if (typeof accountId !== 'string' || !/^\d{10,25}$/.test(accountId)) {
      return NextResponse.json({ success: false, error: 'Invalid accountId format.' }, { status: 400 });
    }
    if (!ALLOWED_MIME_TYPES.has(contentType)) {
      return NextResponse.json(
        { success: false, error: `Unsupported contentType: ${contentType}` },
        { status: 400 }
      );
    }
    const extensionByMime: Record<string, string[]> = {
      'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'],
      'video/mp4': ['mp4'], 'video/quicktime': ['mov'],
    };
    if (typeof path !== 'string' || path.includes('/') || path.includes('\\') || path.includes('..') ||
        !/^\d{10,16}_[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(path) ||
        !extensionByMime[contentType].includes(path.split('.').pop()!.toLowerCase())) {
      return NextResponse.json({ success: false, error: 'Invalid storage path.' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });
    }

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const verifiedAccountId = auth.verifiedAccountId!;
    const { data: publicUrlData } = supabase.storage.from('media_storage').getPublicUrl(path);
    const publicUrl = publicUrlData.publicUrl;

    // 整合性チェック: Storage に実ファイルが存在するか確認 (改ざん/未アップロード防止)
    const { data: listData, error: listErr } = await supabase.storage
      .from('media_storage')
      .list('', { search: path });

    const storedFile = listData?.find((f: { name: string }) => f.name === path) as ({ name: string; metadata?: { size?: number }; size?: number } | undefined);
    if (listErr || !storedFile) {
      return NextResponse.json(
        { success: false, error: 'Uploaded file not found in storage. Please complete the upload first.' },
        { status: 400 }
      );
    }

    const storedSize = Number(storedFile.metadata?.size ?? storedFile.size ?? 0);
    if (!storedSize || storedSize > MAX_UPLOAD_BYTES) {
      await supabase.storage.from('media_storage').remove([path]).catch(() => {});
      return NextResponse.json({ success: false, error: 'Uploaded file is empty or exceeds the 100MB limit.' }, { status: 400 });
    }
    // Range取得で先頭だけを確認し、Storageデータ全体をNodeメモリに読み込まない。
    const probe = await fetch(publicUrl, { headers: { Range: 'bytes=0-15' }, signal: AbortSignal.timeout(15000) });
    // Rangeを無視して200で返る場合も先頭チャンクだけ読んで打ち切る（正当な素材を消さない）
    if (!(probe.ok || probe.status === 206)) {
      await probe.body?.cancel().catch(() => {});
      await supabase.storage.from('media_storage').remove([path]).catch(() => {});
      return NextResponse.json({ success: false, error: 'Uploaded file could not be verified.' }, { status: 400 });
    }
    const reader = probe.body?.getReader();
    const first = await reader?.read();
    await reader?.cancel().catch(() => {});
    const magic = Buffer.from(first?.value || []).subarray(0, 16);
    if (!matchesMediaMagic(contentType, magic)) {
      await supabase.storage.from('media_storage').remove([path]).catch(() => {});
      return NextResponse.json({ success: false, error: 'File content does not match its media type.' }, { status: 400 });
    }

    // 動画は Instagram Reels 仕様準拠への正規化が必要 (error 2207076 対策)
    // - HEVC / 10bit / 4K / 高ビットレート等の AI 生成動画も含め、全経路で必ず ffmpeg を通す
    const isVideo = contentType.startsWith('video');
    const initialStatus = isVideo ? 'processing' : 'queued';

    let insertedId: string | undefined;

    if (replaceId) {
      // 既存レコード (テキスト等) を動画/画像に「昇格」
      const { data, error: dbError } = await supabase.from('media_library')
        .update({
          file_name: fileName,
          file_url: publicUrl,
          content_type: contentType,
          status: isVideo ? 'processing' : 'queued',
          tenant_id: auth.tenantId,
        })
        .eq('id', replaceId)
        .eq('account_id', verifiedAccountId)
        .select()
        .single();

      if (dbError) throw dbError;
      insertedId = data?.id;

      if (isVideo && insertedId) {
        scheduleReelsNormalization(supabase, {
          input: publicUrl,
          mediaId: insertedId,
          label: 'FFMPEG NORMALIZE',
          truncateLog: true,
        });
      }

      return NextResponse.json({
        success: true,
        replaced: true,
        id: data?.id,
        url: publicUrl,
        data,
      });
    }

    // 新規登録: 最大 sort_order を取得して採番
    const { data: existingData } = await supabase.from('media_library')
      .select('sort_order')
      .eq('account_id', verifiedAccountId)
      .eq('placement', placement)
      .order('sort_order', { ascending: false })
      .limit(1);

    const nextOrder = (existingData && existingData.length > 0) ? existingData[0].sort_order + 1 : 0;

    const { data, error: dbError } = await supabase.from('media_library').insert({
      account_id: verifiedAccountId,
      tenant_id: auth.tenantId,
      placement,
      file_name: fileName,
      file_url: publicUrl,
      content_type: contentType,
      sort_order: nextOrder,
      status: initialStatus,
    }).select().single();

    if (dbError) throw dbError;
    insertedId = data?.id;

    if (isVideo && insertedId) {
      scheduleReelsNormalization(supabase, {
        input: publicUrl,
        mediaId: insertedId,
        label: 'FFMPEG NORMALIZE',
        truncateLog: true,
      });
    }

    return NextResponse.json({
      success: true,
      replaced: false,
      id: data?.id,
      url: publicUrl,
      data,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[upload-complete] error:', errorMsg);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
