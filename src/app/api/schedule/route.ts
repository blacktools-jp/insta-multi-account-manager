import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { requireTenantAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * スケジュールルール取得
 * テナントフィルタ必須
 */
export async function GET(request: Request) {
  try {
    const auth = await requireTenantAuth(request);
    if (auth instanceof Response) return auth;

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const placement = searchParams.get('placement');

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    // accountId未指定の場合はテナント内の全ルールを一括取得
    if (!accountId) {
      const { data, error } = await supabase
        .from('schedule_rules')
        .select('*')
        .eq('tenant_id', auth.tenantId);
      if (error) throw error;
      return NextResponse.json({ success: true, data: data || [] });
    }

    const { data: ownedAccount } = await supabase.from('accounts').select('instagram_id')
      .eq('instagram_id', accountId).eq('tenant_id', auth.tenantId).maybeSingle();
    if (!ownedAccount) return NextResponse.json({ success: false, error: '対象アカウントが見つかりません' }, { status: 404 });

    // placement指定あり: 複合キーで検索
    if (placement) {
      const { data, error } = await supabase
        .from('schedule_rules')
        .select('*')
        .eq('account_id', accountId)
        .eq('placement', placement)
        .eq('tenant_id', auth.tenantId)
        .single();

      if (error && error.code !== 'PGRST116') throw error;
      return NextResponse.json({ success: true, data: data || null });
    }

    // placement未指定: そのアカウントの全placement分を配列で返す
    const { data, error } = await supabase
      .from('schedule_rules')
      .select('*')
      .eq('account_id', accountId)
      .eq('tenant_id', auth.tenantId);

    if (error) throw error;

    return NextResponse.json({ success: true, data: data || [] });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}

/**
 * スケジュールルール保存（upsert）
 */
export async function POST(request: Request) {
  try {
    const auth = await requireTenantAuth(request, { write: true });
    if (auth instanceof Response) return auth;

    const body = await request.json();
    const { accountId, placement, ruleType, fixedTimes, dailyPosts, activeHours, enabled } = body;

    if (!accountId) {
      return NextResponse.json({ success: false, error: 'accountId required' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });

    const { data: ownedAccount } = await supabase.from('accounts').select('instagram_id')
      .eq('instagram_id', accountId).eq('tenant_id', auth.tenantId).maybeSingle();
    if (!ownedAccount) return NextResponse.json({ success: false, error: '対象アカウントが見つかりません' }, { status: 404 });

    // 複合キーがテナント横断で一意でも、他テナント行の上書きは拒否する。
    const { data: existing } = await supabase.from('schedule_rules').select('id, tenant_id')
      .eq('account_id', accountId).eq('placement', placement || 'feed').maybeSingle();
    if (existing && existing.tenant_id !== auth.tenantId) {
      return NextResponse.json({ success: false, error: '対象ルールが見つかりません' }, { status: 404 });
    }

    const record = {
      account_id: accountId,
      placement: placement || 'feed',
      rule_type: ruleType || 'fixed',
      fixed_times: fixedTimes || [],
      daily_posts: dailyPosts || '1日3回',
      active_hours: activeHours || '24時間',
      enabled: enabled !== undefined ? enabled : true,
      tenant_id: auth.tenantId,
    };

    const mutation = existing
      ? supabase.from('schedule_rules').update(record).eq('id', existing.id).eq('tenant_id', auth.tenantId)
      : supabase.from('schedule_rules').insert(record);
    const { data, error } = await mutation.select().single();

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
