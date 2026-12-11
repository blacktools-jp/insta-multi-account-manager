/**
 * PATCH  /api/members/[userId]  : ロール変更
 * DELETE /api/members/[userId]  : テナントから除外 (auth.users は残す)
 * ---------------------------------------------------------------
 * 権限ロジックは src/lib/auth.ts の canChangeRole / canRemoveMember を使用。
 * 最後の owner 保護、admin による owner/admin の操作禁止、自分自身削除禁止を判定。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import {
  requireAuthOr401,
  canManageMembers,
  canChangeRole,
  canRemoveMember,
  type TenantRole,
} from '@/lib/auth';

interface Params {
  params: Promise<{ userId: string }>;
}

async function loadOwnerCount(admin: ReturnType<typeof getSupabase>, tenantId: string): Promise<number> {
  if (!admin) return 0;
  const { count } = await admin
    .from('tenant_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('role', 'owner');
  return count || 0;
}

async function loadTargetRole(
  admin: ReturnType<typeof getSupabase>,
  tenantId: string,
  userId: string,
): Promise<string | null> {
  if (!admin) return null;
  const { data } = await admin
    .from('tenant_members')
    .select('role')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();
  return data?.role ?? null;
}

export async function PATCH(request: Request, ctx: Params) {
  const auth = await requireAuthOr401(request);
  if (auth instanceof Response) return auth;
  if (!canManageMembers(auth.tenantRole)) {
    return NextResponse.json({ success: false, error: 'メンバー管理権限がありません' }, { status: 403 });
  }
  if (!auth.tenantId) {
    return NextResponse.json({ success: false, error: 'テナント所属がありません' }, { status: 400 });
  }
  const { userId } = await ctx.params;

  let body: { role?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'JSON ボディが不正です' }, { status: 400 });
  }
  const newRole = body.role as TenantRole;
  if (!['owner', 'admin', 'member', 'viewer'].includes(newRole)) {
    return NextResponse.json({ success: false, error: '不正なロールです' }, { status: 400 });
  }

  const admin = getSupabase();
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Supabase 設定が未完了です' }, { status: 500 });
  }

  const currentRole = await loadTargetRole(admin, auth.tenantId, userId);
  if (!currentRole) {
    return NextResponse.json({ success: false, error: '対象メンバーが見つかりません' }, { status: 404 });
  }
  const ownerCount = await loadOwnerCount(admin, auth.tenantId);

  const check = canChangeRole(auth.tenantRole, currentRole, newRole, ownerCount);
  if (!check.ok) {
    return NextResponse.json({ success: false, error: check.reason || '権限がありません' }, { status: 403 });
  }

  const { error: updErr } = await admin
    .from('tenant_members')
    .update({ role: newRole })
    .eq('tenant_id', auth.tenantId)
    .eq('user_id', userId);
  if (updErr) {
    console.error('[members PATCH] update error:', updErr.message);
    return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request, ctx: Params) {
  const auth = await requireAuthOr401(request);
  if (auth instanceof Response) return auth;
  if (!canManageMembers(auth.tenantRole)) {
    return NextResponse.json({ success: false, error: 'メンバー管理権限がありません' }, { status: 403 });
  }
  if (!auth.tenantId) {
    return NextResponse.json({ success: false, error: 'テナント所属がありません' }, { status: 400 });
  }
  const { userId } = await ctx.params;

  const admin = getSupabase();
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Supabase 設定が未完了です' }, { status: 500 });
  }

  const targetRole = await loadTargetRole(admin, auth.tenantId, userId);
  if (!targetRole) {
    return NextResponse.json({ success: false, error: '対象メンバーが見つかりません' }, { status: 404 });
  }
  const ownerCount = await loadOwnerCount(admin, auth.tenantId);
  const isSelf = userId === auth.userId;

  const check = canRemoveMember(auth.tenantRole, targetRole, isSelf, ownerCount);
  if (!check.ok) {
    return NextResponse.json({ success: false, error: check.reason || '権限がありません' }, { status: 403 });
  }

  const { error: delErr } = await admin
    .from('tenant_members')
    .delete()
    .eq('tenant_id', auth.tenantId)
    .eq('user_id', userId);
  if (delErr) {
    console.error('[members DELETE] delete error:', delErr.message);
    return NextResponse.json({ success: false, error: delErr.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
