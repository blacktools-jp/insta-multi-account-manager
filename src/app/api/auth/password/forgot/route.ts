/**
 * POST /api/auth/password/forgot
 * ---------------------------------------------------------------
 * 入力されたメールアドレス宛にパスワードリセット用リンクを送信する。
 * Supabase resetPasswordForEmail はリセットメールを送信し、ユーザーが
 * リンクをクリックすると URL fragment に access_token / refresh_token が
 * 付いて redirectTo に着地する。後続は /reset-password ページで処理。
 *
 * セキュリティ: ユーザー列挙攻撃を防ぐため、存在しないメールでも常に
 * { success: true } を返す (Supabase 側もそのように振る舞うが念のため)。
 *
 * 公開ルート (middleware の PUBLIC_PATHS に含む)。
 */
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getConfig, sanitizeSecret } from '@/lib/instagram';
import { getSiteUrl } from '@/lib/constants';

export async function POST(request: Request) {
  const startedAt = Date.now();
  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'JSON ボディが不正です' }, { status: 400 });
  }
  const email = (body.email || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ success: false, error: 'メールアドレスの形式が不正です' }, { status: 400 });
  }

  const config = getConfig();
  const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anon = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const siteUrl = getSiteUrl(config);

  if (url && anon) {
    try {
      const client = createClient(url, anon, { auth: { persistSession: false } });
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${siteUrl}/reset-password`,
      });
      if (error) {
        // ログのみ。レスポンスは常に success: true でユーザー列挙を防ぐ
        console.warn('[password/forgot] resetPasswordForEmail error:', error.message);
      }
    } catch (err) {
      console.error('[password/forgot] unexpected error:', err instanceof Error ? err.message : String(err));
    }
  } else {
    console.error('[password/forgot] Supabase 設定が未完了');
  }

  await new Promise(resolve => setTimeout(resolve, Math.max(0, 250 - (Date.now() - startedAt))));
  return NextResponse.json({
    success: true,
    message: 'メールアドレスが登録されている場合、パスワード再設定の案内メールを送信しました。',
  });
}
