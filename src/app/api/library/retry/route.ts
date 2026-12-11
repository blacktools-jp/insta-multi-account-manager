import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';
import { scheduleReelsNormalization, type FfmpegMode } from '@/lib/video';

export async function POST(request: Request) {
  try {
    const { mediaId, accountId } = await request.json();

    if (!mediaId || !accountId) {
      return NextResponse.json({ success: false, error: 'mediaId と accountId が必要です' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const verifiedAccountId = auth.verifiedAccountId!;

    // 対象のレコードを取得
    const { data: mediaItem, error: fetchErr } = await supabase
      .from('media_library')
      .select('*')
      .eq('id', mediaId)
      .eq('account_id', verifiedAccountId)
      .single();

    if (fetchErr || !mediaItem) {
      return NextResponse.json({ success: false, error: 'メディアが見つかりません' }, { status: 404 });
    }

    if (mediaItem.status === 'processing') {
      return NextResponse.json({ success: false, error: '現在処理中のため再処理できません' }, { status: 400 });
    }

    if (!mediaItem.content_type?.startsWith('video')) {
      return NextResponse.json({ success: false, error: '動画のみ再処理可能です' }, { status: 400 });
    }

    const fileUrl = mediaItem.file_url;
    const fileName = fileUrl ? fileUrl.split('/').pop() : null;
    if (!fileUrl || !fileName) {
      return NextResponse.json({ success: false, error: 'ファイルURLが不正です' }, { status: 400 });
    }

    const isRemote = fileUrl.startsWith('http') && fileUrl.includes('supabase.co');
    const uploadDir = path.join(process.cwd(), 'public', 'uploads');
    let inputPath = '';
    let rawFilePath = '';

    if (isRemote) {
      inputPath = fileUrl; // ffmpegは直接URLを読み込める
    } else {
      rawFilePath = path.join(uploadDir, fileName);
      inputPath = rawFilePath;
      try {
        await fs.access(rawFilePath);
      } catch {
        return NextResponse.json({ success: false, error: '元ファイルが存在しないため再処理できません' }, { status: 404 });
      }
    }

    // ステータスを processing に戻す
    await supabase.from('media_library').update({ status: 'processing' }).eq('id', mediaId);

    const modeParams = mediaItem.video_parameters as Record<string, string> | null;
    const ffmpegMode = (modeParams?.mode || 'balanced') as FfmpegMode;

    // 共通ヘルパーに委譲 (キュー投入 → ffmpeg → DB更新)
    scheduleReelsNormalization(supabase, {
      input: inputPath,
      mediaId,
      mode: ffmpegMode,
      cleanupRawPath: !isRemote && rawFilePath ? rawFilePath : undefined,
      label: 'FFMPEG RETRY',
      truncateLog: true,
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error(err);
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
