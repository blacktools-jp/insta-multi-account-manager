/**
 * テナント設定 API
 * ---------------------------------------------------------------
 * GET  /api/tenant-config?key=<key>  — テナント設定の取得
 * POST /api/tenant-config            — テナント設定の保存 (owner/admin のみ)
 *
 * リクエストボディ (POST):
 *   { key: string, value: boolean | string | number }
 *
 * 現在サポートするキー:
 *   - approval_required: boolean — 投稿承認フローの ON/OFF
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';

/** GET: テナント設定の取得 */
export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');
    if (key && key !== 'approval_required') return NextResponse.json({ success: false, error: '設定キーが許可されていません' }, { status: 400 });

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });
    }

    if (key) {
      // 単一キーの取得
      const { data } = await supabase
        .from('tenant_config')
        .select('value')
        .eq('tenant_id', auth.tenantId)
        .eq('key', key)
        .single();

      return NextResponse.json({ success: true, value: data?.value ?? null });
    }

    // 全設定の取得（シークレットキーは除外）
    const { data, error } = await supabase
      .from('tenant_config')
      .select('key, value')
      .eq('tenant_id', auth.tenantId)
      .in('key', ['approval_required'])
      .eq('is_secret', false);

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') return NextResponse.json({ success: true, data: {} });
      throw error;
    }

    // キー・バリューのオブジェクトに変換
    const config: Record<string, unknown> = {};
    for (const row of data || []) {
      config[row.key] = row.value;
    }

    return NextResponse.json({ success: true, data: config });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

/** POST: テナント設定の保存 */
export async function POST(request: Request) {
  try {
    const auth = authorizeTenantContext(await getAuthContext(request), { management: true });
    if (auth instanceof Response) return auth;
    if (!auth || !auth.tenantId) {
      return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
    }

    // owner/admin のみ設定変更可能
    if (auth.tenantRole !== 'owner' && auth.tenantRole !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'テナント設定の変更は owner / admin のみ可能です' },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { key, value } = body as { key: string; value: unknown };

    if (!key) {
      return NextResponse.json({ success: false, error: 'key が必要です' }, { status: 400 });
    }

    // 許可するキーのホワイトリスト（セキュリティ: 意図しないキーの変更を防止）
    const ALLOWED_KEYS = ['approval_required'];
    if (!ALLOWED_KEYS.includes(key)) {
      return NextResponse.json(
        { success: false, error: `キー "${key}" は変更できません` },
        { status: 400 },
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB setup missing' }, { status: 500 });
    }

    // UPSERT で設定を保存
    const { error } = await supabase
      .from('tenant_config')
      .upsert(
        {
          tenant_id: auth.tenantId,
          key,
          // Supabase の JSONB カラムへ渡すため unknown → Json 互換型として格納
          value: value,
          is_secret: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'tenant_id,key' },
      );

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') return NextResponse.json({ success: false, error: 'テナント設定機能は未適用です' }, { status: 503 });
      throw error;
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
