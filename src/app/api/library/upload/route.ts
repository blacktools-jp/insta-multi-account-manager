import { NextResponse } from 'next/server';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';
import { getSiteUrl } from '@/lib/constants';
import { scheduleReelsNormalization, type FfmpegMode } from '@/lib/video';
import { checkRequestSize, matchesMediaMagic, MAX_UPLOAD_BYTES } from '@/lib/security-utils';
import { getAuthContext } from '@/lib/auth';
import { createHash } from 'crypto';

/** アップロード許可するMIMEタイプ */
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp',
  'video/mp4', 'video/quicktime',
]);
const EXTENSION_BY_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

/** 最大ファイルサイズ: 100MB（nginx client_max_body_size と合わせる） */
const MAX_UPLOAD_SIZE = MAX_UPLOAD_BYTES;

export async function POST(request: Request) {
  try {
    if (!checkRequestSize(request)) return NextResponse.json({ success: false, error: 'Upload too large.' }, { status: 413 });
    const suppliedApiKey = request.headers.get('x-api-key');
    if (suppliedApiKey) {
      const preAuthDb = getSupabase();
      if (!preAuthDb) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
      const digest = `sha256:${createHash('sha256').update(suppliedApiKey).digest('hex')}`;
      const { data: keyed } = await preAuthDb.from('accounts').select('instagram_id').eq('webhook_api_key', digest).maybeSingle();
      if (!keyed) {
        const { data: legacy } = await preAuthDb.from('accounts').select('instagram_id').eq('webhook_api_key', suppliedApiKey).maybeSingle();
        if (!legacy) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
    } else if (!(await getAuthContext(request))) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const accountId = formData.get('accountId') as string;
    const placement = (formData.get('placement') as string) || 'feed';
    const replaceId = (formData.get('replaceId') as string) || null;
    const ffmpegMode = (formData.get('ffmpegMode') as string) || 'balanced';

    if (!file || !accountId) {
      return NextResponse.json({ success: false, error: 'ファイル または Account ID がありません。' }, { status: 400 });
    }

    if (!/^\d{10,25}$/.test(accountId)) {
      return NextResponse.json({ success: false, error: 'Invalid account ID format' }, { status: 400 });
    }

    // ファイルサイズ制限
    if (file.size > MAX_UPLOAD_SIZE) {
      return NextResponse.json({ success: false, error: `ファイルサイズが上限(${MAX_UPLOAD_SIZE / 1024 / 1024}MB)を超えています。` }, { status: 400 });
    }

    // MIMEタイプ検証
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json({ success: false, error: `許可されていないファイル形式です: ${file.type}。画像(JPEG/PNG/WebP)または動画(MP4/MOV)のみアップロード可能です。` }, { status: 400 });
    }
    const bytes = Buffer.from(await file.slice(0, 16).arrayBuffer());
    if (!matchesMediaMagic(file.type, bytes)) return NextResponse.json({ success: false, error: 'File content does not match its media type.' }, { status: 400 });

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const verifiedAccountId = auth.verifiedAccountId!;

    // ローカル保存用パスの決定
    const isVideo = file.type.startsWith('video');
    const rawExt = EXTENSION_BY_MIME[file.type];
    const uuid = crypto.randomUUID();
    // 動画は raw_ 名で一時保存し、ffmpeg 変換後の最終ファイル名はヘルパーが生成する
    const initialFilename = isVideo
      ? `raw_${Date.now()}_${uuid}.${rawExt}`
      : `${Date.now()}_${uuid}.${rawExt}`;

    const uploadDir = path.join(process.cwd(), 'public', 'uploads');
    await fs.mkdir(uploadDir, { recursive: true });

    const rawFilePath = path.join(uploadDir, initialFilename);

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // ローカルへ保存
    await fs.writeFile(rawFilePath, buffer);

    // 動画なら一時的に raw URL、画像はそのまま最終 URL。
    // Instagram Graph API は絶対 URL を要求するため getSiteUrl() を使う
    const fileUrl = `${getSiteUrl()}/uploads/${initialFilename}`;

    const initialStatus = isVideo ? 'processing' : 'queued';

    let insertData;

    if (replaceId) {
      // 既存レコード（テキストのみ等）にメディアを添付する
      // status は 'queued' のまま維持（'completed' は投稿完了ステータスと衝突するため変更しない）
      const { data, error: dbError } = await supabase.from('media_library')
        .update({
          file_name: file.name,
          file_url: fileUrl,
          content_type: file.type,
          tenant_id: auth.tenantId,
        })
        .eq('id', replaceId)
        .eq('account_id', verifiedAccountId)  // 所有権チェックも兼ねる
        .select()
        .single();

      if (dbError) throw dbError;
      insertData = data;
    } else {
      // 新規登録の場合：最大sort_orderを取得して採番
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
        file_name: file.name,
        file_url: fileUrl,
        content_type: file.type,
        sort_order: nextOrder,
        status: initialStatus
      }).select().single();

      if (dbError) throw dbError;
      insertData = data;
    }

    // バックグラウンドで ffmpeg 変換処理（動画の場合のみ） — 共通ヘルパーに委譲
    if (isVideo) {
      scheduleReelsNormalization(supabase, {
        input: rawFilePath,
        mediaId: insertData.id,
        mode: ffmpegMode as FfmpegMode,
        cleanupRawPath: rawFilePath,
        label: 'FFMPEG UPLOAD',
        truncateLog: false,
      });
    }

    return NextResponse.json({
      success: true,
      replaced: !!replaceId,
      id: insertData?.id,
      url: fileUrl,
      data: insertData
    });

  } catch (err: unknown) {
    console.error(err);
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
