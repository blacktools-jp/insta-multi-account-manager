import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { createHash } from 'crypto';

/**
 * GET /api/library/jobs
 * 外部ワーカーが未処理ジョブを取得するエンドポイント
 * @header X-API-KEY - webhook_api_key（必須）
 * @returns ジョブ一覧JSON
 */
export async function GET(request: Request) {
  try {
    // 1. 認証チェック
    const apiKey = request.headers.get('X-API-KEY');
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: 'X-API-KEY header is required for authentication.' },
        { status: 401 }
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'Database configuration missing.' },
        { status: 500 }
      );
    }

    // 2. APIキーからアカウントを特定
    const hashedKey = `sha256:${createHash('sha256').update(apiKey).digest('hex')}`;
    let { data: authAccount, error: authErr } = await supabase
      .from('accounts')
      .select('instagram_id')
      .eq('webhook_api_key', hashedKey)
      .single();
    if (!authAccount) {
      const legacy = await supabase.from('accounts').select('instagram_id').eq('webhook_api_key', apiKey).single();
      authAccount = legacy.data;
      authErr = legacy.error;
      if (authAccount) {
        try { await supabase.from('accounts').update({ webhook_api_key: hashedKey }).eq('instagram_id', authAccount.instagram_id).eq('webhook_api_key', apiKey); } catch { /* 遅延移行失敗でも旧キー認証を維持 */ }
      }
    }

    if (authErr || !authAccount) {
      return NextResponse.json(
        { success: false, error: 'Invalid API Key.' },
        { status: 401 }
      );
    }

    // 3. 未処理テキストドラフトの抽出（limit(50)でOOM防止）
    const { data: jobs, error: jobsErr } = await supabase
      .from('media_library')
      .select('id, caption, video_parameters, created_at')
      .eq('account_id', authAccount.instagram_id)
      .eq('status', 'queued')
      .eq('content_type', 'text/plain')
      .order('sort_order', { ascending: true })
      .limit(50);

    if (jobsErr) throw jobsErr;

    return NextResponse.json({ success: true, jobs: jobs || [] });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[GET /api/library/jobs] Error:', errorMsg);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
