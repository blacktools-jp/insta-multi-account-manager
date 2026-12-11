/**
 * POST /api/account/email
 * ---------------------------------------------------------------
 * ログイン中ユーザーのメールアドレス変更を要求する。
 * Supabase の updateUser({ email }) を呼ぶことで、新メール宛に
 * 確認メール (Confirm email change) が自動送信される。
 * ユーザーがリンクをクリックして初めて変更が確定する。
 *
 * 認証: HttpOnly Cookie 経由の access_token を Bearer ヘッダで委譲する。
 *      （signInWithPassword 経由の再認証はしない。既存セッション置換の副作用回避）
 *
 * 成功レスポンス: { success: true, message: string }
 * 失敗レスポンス: { success: false, error: string }
 */
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getConfig, sanitizeSecret } from '@/lib/instagram';
import { requireAuthOr401 } from '@/lib/auth';
import { getSiteUrl } from '@/lib/constants';

export async function POST(request: Request) {
  const auth = await requireAuthOr401(request);
  if (auth instanceof Response) return auth;

  let body: { newEmail?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'JSON ボディが不正です' }, { status: 400 });
  }
  const newEmail = (body.newEmail || '').trim();
  if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    return NextResponse.json({ success: false, error: 'メールアドレスの形式が不正です' }, { status: 400 });
  }
  if (newEmail.toLowerCase() === (auth.email || '').toLowerCase()) {
    return NextResponse.json({ success: false, error: '現在のメールアドレスと同じです' }, { status: 400 });
  }

  const config = getConfig();
  const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anon = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const siteUrl = getSiteUrl(config);
  if (!url || !anon) {
    return NextResponse.json({ success: false, error: 'Supabase 接続設定が未完了です' }, { status: 500 });
  }

  // 既存セッションの access_token を Authorization ヘッダで使い、ユーザー本人として updateUser する
  const client = createClient(url, anon, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${auth.accessToken}` } },
  });

  const { error } = await client.auth.updateUser(
    { email: newEmail },
    { emailRedirectTo: `${siteUrl}/login?email_changed=1` },
  );
  if (error) {
    console.error('[account/email] updateUser error:', error.message);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    success: true,
    message: `${newEmail} 宛に確認メールを送信しました。受信トレイをご確認のうえリンクをクリックして変更を完了してください。`,
  });
}
