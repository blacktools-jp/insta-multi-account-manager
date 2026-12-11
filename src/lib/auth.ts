/**
 * P2-3: Supabase Auth ベースのサーバーサイド認証ヘルパー
 * ---------------------------------------------------------------
 * 本アプリは Supabase Auth を利用する。クライアントでの signInWithPassword
 * は使わず、サーバー側 /api/auth/session/login で access_token と
 * refresh_token を取得 → HttpOnly Cookie に格納する方式。
 *
 * middleware.ts は Cookie の有無を presence-check し、/login へリダイレクト。
 * 本ヘルパーは API ルート / サーバーコンポーネントで JWT を検証しユーザー・
 * 所属テナントを返す。
 */
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getConfig, sanitizeSecret } from '@/lib/instagram';

export const ACCESS_COOKIE = 'insta_at';
export const REFRESH_COOKIE = 'insta_rt';
export const TENANT_COOKIE = 'insta_active_tenant';

/** Supabase の公開鍵でクライアントを生成 (JWT 検証用) */
function getAnonClient(): SupabaseClient | null {
  const config = getConfig();
  const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anon = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anon) return null;
  try {
    return createClient(url, anon, { auth: { persistSession: false } });
  } catch (err) {
    console.error('[getAnonClient] initialize error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** Cookie 文字列から指定キーの値を抽出 */
function readCookie(cookieHeader: string | null, key: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(/;\s*/);
  for (const p of parts) {
    const eq = p.indexOf('=');
    if (eq < 0) continue;
    if (p.slice(0, eq) === key) return decodeURIComponent(p.slice(eq + 1));
  }
  return null;
}

export interface AuthContext {
  userId: string;
  email: string | null;
  /** 現在アクティブなテナントID (Cookie または tenant_members から解決) */
  tenantId: string | null;
  tenantRole: string | null;
  accessToken: string;
  /** ユーザーが所属している全テナント情報 */
  memberships: Array<{ tenantId: string; role: string; tenantName?: string }>;
}

/** システム管理者判定。環境設定優先、未設定時は最古テナントの owner のみ。 */
export async function isSystemAdmin(auth: AuthContext, admin: SupabaseClient): Promise<boolean> {
  const ids = (process.env.SYSTEM_ADMIN_USER_IDS || '').split(',').map(v => v.trim()).filter(Boolean);
  const emails = (process.env.SYSTEM_ADMIN_EMAILS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  if (ids.length || emails.length) return ids.includes(auth.userId) || (!!auth.email && emails.includes(auth.email.toLowerCase()));
  const { data: oldest } = await admin.from('tenants').select('id').order('created_at', { ascending: true }).limit(1).maybeSingle();
  return !!oldest && auth.memberships.some(m => m.tenantId === oldest.id && m.role === 'owner');
}

export function isSelfTenantCreationAllowed(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === 'true';
}

/** HTTPS を終端するリバースプロキシ越しでも Cookie を Secure にする。 */
export function shouldUseSecureCookies(request?: Request): boolean {
  const forwardedProto = request?.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const requestIsHttps = forwardedProto === 'https' || request?.url.startsWith('https://') === true;
  const configuredUrl = (process.env.NEXTAUTH_URL || '').trim();
  return process.env.NODE_ENV === 'production' || requestIsHttps || configuredUrl.startsWith('https://');
}

/** マルチタブ競合を検知した場合にスローされるエラー */
export class TenantConflictError extends Error {
  constructor(cookieTenantId: string, headerTenantId: string) {
    super(`テナント競合: Cookie=${cookieTenantId}, Header=${headerTenantId}`);
    this.name = 'TenantConflictError';
  }
}

/**
 * リクエストから JWT を検証し、テナント所属情報を含む AuthContext を返す。
 * 未認証や検証失敗時は null。
 *
 * テナント解決の優先順位:
 *   1. insta_active_tenant Cookie
 *   2. tenant_members の最初の1件
 *
 * X-Active-Tenant ヘッダが存在する場合、Cookie のテナントIDと
 * 一致しなければ null を返す (マルチタブ競合検知)。
 */
export async function getAuthContext(request: Request): Promise<AuthContext | null> {
  const token = readCookie(request.headers.get('cookie'), ACCESS_COOKIE);
  if (!token) return null;

  const anon = getAnonClient();
  if (!anon) return null;

  const { data: userResp, error: userErr } = await anon.auth.getUser(token);
  if (userErr || !userResp?.user) return null;

  const user = userResp.user;

  const { getSupabase } = await import('@/lib/instagram');
  const admin = getSupabase();
  let tenantId: string | null = null;
  let role: string | null = null;
  const memberships: Array<{ tenantId: string; role: string; tenantName?: string }> = [];

  if (admin) {
    // 全所属テナントを取得
    const { data: members } = await admin
      .from('tenant_members')
      .select('tenant_id, role, tenants(name)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });

    if (members) {
      for (const m of members) {
        const tenantData = m.tenants as unknown as { name: string } | null;
        memberships.push({
          tenantId: m.tenant_id,
          role: m.role,
          tenantName: tenantData?.name || undefined,
        });
      }
    }

    // テナント解決: Cookie 優先
    const cookieTenantId = readCookie(request.headers.get('cookie'), TENANT_COOKIE);
    if (cookieTenantId) {
      // Cookie のテナントに所属しているか確認
      const match = memberships.find((m) => m.tenantId === cookieTenantId);
      if (match) {
        tenantId = match.tenantId;
        role = match.role;
      }
    }

    // Cookie が無い or 所属していない場合は最初の所属テナント
    if (!tenantId && memberships.length > 0) {
      tenantId = memberships[0].tenantId;
      role = memberships[0].role;
    }
  }

  // X-Active-Tenant ヘッダとの競合チェック (マルチタブ保護)
  const headerTenantId = request.headers.get('X-Active-Tenant');
  if (headerTenantId && tenantId && headerTenantId !== tenantId) {
    throw new TenantConflictError(tenantId, headerTenantId);
  }

  return {
    userId: user.id,
    email: user.email || null,
    tenantId,
    tenantRole: role,
    accessToken: token,
    memberships,
  };
}

/** API ルートでの簡易ガード: 未認証なら 401 を返す */
export async function requireAuthOr401(request: Request): Promise<AuthContext | Response> {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return ctx;
}

/** API 用のテナント・ロール認可。DB処理から独立し、純粋関数で判定可能。 */
export function authorizeTenantContext(
  ctx: AuthContext | null,
  options: { write?: boolean; management?: boolean } = {},
): AuthContext | Response {
  const json = (error: string, status: number) => new Response(JSON.stringify({ success: false, error }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
  if (!ctx) return json('Unauthorized', 401);
  if (!ctx.tenantId || !ctx.tenantRole) return json('Tenant membership required.', 403);
  if (options.management && !canManageMembers(ctx.tenantRole)) return json('owner/admin権限が必要です', 403);
  if (options.write && ctx.tenantRole === 'viewer') return json('viewer権限では変更できません', 403);
  return ctx;
}

/** セッション・テナント所属・必要ロールをまとめて確認する API ガード。 */
export async function requireTenantAuth(
  request: Request,
  options: { write?: boolean; management?: boolean } = {},
): Promise<AuthContext | Response> {
  return authorizeTenantContext(await getAuthContext(request), options);
}

/** X-API-KEY ヘッダーを用いた経路ではログインが不要な場合に使う判定 */
export function hasApiKey(request: Request): boolean {
  return !!request.headers.get('X-API-KEY');
}

/** Cookie をセットする Header を生成 */
export function buildAuthCookies(
  accessToken: string,
  refreshToken: string,
  maxAgeSec = 60 * 60,
  activeTenantId?: string,
  request?: Request,
): string[] {
  const base = `Path=/; HttpOnly; SameSite=Lax`;
  const secure = shouldUseSecureCookies(request) ? '; Secure' : '';
  const cookies = [
    `${ACCESS_COOKIE}=${encodeURIComponent(accessToken)}; ${base}; Max-Age=${maxAgeSec}${secure}`,
    `${REFRESH_COOKIE}=${encodeURIComponent(refreshToken)}; ${base}; Max-Age=${60 * 60 * 24 * 30}${secure}`,
  ];
  if (activeTenantId) {
    cookies.push(
      `${TENANT_COOKIE}=${encodeURIComponent(activeTenantId)}; ${base}; Max-Age=${60 * 60 * 24 * 30}${secure}`,
    );
  }
  return cookies;
}

/** ログアウト用 Cookie (即時失効) */
export function buildClearAuthCookies(request?: Request): string[] {
  const base = `Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  const secure = shouldUseSecureCookies(request) ? '; Secure' : '';
  return [
    `${ACCESS_COOKIE}=; ${base}${secure}`,
    `${REFRESH_COOKIE}=; ${base}${secure}`,
  ];
}

/* ===========================================================================
 * テナントロール権限ユーティリティ
 * ---------------------------------------------------------------------------
 * tenant_members.role に基づき、メンバー管理操作の可否を判定する純粋関数群。
 * UI 側 (Sidebar/members ページ) と API 側 (api/members/*) の両方から呼ばれる。
 * 不変条件: 最後の owner を降格・削除させない。admin は owner/admin を操作不可。
 * =========================================================================== */

export type TenantRole = 'owner' | 'admin' | 'member' | 'viewer';

/** メンバー管理ページにアクセス可能か (owner / admin のみ) */
export function canManageMembers(role: TenantRole | string | null | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

export interface PermissionCheck {
  ok: boolean;
  reason?: string;
}

/**
 * 対象メンバーのロールを変更できるか判定。
 * @param myRole 操作者のロール
 * @param targetCurrentRole 操作対象の現在のロール
 * @param targetNewRole 操作対象の変更後のロール
 * @param ownerCount テナント内の owner 人数 (最後の owner 保護に使用)
 */
export function canChangeRole(
  myRole: TenantRole | string | null | undefined,
  targetCurrentRole: TenantRole | string,
  targetNewRole: TenantRole | string,
  ownerCount: number,
): PermissionCheck {
  if (myRole !== 'owner' && myRole !== 'admin') {
    return { ok: false, reason: 'メンバーのロール変更権限がありません' };
  }
  if (targetCurrentRole === targetNewRole) {
    return { ok: false, reason: '同じロールへの変更です' };
  }
  if (myRole === 'owner') {
    // 最後の owner の降格は不可
    if (
      targetCurrentRole === 'owner' &&
      targetNewRole !== 'owner' &&
      ownerCount <= 1
    ) {
      return { ok: false, reason: '最後の owner を降格することはできません' };
    }
    return { ok: true };
  }
  // admin の場合: owner/admin を操作不可、昇格不可
  if (targetCurrentRole === 'owner' || targetCurrentRole === 'admin') {
    return { ok: false, reason: 'admin は owner/admin のロールを変更できません' };
  }
  if (targetNewRole === 'owner' || targetNewRole === 'admin') {
    return { ok: false, reason: 'admin は owner/admin への昇格はできません' };
  }
  // admin が member ↔ viewer を変更するのは可
  return { ok: true };
}

/**
 * 対象メンバーをテナントから除外できるか判定。
 * @param myRole 操作者のロール
 * @param targetRole 削除対象のロール
 * @param isSelf 自分自身を削除しようとしているか
 * @param ownerCount テナント内の owner 人数
 */
export function canRemoveMember(
  myRole: TenantRole | string | null | undefined,
  targetRole: TenantRole | string,
  isSelf: boolean,
  ownerCount: number,
): PermissionCheck {
  if (myRole !== 'owner' && myRole !== 'admin') {
    return { ok: false, reason: 'メンバー削除権限がありません' };
  }
  if (isSelf) {
    return { ok: false, reason: '自分自身は削除できません' };
  }
  if (myRole === 'admin' && (targetRole === 'owner' || targetRole === 'admin')) {
    return { ok: false, reason: 'admin は owner/admin を削除できません' };
  }
  if (targetRole === 'owner' && ownerCount <= 1) {
    return { ok: false, reason: '最後の owner は削除できません' };
  }
  return { ok: true };
}

/** 招待時に指定可能なロールか判定 (owner 招待は不可) */
export function canInviteWithRole(
  myRole: TenantRole | string | null | undefined,
  inviteRole: TenantRole | string,
): PermissionCheck {
  if (myRole !== 'owner' && myRole !== 'admin') {
    return { ok: false, reason: 'メンバー招待権限がありません' };
  }
  if (inviteRole === 'owner') {
    return { ok: false, reason: 'owner として招待することはできません' };
  }
  if (myRole === 'admin' && inviteRole === 'admin') {
    return { ok: false, reason: 'admin は admin として招待できません' };
  }
  if (
    inviteRole !== 'admin' &&
    inviteRole !== 'member' &&
    inviteRole !== 'viewer'
  ) {
    return { ok: false, reason: '不正なロールです' };
  }
  return { ok: true };
}
