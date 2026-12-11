import { NextRequest, NextResponse } from 'next/server';
import { getConfig, loadSystemConfigFromDB } from '@/lib/instagram';
import { INSTAGRAM_API_VERSION, BASE_PATH } from '@/lib/constants';
import crypto from 'crypto';
import { getAuthContext, canManageMembers, shouldUseSecureCookies } from '@/lib/auth';

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthContext(req);
    if (!auth?.tenantId || !canManageMembers(auth.tenantRole)) return NextResponse.json({ error: 'Forbidden' }, { status: auth ? 403 : 401 });
    await loadSystemConfigFromDB();
    const config = getConfig();
    const appId = (config.META_APP_ID || process.env.META_APP_ID || '').replace(/["\r\n]/g, '').trim();
    
    if (!appId) {
      return NextResponse.redirect(new URL(`${BASE_PATH}/accounts?oauth_error=system_not_configured`, req.url));
    }

    let baseUrl = (config.NEXTAUTH_URL || process.env.NEXTAUTH_URL || '').replace(/["\r\n]/g, '').trim();
    if (!baseUrl) {
      const fwdHost = req.headers.get('x-forwarded-host');
      const fwdProto = req.headers.get('x-forwarded-proto') || 'https';
      if (fwdHost && !fwdHost.match(/^\d+\.\d+\.\d+\.\d+$/)) {
        baseUrl = `${fwdProto}://${fwdHost}`;
      } else {
        // NEXTAUTH_URL 未設定かつプロキシヘッダも無い場合は、
        // リクエスト自身のオリジンにフォールバックする（環境固有ドメインをハードコードしない）。
        baseUrl = new URL(req.url).origin;
      }
    } else {
      baseUrl = baseUrl.replace(/\/$/, '');
      // もし既に BASE_PATH が末尾にある場合は削る (二重付与防止)
      if (BASE_PATH && baseUrl.endsWith(BASE_PATH)) {
        baseUrl = baseUrl.slice(0, -BASE_PATH.length);
      }
    }

    // BASE_PATH を明示的に 1 回だけ付与する
    const redirectUri = `${baseUrl}${BASE_PATH}/api/auth/meta/callback`;
    
    const scopes = [
      'instagram_basic',
      'pages_show_list',
      'business_management',
      'instagram_manage_messages',
      'instagram_manage_comments',
      'instagram_content_publish',
      'pages_messaging',
      'pages_read_engagement',
      'pages_manage_metadata',
    ].join(',');

    const state = crypto.randomBytes(32).toString('hex');
    const authUrl = new URL(`https://www.facebook.com/${INSTAGRAM_API_VERSION}/dialog/oauth`);
    authUrl.searchParams.set('client_id', appId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('state', state);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set('meta_oauth_state', state, { httpOnly: true, secure: shouldUseSecureCookies(req), sameSite: 'lax', path: `${BASE_PATH}/api/auth/meta`, maxAge: 600 });
    return response;

  } catch (err) {
    console.error('OAuth Login init error:', err);
    return NextResponse.redirect(new URL(`${BASE_PATH}/accounts?oauth_error=unknown`, req.url));
  }
}
