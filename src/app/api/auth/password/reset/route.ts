import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getConfig, sanitizeSecret } from '@/lib/instagram';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'JSON parse error' }, { status: 400 });
  }

  const b = body as { tokens?: { access_token?: unknown; refresh_token?: unknown }; password?: unknown };
  const accessToken = b?.tokens?.access_token;
  const refreshToken = b?.tokens?.refresh_token;
  const password = b?.password;

  if (typeof accessToken !== 'string' || !accessToken ||
      typeof refreshToken !== 'string' || !refreshToken) {
    return NextResponse.json({ success: false, error: 'トークンが不正です' }, { status: 400 });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return NextResponse.json({ success: false, error: 'パスワードは 8 文字以上で指定してください' }, { status: 400 });
  }

  const config = getConfig();
  const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anon = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  if (!url || !anon) {
    return NextResponse.json({ success: false, error: 'Supabase設定がありません' }, { status: 500 });
  }

  try {
    const client = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { error: sessionErr } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (sessionErr) {
      console.error('[Password Reset] setSession failed:', sessionErr);
      return NextResponse.json({ success: false, error: 'リンクが無効または期限切れです。もう一度お試しください。' }, { status: 401 });
    }

    const { error: updErr } = await client.auth.updateUser({ password });
    if (updErr) {
      console.error('[Password Reset] updateUser failed:', updErr);
      return NextResponse.json({ success: false, error: 'パスワードの更新に失敗しました。' }, { status: 400 });
    }

    await client.auth.signOut().catch(() => {});

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[Password Reset Error]:', err);
    return NextResponse.json({ success: false, error: 'パスワードの更新中に予期せぬエラーが発生しました' }, { status: 500 });
  }
}
