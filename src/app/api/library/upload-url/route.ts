/**
 * POST /api/library/upload-url
 * ---------------------------------------------------------------
 * Supabase Storage への直アップロード用「署名付きアップロードURL」を発行する。
 *
 * これまでの /api/library/upload は file.arrayBuffer() でファイル全体を Node.js
 * メモリにロードしてから Supabase に送っていたため、50人同時に100MB動画を
 * アップすると5GB消費 → OOM。本エンドポイントは URL 発行のみ行い、実ファイルは
 * クライアントから Supabase Storage に直 PUT してもらうことで Node 側メモリを
 * 消費しない設計に切り替える。
 *
 * 認証: X-API-KEY (外部ワーカー) または Referer チェック (内部 UI)
 *
 * リクエスト:
 *   POST /insta-manager/api/library/upload-url
 *   Content-Type: application/json
 *   X-API-KEY: <key>  (外部呼び出し時)
 *   {
 *     "accountId": "17841400000000000",
 *     "fileName": "video.mp4",
 *     "contentType": "video/mp4"
 *   }
 *
 * レスポンス:
 *   {
 *     "success": true,
 *     "signedUrl": "https://<supabase>/storage/v1/object/upload/sign/...",
 *     "token": "<upload token>",
 *     "path": "<保存先ファイル名>",
 *     "publicUrl": "https://<supabase>/storage/v1/object/public/media_storage/<path>"
 *   }
 *
 * クライアントはこの signedUrl に対して file を直接 PUT する:
 *   await fetch(signedUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file });
 * アップロード完了後は /api/library/upload-complete を呼び出して DB レコードを作成する。
 */
import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';

/** アップロード許可する MIME タイプ (既存 upload/route.ts と揃える) */
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp',
  'video/mp4', 'video/quicktime',
]);
const EXTENSION_BY_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

export async function POST(request: Request) {
  try {
    const { accountId, fileName, contentType } = await request.json();

    if (!accountId || !fileName || !contentType) {
      return NextResponse.json(
        { success: false, error: 'accountId, fileName, contentType are required.' },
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

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });
    }

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    // 安全なファイル名を生成 (パス区切り・危険文字を排除)
    const safeName = `${Date.now()}_${crypto.randomUUID()}.${EXTENSION_BY_MIME[contentType]}`;

    // 署名付きアップロードURLを発行 (デフォルト TTL: 2時間)
    const { data, error } = await supabase.storage
      .from('media_storage')
      .createSignedUploadUrl(safeName);

    if (error || !data) {
      return NextResponse.json(
        { success: false, error: error?.message || 'Failed to create signed upload URL.' },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = supabase.storage
      .from('media_storage')
      .getPublicUrl(safeName);

    return NextResponse.json({
      success: true,
      signedUrl: data.signedUrl,
      token: data.token,
      path: safeName,
      publicUrl: publicUrlData.publicUrl,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[upload-url] error:', errorMsg);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
