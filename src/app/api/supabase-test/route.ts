import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getAuthContext, isSystemAdmin } from '@/lib/auth';
import { getSupabase } from '@/lib/instagram';

export async function POST(request: Request) {
  try {
    // 認証チェック
    const auth = await getAuthContext(request);
    if (!auth) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    const admin = getSupabase();
    if (!admin || !(await isSystemAdmin(auth, admin))) return NextResponse.json({ success: false, error: 'システム管理者権限が必要です' }, { status: 403 });

    const { url, key } = await request.json();
    
    if (!url || !key) {
      return NextResponse.json({ success: false, error: '設定が未入力です。URLとAnon Keyを入力してください。' }, { status: 400 });
    }

    // Try to initialize the client
    let supabase;
    try {
      supabase = createClient(url, key, {
        auth: {
          persistSession: false
        }
      });
    } catch {
      return NextResponse.json({ success: false, error: 'URLの形式が正しくありません。https://... から始まるURLを指定してください。' }, { status: 400 });
    }
    
    // Make a lightweight call to verify the key and URL actually respond
    let authError: { message?: string } | null = null;
    try {
      const res = await supabase.from('_dummy_table').select('*').limit(1);
      authError = res.error;
    } catch {
      authError = { message: 'Network error' };
    }
    
    const error = authError;
    
    // We expect a PGRST116 (table not found) or similar if connection matches but table doesn't exist.
    // If it's an 'Invalid API key' or network resolving error, it's failed.
    if (error?.message?.includes('API key') || error?.message?.includes('Network error') || error?.message?.includes('fetch failed')) {
      return NextResponse.json({ success: false, error: '通信失敗：URLまたはKeyが間違っている可能性があります。' });
    }

    return NextResponse.json({ success: true, message: 'Supabaseへの正常な接続を確認しました！' });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : '予期せぬエラーが発生しました';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
