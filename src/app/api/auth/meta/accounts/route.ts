import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { INSTAGRAM_API_VERSION, DEFAULT_TENANT_ID } from '@/lib/constants';
import { getSupabase, loadSystemConfigFromDB } from '@/lib/instagram';
import { getAuthContext, canManageMembers } from '@/lib/auth';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth?.tenantId || !canManageMembers(auth.tenantRole)) return NextResponse.json({ error: { message: '権限がありません' } }, { status: auth ? 403 : 401 });
    await loadSystemConfigFromDB();

    const cookieStore = await cookies();
    const tempToken = cookieStore.get('meta_temp_token')?.value;

    if (!tempToken) {
      return NextResponse.json(
        { error: { message: '認証トークンが見つかりません。もう一度やり直してください。' } },
        { status: 401 },
      );
    }

    const res = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/me/accounts?fields=instagram_business_account{id,username,name,profile_picture_url},name`,
      { headers: { Authorization: `Bearer ${tempToken}` } },
    );
    const data = await res.json();

    if (data.error) {
      return NextResponse.json(data);
    }

    // Supabaseで登録済みinstagram_idを一括照合
    const igIds: string[] = [];
    if (data.data && Array.isArray(data.data)) {
      for (const page of data.data as Record<string, unknown>[]) {
        if (page.instagram_business_account) {
          const ig = page.instagram_business_account as Record<string, string>;
          if (ig.id) igIds.push(ig.id);
        }
      }
    }

    const registeredIds = new Set<string>();
    const supabase = getSupabase();
    if (supabase && igIds.length > 0) {
      const { data: existing, error: dbErr } = await supabase
        .from('accounts')
        .select('instagram_id')
        .in('instagram_id', igIds)
        .eq('tenant_id', auth.tenantId);
      if (dbErr) {
        console.error('[API:MetaAccounts] DB照合エラー (Supabase):', dbErr.message);
      }
      if (existing) {
        for (const row of existing as { instagram_id: string }[]) {
          registeredIds.add(row.instagram_id);
        }
      }
    }

    // 各ページに registered フラグを付与して返す
    if (data.data && Array.isArray(data.data)) {
      data.data = (data.data as Record<string, unknown>[]).map((page) => {
        if (page.instagram_business_account) {
          const ig = page.instagram_business_account as Record<string, string>;
          return { ...page, registered: registeredIds.has(ig.id) };
        }
        return page;
      });
    }

    return NextResponse.json(data);
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const source = errMsg.includes('fetch') || errMsg.includes('network')
      ? 'Meta API通信'
      : errMsg.includes('Postgrest') || errMsg.includes('supabase') || errMsg.includes('relation')
        ? 'Supabase/DB'
        : '不明';
    console.error(`[API:MetaAccounts] ${source}エラー:`, errMsg);
    return NextResponse.json({ error: { message: `内部サーバーエラー (${source})` } }, { status: 500 });
  }
}
