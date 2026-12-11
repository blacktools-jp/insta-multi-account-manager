/**
 * オンボーディング進捗ステータス API
 * ダッシュボードの初回セットアップ・チェックリスト表示に使用する。
 *
 * 既存データから3ステップの完了状態を算出する（新規テーブルは作らない）:
 *   1. Instagramアカウント接続 … accounts の status='connected' が1件以上
 *   2. AI APIキー設定           … いずれか1プロバイダーのキーが設定済み
 *   3. 初回投稿作成             … media_library の status='published' が1件以上
 */
import { NextResponse } from 'next/server';
import { getSupabase, getConfig } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** いずれか1つでも設定されていればAIキー設定済みと見なすキー名 */
const AI_KEY_ENV_NAMES = [
  'ANTHROPIC_API_KEY',
  'GOOGLE_AI_STUDIO_API_KEY',
  'OPENAI_API_KEY',
  'DEEPSEEK_API_KEY',
  'GOOGLE_VERTEX_PROJECT_ID',
];

/**
 * GET /api/onboarding-status
 * @returns 3ステップの完了状態（accountConnected / aiKeyConfigured / firstPostCreated）
 */
export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB unavailable' }, { status: 500 });
    }

    // ① 接続済みアカウント数
    const { count: connectedCount } = await supabase
      .from('accounts')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'connected');

    // ③ 投稿済み(published)件数
    const { count: publishedCount } = await supabase
      .from('media_library')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'published');

    // ② AIキー設定の有無（いずれか1プロバイダーのキーが設定済みでOK）
    const config = getConfig();
    const aiKeyConfigured = AI_KEY_ENV_NAMES.some((name) => {
      const v = config[name];
      return typeof v === 'string' && v.trim().length > 0;
    });

    const accountConnected = (connectedCount || 0) > 0;
    const firstPostCreated = (publishedCount || 0) > 0;

    return NextResponse.json({
      success: true,
      accountConnected,
      aiKeyConfigured,
      firstPostCreated,
      completed: accountConnected && aiKeyConfigured && firstPostCreated,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
