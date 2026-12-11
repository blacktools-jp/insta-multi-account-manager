/**
 * GET  /api/members  : 所属テナントのメンバー一覧を取得
 * POST /api/members  : 新規メンバー招待 (Supabase の inviteUserByEmail)
 * ---------------------------------------------------------------
 * 操作者は owner / admin のみ。所属テナントの tenant_members を service_role で
 * 取得し、auth.admin.listUsers でメールを突合する。
 *
 * 招待時は admin.inviteUserByEmail を使うことで、招待者がパスワードを知らずに
 * 招待メールを送信できる。既存ユーザーが招待された場合は tenant_members の
 * upsert のみ行う (既に他テナント or 同テナントに所属している場合に対応)。
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import {
  requireAuthOr401,
  canManageMembers,
  canInviteWithRole,
  type TenantRole,
} from '@/lib/auth';
import { getSiteUrl } from '@/lib/constants';

interface MemberSummary {
  userId: string;
  email: string | null;
  role: TenantRole | string;
  createdAt: string;
  /** 招待メールのリンクからまだパスワードを設定していない (= 未確認) かどうか。
   * `email_confirmed_at` と `last_sign_in_at` のどちらも空なら未確認とみなす。
   * UI で「未確認」バッジ／「招待を再送」ボタンを出すために使う。 */
  emailConfirmed: boolean;
}

export async function GET(request: Request) {
  const auth = await requireAuthOr401(request);
  if (auth instanceof Response) return auth;
  if (!canManageMembers(auth.tenantRole)) {
    return NextResponse.json({ success: false, error: 'メンバー管理権限がありません' }, { status: 403 });
  }
  if (!auth.tenantId) {
    return NextResponse.json({ success: false, error: 'テナント所属がありません' }, { status: 400 });
  }

  const admin = getSupabase();
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Supabase 設定が未完了です' }, { status: 500 });
  }

  const { data: rows, error } = await admin
    .from('tenant_members')
    .select('user_id, role, created_at')
    .eq('tenant_id', auth.tenantId)
    .order('created_at', { ascending: true });
  if (error) {
    console.error('[members GET] tenant_members error:', error.message);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  // メールアドレスと確認状態を突合。
  // 単一テナント運用かつ <1000 ユーザー想定で、最初の 1 ページで全件取得できる前提。
  // TODO: ユーザー数が 1000 を超える運用になったら page ループでページネーションを実装する。
  // 上限超過時は emailMap / confirmedMap に取りこぼしが発生し、未取得ユーザーの
  // emailConfirmed が常に false (= 未確認扱い) で表示される副作用がある。
  // 1000 ユーザー到達前 (例: 800 件) に対応すること。
  const emailMap = new Map<string, string | null>();
  const confirmedMap = new Map<string, boolean>();
  try {
    const { data: usersData, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listErr) {
      console.warn('[members GET] listUsers error:', listErr.message);
    } else {
      for (const u of usersData.users) {
        emailMap.set(u.id, u.email || null);
        confirmedMap.set(u.id, Boolean(u.email_confirmed_at || u.last_sign_in_at));
      }
    }
  } catch (err) {
    console.warn('[members GET] listUsers exception:', err instanceof Error ? err.message : String(err));
  }

  const members: MemberSummary[] = (rows || []).map((r) => ({
    userId: r.user_id,
    email: emailMap.get(r.user_id) ?? null,
    role: r.role,
    createdAt: r.created_at,
    emailConfirmed: confirmedMap.get(r.user_id) ?? false,
  }));
  const ownerCount = members.filter((m) => m.role === 'owner').length;

  return NextResponse.json({ success: true, members, ownerCount });
}

export async function POST(request: Request) {
  const auth = await requireAuthOr401(request);
  if (auth instanceof Response) return auth;
  if (!canManageMembers(auth.tenantRole)) {
    return NextResponse.json({ success: false, error: 'メンバー招待権限がありません' }, { status: 403 });
  }
  if (!auth.tenantId) {
    return NextResponse.json({ success: false, error: 'テナント所属がありません' }, { status: 400 });
  }

  let body: { email?: string; role?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'JSON ボディが不正です' }, { status: 400 });
  }
  const email = (body.email || '').trim();
  const role = (body.role || 'member') as TenantRole;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ success: false, error: 'メールアドレスの形式が不正です' }, { status: 400 });
  }
  const inviteCheck = canInviteWithRole(auth.tenantRole, role);
  if (!inviteCheck.ok) {
    return NextResponse.json({ success: false, error: inviteCheck.reason || '権限がありません' }, { status: 403 });
  }

  const admin = getSupabase();
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Supabase 設定が未完了です' }, { status: 500 });
  }

  // ログイン後に着地させる URL (basePath 込み)
  const siteUrl = getSiteUrl();

  // 既存ユーザーを先に検索 (重複招待検知 / 未確認ユーザー再送のため)
  // GET と同じく page=1 / perPage=1000 で全件取得想定。1000 超は TODO 参照。
  let userId: string | null = null;
  let isUnconfirmed = false;
  try {
    const { data: usersData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = usersData?.users?.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
    if (existing) {
      userId = existing.id;
      isUnconfirmed = !existing.email_confirmed_at && !existing.last_sign_in_at;
    }
  } catch (err) {
    console.warn('[members POST] listUsers exception:', err instanceof Error ? err.message : String(err));
  }

  // 既存ユーザーへの無断追加は禁止。招待承諾テーブルが適用されていないため、
  // 確認済み/未確認いずれも既存IDを別テナントへ自動参加させない。
  if (userId && !isUnconfirmed) {
    const { data: existingMembership } = await admin
      .from('tenant_members')
      .select('role')
      .eq('tenant_id', auth.tenantId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!existingMembership) {
      return NextResponse.json({ success: false, error: '既存ユーザーを本人の承諾なしに追加できません' }, { status: 409 });
    }
    if (existingMembership) {
      return NextResponse.json(
        { success: false, error: 'このメールアドレスは既にテナントに所属しています。ロール変更は一覧画面から行ってください。' },
        { status: 409 },
      );
    }
  }

  // 未確認ユーザーは「招待は飛んだが本人がパスワード設定を完了していない」状態。
  // inviteUserByEmail は「ユーザー既存」エラーで再送できないため、
  // 一旦 auth ユーザーを削除 (ON DELETE CASCADE で tenant_members も消える) してから
  // 新規招待として作り直す。確認前なので本人データは失われない。
  //
  // 【マルチテナント注意】
  // tenant_members は ON DELETE CASCADE のため、auth ユーザーを削除すると
  // 他テナントでの所属情報まで消える。同一未確認ユーザーが複数テナントに招待される
  // ケースは稀だが、副作用が大きいので事前にカウントし、自テナント以外に所属が
  // ある場合は再送を拒否して運用者に判断を委ねる (安全側に倒す)。
  if (userId && isUnconfirmed) {
    const { data: sameTenantMembership } = await admin.from('tenant_members').select('user_id')
      .eq('user_id', userId).eq('tenant_id', auth.tenantId).maybeSingle();
    if (!sameTenantMembership) return NextResponse.json({ success: false, error: 'このテナントに所属する未確認ユーザーのみ再招待できます' }, { status: 409 });
    const { count: otherTenantCount, error: countErr } = await admin
      .from('tenant_members')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .neq('tenant_id', auth.tenantId);
    if (countErr) {
      console.error('[members POST] tenant_members count error:', countErr.message);
      return NextResponse.json(
        { success: false, error: `所属テナント確認に失敗しました: ${countErr.message}` },
        { status: 500 },
      );
    }
    if ((otherTenantCount ?? 0) > 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            'このメールアドレスは他のテナントにも招待されています。安全のため自動再送はできません。' +
            '別テナント側で先にパスワード設定を完了するか、運用者にお問い合わせください。',
        },
        { status: 409 },
      );
    }

    const { error: delErr } = await admin.auth.admin.deleteUser(userId);
    if (delErr) {
      console.error('[members POST] deleteUser error:', delErr.message);
      return NextResponse.json(
        { success: false, error: `未確認ユーザーの削除に失敗しました: ${delErr.message}` },
        { status: 500 },
      );
    }
    userId = null; // 下の新規作成パスに合流させる
  }

  if (!userId) {
    // 新規ユーザー (or 未確認ユーザー再送): 招待メール送信
    const { data: inviteData, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl}/reset-password`,
    });
    if (inviteErr || !inviteData?.user) {
      console.error('[members POST] inviteUserByEmail error:', inviteErr?.message);
      return NextResponse.json(
        { success: false, error: inviteErr?.message || '招待メール送信に失敗しました' },
        { status: 400 },
      );
    }
    userId = inviteData.user.id;
  }

  // tenant_members に追加。
  // 未確認再送の場合は CASCADE で削除済みなので INSERT で問題なし。
  // 確認済みかつ未所属のケースもここに到達する。
  // .select().single() で DB 生成の created_at を取得し、レスポンスの整合性を保つ
  const { data: inserted, error: insertErr } = await admin
    .from('tenant_members')
    .insert({ user_id: userId, tenant_id: auth.tenantId, role })
    .select('created_at')
    .single();
  if (insertErr) {
    console.error('[members POST] insert error:', insertErr.message);
    return NextResponse.json({ success: false, error: insertErr.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    member: { userId, email, role, createdAt: inserted?.created_at ?? null },
  });
}
