/**
 * P2-3: Next.js ミドルウェア - ログインセッション presence-check
 * ---------------------------------------------------------------
 * - insta_at Cookie が無ければ /login へリダイレクト
 * - insta_at はあるが insta_active_tenant が無ければ /select-tenant へリダイレクト
 * - 以下のパスは認証不要で通す:
 *    /login, /api/auth/session/*, /api/cron, /api/cron-status,
 *    /api/auth/meta/*, /api/auth/tenant/*, /_next/*, /favicon.ico, 画像静的アセット
 * - X-API-KEY ヘッダがあるリクエストは通す (外部ワーカー経路)
 *   ※ /api/library は X-API-KEY ヘッダを持つ外部ワーカーリクエストのみ素通りし、
 *     通常のブラウザリクエストは Cookie 認証が必要。PUBLIC_PATHS には含めない。
 *
 * 本ミドルウェアは presence-check のみ。真の JWT 検証は
 * API ルート/サーバーコンポーネント側で getAuthContext() を呼ぶ。
 * 両段構えで防御する。
 */
import { NextRequest, NextResponse } from 'next/server';
import { isAllowedOrigin } from '@/lib/csrf';

const PUBLIC_PATHS = [
  '/login',
  '/forgot-password',
  '/reset-password',
  '/api/auth/session/login',
  '/api/auth/session/logout',
  '/api/auth/session',
  '/api/auth/password/forgot',
  '/api/auth/password/reset',
  '/api/auth/public-config',
  '/api/auth/meta',
  '/api/auth/tenant', // テナント作成・切替APIは認証後だがCookie不在でもアクセス可能
  '/api/cron',
  '/api/cron-status',
  '/api/health',
  // ウェブフック系 (外部 Meta からのコールバック)
  '/api/webhook',
  // 注意: /api/library は削除済み。X-API-KEY 経路は middleware の X-API-KEY チェック(71行)で素通りするため影響なし。
  // Meta審査用の公開ページ
  '/privacy',
  '/data-deletion',
  '/terms',
];

/** テナント Cookie 不在でもアクセスを許可するパス */
const TENANT_EXEMPT_PATHS = [
  '/select-tenant',
  '/create-tenant',
  '/api/auth/tenant',
];

function isPublic(pathname: string): boolean {
  // basePath ('/insta-manager') は middleware 実行時点で既に剥がされている
  for (const p of PUBLIC_PATHS) {
    if (pathname === p || pathname.startsWith(p + '/')) return true;
  }
  return false;
}

function isTenantExempt(pathname: string): boolean {
  for (const p of TENANT_EXEMPT_PATHS) {
    if (pathname === p || pathname.startsWith(p + '/')) return true;
  }
  return false;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublic(pathname)) {
    return NextResponse.next();
  }

  // X-API-KEY があれば通す (X-API-KEY ベース認証は各ルート側で検証済み)
  if (request.headers.get('X-API-KEY')) {
    return NextResponse.next();
  }

  // Cookie セッションを使う状態変更だけを同一サイトに限定。Origin欠落は外部API互換性のため許可。
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.cookies.get('insta_at')?.value) {
    // nginx 終端では nextUrl が http://localhost になり得るため、実ホストも許可対象にする
    const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host') || '';
    const hostOrigins = /^[A-Za-z0-9.\-]+(?::\d+)?$/.test(host) ? [`https://${host}`, `http://${host}`] : [];
    const safe = isAllowedOrigin(request.headers.get('origin'), [request.nextUrl.origin, process.env.NEXTAUTH_URL || '', ...hostOrigins]);
    if (!safe) return NextResponse.json({ success: false, error: '不正なリクエスト元です' }, { status: 403 });
  }

  // アクセストークン Cookie の存在チェック
  const token = request.cookies.get('insta_at');
  if (!token || !token.value) {
    // 未ログイン → /login へリダイレクト
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // テナント Cookie の存在チェック（テナント免除パス以外）
  if (!isTenantExempt(pathname)) {
    const tenantCookie = request.cookies.get('insta_active_tenant');
    if (!tenantCookie || !tenantCookie.value) {
      // ログイン済みだがテナント未選択 → /select-tenant へリダイレクト
      const selectUrl = request.nextUrl.clone();
      selectUrl.pathname = '/select-tenant';
      return NextResponse.redirect(selectUrl);
    }
  }

  return NextResponse.next();
}

// 静的アセットや画像を除外
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
