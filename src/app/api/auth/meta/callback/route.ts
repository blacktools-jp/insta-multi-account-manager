import { NextRequest, NextResponse } from 'next/server';
import { getConfig, loadSystemConfigFromDB } from '@/lib/instagram';
import { INSTAGRAM_API_VERSION, BASE_PATH } from '@/lib/constants';
import { getAuthContext, canManageMembers } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  const stateCookie = req.cookies.get('meta_oauth_state')?.value;
  const stateParam = new URL(req.url).searchParams.get('state');
  if (!auth?.tenantId || !canManageMembers(auth.tenantRole) || !stateCookie || !stateParam || stateCookie !== stateParam) {
    return NextResponse.json({ error: 'OAuth state or authorization invalid' }, { status: 403 });
  }
  await loadSystemConfigFromDB();

  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  const config = getConfig();
  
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
    if (BASE_PATH && baseUrl.endsWith(BASE_PATH)) {
      baseUrl = baseUrl.slice(0, -BASE_PATH.length);
    }
  }

  const errRedirect = (msg: string) =>
    NextResponse.redirect(`${baseUrl}${BASE_PATH}/accounts?oauth_error=${encodeURIComponent(msg)}`);

  if (error) {
    return errRedirect(searchParams.get('error_description') || error);
  }
  if (!code) {
    return errRedirect('no_code_provided');
  }

  try {
    const appId     = (config.META_APP_ID     || process.env.META_APP_ID     || '').replace(/["\r\n]/g, '').trim();
    const appSecret = (config.META_APP_SECRET || process.env.META_APP_SECRET || '').replace(/["\r\n]/g, '').trim();

    const redirectUri = `${baseUrl}${BASE_PATH}/api/auth/meta/callback`;

    if (!appId || !appSecret) {
      console.error('[OAuth:Meta] Missing META_APP_ID or META_APP_SECRET');
      return errRedirect('app_credentials_not_found');
    }

    // 1. Exchange code for Short-Lived Access Token
    const tokenRes = await fetch(`https://graph.facebook.com/${INSTAGRAM_API_VERSION}/oauth/access_token?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${appSecret}&code=${encodeURIComponent(code)}`);
    const tokenData = await tokenRes.json();

    if (tokenData.error) {
      console.error('[OAuth:Meta] Token exchange error:', tokenData.error);
      return errRedirect(tokenData.error.message);
    }

    const shortLivedToken = tokenData.access_token;

    // 2. Exchange Short-Lived for Long-Lived Access Token
    const longLivedRes = await fetch(`https://graph.facebook.com/${INSTAGRAM_API_VERSION}/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${shortLivedToken}`);
    const longLivedData = await longLivedRes.json();

    let finalToken = shortLivedToken;
    if (!longLivedData.error && longLivedData.access_token) {
      finalToken = longLivedData.access_token;
    } else {
      console.warn('[OAuth:Meta] Long Lived Token exchange failed, using short-lived. Error:', longLivedData.error);
    }

    // 3. トークンをCookieに保存し、選択画面へリダイレクト
    const response = NextResponse.redirect(`${baseUrl}${BASE_PATH}/accounts/select`);
    response.cookies.delete('meta_oauth_state');
    response.cookies.set('meta_temp_token', finalToken, {
      path: BASE_PATH || '/',
      maxAge: 3600, 
      httpOnly: true,
      secure: true,
      sameSite: 'lax'
    });

    return response;

  } catch (err: unknown) {
    console.error('[OAuth:Meta] Callback exception:', err);
    return errRedirect('system_error');
  }
}
