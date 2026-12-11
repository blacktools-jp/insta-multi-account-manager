import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { requireAuthOr401, canManageMembers } from '@/lib/auth';

interface Params {
  params: Promise<{ userId: string }>;
}

export async function POST(request: Request, ctx: Params) {
  const auth = await requireAuthOr401(request);
  if (auth instanceof Response) return auth;
  if (!canManageMembers(auth.tenantRole)) {
    return NextResponse.json({ success: false, error: 'メンバー管理権限がありません' }, { status: 403 });
  }

  const { userId } = await ctx.params;
  if (userId === auth.userId) {
    return NextResponse.json({ success: false, error: '自分自身のリンクは発行できません' }, { status: 400 });
  }
  const admin = getSupabase();
  if (!admin) return NextResponse.json({ success: false, error: 'Supabase設定エラー' }, { status: 500 });

  if (!auth.tenantId) return NextResponse.json({ success: false, error: 'テナント所属がありません' }, { status: 403 });
  const { data: membership } = await admin.from('tenant_members').select('user_id').eq('tenant_id', auth.tenantId).eq('user_id', userId).maybeSingle();
  if (!membership) return NextResponse.json({ success: false, error: '対象ユーザーはこのテナントに所属していません' }, { status: 404 });

  // userId から email を取得
  const { data: userData, error: userErr } = await admin.auth.admin.getUserById(userId);
  if (userErr || !userData.user || !userData.user.email) {
    return NextResponse.json({ success: false, error: '対象のユーザーまたはメールアドレスが見つかりません' }, { status: 404 });
  }
  if (userData.user.email_confirmed_at || userData.user.last_sign_in_at) return NextResponse.json({ success: false, error: '確認済みユーザーにはリンクを発行できません' }, { status: 403 });

  // Supabase の安全なメール再送経路がないため、token URLの生成/返却は停止。
  return NextResponse.json({ success: false, error: '安全なメール再送経路がありません。メンバー招待画面から再送してください。' }, { status: 410 });
}
