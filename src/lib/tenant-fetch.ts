/**
 * テナント対応 fetch ラッパー
 * ---------------------------------------------------------------
 * 全ての mutating fetch (POST/PUT/PATCH/DELETE) に X-Active-Tenant ヘッダを付与。
 * 409 Conflict レスポンスを受信した場合、ユーザーに通知して画面をリロードする。
 *
 * Cookie から insta_active_tenant を読み取り、ヘッダに付与する。
 * (HttpOnly Cookie のため JavaScript からは読めない → 代わりに
 *  ログイン/テナント切替レスポンスで受け取った tenantId を localStorage に保存)
 */

const TENANT_STORAGE_KEY = 'insta_active_tenant_id';

/** アクティブなテナントIDを保存する */
export function setActiveTenantId(tenantId: string): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
  }
}

/** アクティブなテナントIDを取得する */
export function getActiveTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TENANT_STORAGE_KEY);
}

/** アクティブなテナントIDをクリアする */
export function clearActiveTenantId(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(TENANT_STORAGE_KEY);
  }
}

/**
 * テナント対応の fetch ラッパー。
 * POST/PUT/PATCH/DELETE リクエストに X-Active-Tenant ヘッダを自動付与。
 * 409 Conflict レスポンスで画面リロードを促す。
 */
export async function tenantFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const method = (init?.method || 'GET').toUpperCase();
  const headers = new Headers(init?.headers);

  // Mutating リクエストにテナントヘッダを付与
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const tenantId = getActiveTenantId();
    if (tenantId) {
      headers.set('X-Active-Tenant', tenantId);
    }
  }

  const response = await fetch(input, {
    ...init,
    headers,
  });

  // マルチタブ競合検知: 409 Conflict
  if (response.status === 409) {
    const isConflict = response.headers.get('X-Tenant-Conflict') === 'true';
    if (isConflict) {
      alert('別タブでワークスペースが切り替えられました。画面をリロードします。');
      window.location.reload();
    }
  }

  return response;
}
