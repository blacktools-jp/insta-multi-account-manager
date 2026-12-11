import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';
import { MAX_QUERY_LIMIT } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const limit = Math.min(Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50), MAX_QUERY_LIMIT);
    
    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Supabaseの初期化に失敗しました');
    }
    
    let query = supabase
      .from('ai_generations')
      .select('*')
      .eq('tenant_id', auth.tenantId)
      .order('created_at', { ascending: false })
      .limit(limit);
      
    if (accountId) {
      query = query.eq('account_id', accountId);
    }
    
    const { data, error } = await query;
    
    if (error) {
      throw error;
    }
    
    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { id } = await request.json();
    if (!id) return NextResponse.json({ success: false, error: 'IDが指定されていません' }, { status: 400 });

    const supabase = getSupabase();
    if (!supabase) throw new Error('Supabaseの初期化に失敗しました');

    const { error } = await supabase.from('ai_generations').delete().eq('id', id).eq('tenant_id', auth.tenantId);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
