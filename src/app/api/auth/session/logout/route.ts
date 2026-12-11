/**
 * POST /api/auth/session/logout
 * ---------------------------------------------------------------
 * HttpOnly Cookie を失効させる。Supabase 側のトークン失効は
 * 必要に応じて signOut() を呼ぶが、短命 access_token はすぐに
 * 自然失効するため最小構成では Cookie 削除のみ行う。
 */
import { NextResponse } from 'next/server';
import { buildClearAuthCookies } from '@/lib/auth';

export async function POST(request: Request) {
  const res = NextResponse.json({ success: true });
  for (const c of buildClearAuthCookies(request)) res.headers.append('Set-Cookie', c);
  return res;
}
