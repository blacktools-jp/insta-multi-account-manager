import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { getAuthContext } from '@/lib/auth';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });

    // TODO: Implement pagination before data scale reaches limits
    const { data, error } = await supabase
      .from('media_library')
      .select('id, account_id, placement, file_name, file_url, content_type, status, created_at, video_parameters')
      .eq('tenant_id', auth.tenantId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
