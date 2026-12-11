/**
 * GET /api/auth/session
 * ---------------------------------------------------------------
 * 現在のログインユーザーと所属テナント情報を返す。
 * 未ログイン時は 200 + { success: true, user: null } (UI 側で分岐しやすいため)。
 */
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';

export async function GET(request: Request) {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return NextResponse.json({ success: true, user: null, tenantId: null });
  }
  return NextResponse.json({
    success: true,
    user: { id: ctx.userId, email: ctx.email },
    tenantId: ctx.tenantId,
    role: ctx.tenantRole,
  });
}
