/**
 * サイドバーバッジ用カウント API
 * アカウント数・予約投稿数をまとめて返す
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/sidebar-counts
 * @returns アカウント数、予約投稿数
 */
export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB unavailable' }, { status: 500 });
    }

    // 接続済みアカウント数
    const { count: accountCount } = await supabase
      .from('accounts')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId);

    // 予約投稿数（status = 'scheduled'）
    const { count: scheduledCount } = await supabase
      .from('media_library')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'scheduled');

    return NextResponse.json({
      success: true,
      accounts: accountCount || 0,
      scheduled: scheduledCount || 0,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
