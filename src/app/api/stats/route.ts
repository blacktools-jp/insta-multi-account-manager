import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const placement = searchParams.get('placement') || 'feed';

    if (!accountId) {
      return NextResponse.json({ success: false, error: 'accountId required' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false }, { status: 500 });

    // 当日の開始時刻（JSTベース）
    const now = new Date();
    const utcBase = now.getTime() + (now.getTimezoneOffset() * 60000);
    const jstNow = new Date(utcBase + (9 * 3600000));
    const year = jstNow.getFullYear();
    const month = String(jstNow.getMonth() + 1).padStart(2, '0');
    const day = String(jstNow.getDate()).padStart(2, '0');
    const todayStart = new Date(`${year}-${month}-${day}T00:00:00+09:00`).toISOString();

    // 当日の投稿成功回数（placement で絞り込み）
    const { count: publishedToday } = await supabase
      .from('media_library')
      .select('*', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .eq('tenant_id', auth.tenantId)
      .eq('placement', placement)
      .eq('status', 'published')
      .gte('published_at', todayStart);

    // 未投稿のストック数（placement で絞り込み）
    const { count: queuedCount } = await supabase
      .from('media_library')
      .select('*', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .eq('tenant_id', auth.tenantId)
      .eq('placement', placement)
      .eq('status', 'queued');

    return NextResponse.json({
      success: true,
      publishedToday: publishedToday || 0,
      queuedCount: queuedCount || 0
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
