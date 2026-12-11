import { NextResponse } from 'next/server';
import { INSTAGRAM_API_VERSION } from '@/lib/constants';
import { getAuthContext, isSystemAdmin } from '@/lib/auth';
import { getSupabase } from '@/lib/instagram';

export async function POST(request: Request) {
  try {
    // 認証チェック
    const auth = await getAuthContext(request);
    if (!auth) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }
    const supabase = getSupabase();
    if (!supabase || !(await isSystemAdmin(auth, supabase))) return NextResponse.json({ success: false, error: 'システム管理者権限が必要です' }, { status: 403 });

    const { token, accountId } = await request.json();
    
    if (!token) {
      return NextResponse.json({ success: false, error: 'アクセストークンが入力されていません。' }, { status: 400 });
    }

    // Ping the Meta Graph API to verify token validation
    // /me endpoint works for checking token validity
    const response = await fetch(`https://graph.facebook.com/${INSTAGRAM_API_VERSION}/me?access_token=${token}`);
    const data = await response.json();

    if (data.error) {
      return NextResponse.json({ success: false, error: data.error.message || '無効なトークンです。' });
    }

    // Optional: if they provided an account ID, try to fetch its basic info
    if (accountId) {
      const igResponse = await fetch(`https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${accountId}?fields=id,username&access_token=${token}`);
      const igData = await igResponse.json();
      
      if (igData.error) {
        return NextResponse.json({ success: false, error: `トークンは有効ですが、アカウントIDの取得に失敗しました: ${igData.error.message}` });
      }

      return NextResponse.json({ success: true, message: `連携完了: @${igData.username || 'アカウント'} に接続されました` });
    }

    return NextResponse.json({ success: true, message: 'アクセストークンの有効性を確認しました！' });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Meta API通信エラー';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
