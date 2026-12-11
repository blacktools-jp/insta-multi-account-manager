/**
 * POST /api/account/password
 * ---------------------------------------------------------------
 * ログイン中ユーザーのパスワードを変更する。
 * 既存 access_token を Bearer ヘッダで委譲し、updateUser({ password }) を呼ぶ。
 * 確認メールは飛ばず即時反映される (Supabase 側仕様)。
 *
 * 成功レスポンス: { success: true, message: string }
 * 失敗レスポンス: { success: false, error: string }
 */
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getConfig, sanitizeSecret } from '@/lib/instagram';
import { requireAuthOr401 } from '@/lib/auth';

export async function POST(request: Request) {
  const auth = await requireAuthOr401(request);
  if (auth instanceof Response) return auth;

  let body: { newPassword?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'JSON ボディが不正です' }, { status: 400 });
  }
  const newPassword = body.newPassword || '';
  if (newPassword.length < 8) {
    return NextResponse.json(
      { success: false, error: 'パスワードは 8 文字以上で指定してください' },
      { status: 400 },
    );
  }

  const config = getConfig();
  const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anon = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anon) {
    return NextResponse.json({ success: false, error: 'Supabase 接続設定が未完了です' }, { status: 500 });
  }

  const client = createClient(url, anon, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${auth.accessToken}` } },
  });

  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    console.error('[account/password] updateUser error:', error.message);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    success: true,
    message: 'パスワードを更新しました。',
  });
}
