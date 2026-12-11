/**
 * 投稿履歴API
 * GET: 投稿履歴を取得（accountId, postType でフィルタ可能）
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';
import { MAX_QUERY_LIMIT } from '@/lib/constants';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const postType = searchParams.get('postType');
    const limit = Math.min(Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20), MAX_QUERY_LIMIT);

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。' }, { status: 500 });
    }

    let query = supabase.from('post_history')
      .select('*')
      .eq('tenant_id', auth.tenantId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (accountId) {
      query = query.eq('account_id', accountId);
    }
    if (postType) {
      query = query.eq('post_type', postType);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
