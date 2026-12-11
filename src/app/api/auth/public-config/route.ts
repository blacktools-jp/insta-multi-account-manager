/**
 * GET /api/auth/public-config
 * ---------------------------------------------------------------
 * 公開可能な Supabase 接続情報 (URL + Anon Key) のみを返す。
 * /reset-password ページなど未ログイン状態のクライアントが
 * Supabase ブラウザクライアントを生成するのに使用する。
 *
 * Anon Key は NEXT_PUBLIC_ プレフィックス通り公開鍵で問題なし。
 * Service Role Key は絶対に返さない。
 */
import { NextResponse } from 'next/server';
import { getConfig, sanitizeSecret } from '@/lib/instagram';

export async function GET() {
  const config = getConfig();
  const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anon = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return NextResponse.json({
    success: true,
    supabaseUrl: url || null,
    supabaseAnonKey: anon || null,
  });
}
