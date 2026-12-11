/**
 * P2-4: 外部 API 認証の共通ヘルパー
 * ---------------------------------------------------------------
 * /api/library, /api/library/upload*, 等の外部ワーカー向けエンドポイントで
 * 共通して使う認証関数。X-API-KEY またはログインセッションのいずれかを要求する。
 *
 * 認証に成功した場合、verified された account_id + tenant_id + role を返す。
 * これにより後段のクエリで tenant 境界を積める (例: RLS 運用時に tenant_id
 * をクエリ条件に強制挿入)。
 *
 * 従来の各ルート個別実装と等価だが、返り値に tenant_id が増える。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'crypto';
import { getAuthContext } from '@/lib/auth';

export interface ApiAuthResult {
  success: true;
  /** API Key / セッションで検証済みのアカウント ID */
  verifiedAccountId: string;
  /** accounts.tenant_id (未設定の場合 null) */
  tenantId: string | null;
  /** セッション認証だった場合のロール */
  role: 'api_key' | 'session';
}

export interface ApiAuthError {
  success: false;
  error: string;
  status: number;
}

export async function authenticateApiRequest(
  request: Request,
  selectedAccountId: string,
  supabase: SupabaseClient,
  options: { write?: boolean } = {},
): Promise<ApiAuthResult | ApiAuthError> {
  const apiKey = request.headers.get('X-API-KEY');

  // 1. X-API-KEY が提示されている場合はそれを優先検証
  if (apiKey) {
    const digest = `sha256:${createHash('sha256').update(apiKey).digest('hex')}`;
    const { data: hashedAccount, error: hashedErr } = await supabase
      .from('accounts')
      .select('instagram_id, tenant_id')
      .eq('webhook_api_key', digest)
      .single();

    let authAccount = hashedAccount;
    let authErr = hashedErr;
    if (!authAccount) {
      const legacy = await supabase.from('accounts')
        .select('instagram_id, tenant_id')
        .eq('webhook_api_key', apiKey)
        .single();
      authAccount = legacy.data;
      authErr = legacy.error;
      if (authAccount) {
        // 認証を成功させたまま遅延移行する。書き込み失敗は旧キーを維持する。
        try {
          await supabase.from('accounts').update({ webhook_api_key: digest })
            .eq('instagram_id', authAccount.instagram_id)
            .eq('webhook_api_key', apiKey);
        } catch { /* best effort */ }
      }
    }

    if (authErr || !authAccount || authAccount.instagram_id !== selectedAccountId || !authAccount.tenant_id) {
      return {
        success: false,
        error: 'Invalid API Key or Account ID mismatch.',
        status: 401,
      };
    }
    return {
      success: true,
      verifiedAccountId: authAccount.instagram_id,
      tenantId: authAccount.tenant_id || null,
      role: 'api_key',
    };
  }

  // 2. ログインセッション (P2-3) が付いている場合は accounts.tenant_id と
  //    ユーザー所属テナントが一致するかで検証
  const auth = await getAuthContext(request);
  if (auth) {
    if (options.write && auth.tenantRole === 'viewer') {
      return { success: false, error: 'viewer権限では変更できません', status: 403 };
    }
    const { data: account } = await supabase
      .from('accounts')
      .select('instagram_id, tenant_id')
      .eq('instagram_id', selectedAccountId)
      .single();

    if (!account) {
      return { success: false, error: 'Account not found.', status: 404 };
    }
    if (!auth.tenantId || !account.tenant_id) {
      return { success: false, error: 'Tenant membership required.', status: 403 };
    }
    if (auth.tenantId !== account.tenant_id) {
      return { success: false, error: 'Tenant mismatch.', status: 403 };
    }
    return {
      success: true,
      verifiedAccountId: account.instagram_id,
      tenantId: account.tenant_id,
      role: 'session',
    };
  }

  return {
    success: false,
    error: 'X-API-KEY header is required for authentication.',
    status: 401,
  };
}
