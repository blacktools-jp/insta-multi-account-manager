/**
 * /api/accounts - アカウント管理 API
 * ---------------------------------------------------------------
 * 全エンドポイントに認証とテナントフィルタを必須化。
 */
import { NextResponse } from 'next/server';
import { getSupabase, getTenantMetaToken } from '@/lib/instagram';
import { getAuthContext, canManageMembers } from '@/lib/auth';
import { INSTAGRAM_API_VERSION } from '@/lib/constants';

/**
 * アカウント一覧取得
 * 🚨 [CRITICAL] 認証必須化 + テナントフィルタ追加（旧: 認証なし・全件返却）
 */
export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json(
        { success: false, error: '認証が必要です' },
        { status: 401 },
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。設定画面からDBを設定してください。' }, { status: 500 });
    }
    const { data, error } = await supabase
      .from('accounts')
      .select('id, instagram_id, username, display_name, avatar_url, followers_count, posts_count, engagement_rate, status, category, token_group_id, token_expires_at, created_at')
      .eq('tenant_id', auth.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // 失敗した投稿の件数をアカウントごとに取得
    // パフォーマンス改善: アカウントごとのN回往復（count head:trueクエリ）を、
    // media_library から account_id 一括取得の1クエリ + JS側での account_id ごとの集計(Map)に変更。
    // 返すJSONの各アカウントの failed_count は不変。
    const accountIds = data.map(a => a.instagram_id);
    const failedMap = new Map<string, number>();
    if (accountIds.length > 0) {
      const { data: failedRows } = await supabase
        .from('media_library')
        .select('account_id')
        .in('account_id', accountIds)
        .eq('tenant_id', auth.tenantId)
        .eq('status', 'failed');

      for (const row of (failedRows || []) as { account_id: string }[]) {
        failedMap.set(row.account_id, (failedMap.get(row.account_id) || 0) + 1);
      }
    }

    const enrichedData = data.map(account => ({
      ...account,
      failed_count: failedMap.get(account.instagram_id) || 0,
    }));

    return NextResponse.json({ success: true, data: enrichedData });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * アカウント連携（新規追加）
 */
export async function POST(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json(
        { success: false, error: '認証が必要です' },
        { status: 401 },
      );
    }

    const { instagramId, tokenGroupId } = await request.json();
    if (!canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: 'owner/admin権限が必要です' }, { status: 403 });
    if (!instagramId) {
      return NextResponse.json({ success: false, error: 'InstagramビジネスアカウントIDを入力してください。' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。' }, { status: 500 });
    }

    if (!tokenGroupId) return NextResponse.json({ success: false, error: 'Meta OAuth連携が必要です。アカウント連携画面から接続してください。' }, { status: 400 });
    const token = await getTenantMetaToken(auth.tenantId, tokenGroupId);
    if (!token) {
      return NextResponse.json({ success: false, error: '指定されたMeta連携が見つかりません。OAuth連携をやり直してください。' }, { status: 400 });
    }

    const { data: existingAccount } = await supabase.from('accounts').select('id, tenant_id').eq('instagram_id', instagramId).maybeSingle();
    if (existingAccount && existingAccount.tenant_id !== auth.tenantId) return NextResponse.json({ success: false, error: 'このInstagramアカウントは別テナントで登録済みです。' }, { status: 409 });

    // Instagram Graph APIからアカウント情報を取得
    const igRes = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${instagramId}?fields=id,username,name,profile_picture_url,followers_count,follows_count,media_count&access_token=${token}`
    );
    const igData = await igRes.json();

    if (igData.error) {
      return NextResponse.json({ success: false, error: `Instagram API エラー: ${igData.error.message}` }, { status: 400 });
    }

    // Supabaseに保存（テナントIDを付与）
    const record = {
      instagram_id: igData.id,
      username: igData.username || null,
      display_name: igData.name || igData.username || instagramId,
      avatar_url: igData.profile_picture_url || null,
      followers_count: igData.followers_count || 0,
      posts_count: igData.media_count || 0,
      engagement_rate: 0,
      status: 'connected',
      category: '未分類',
      token_group_id: tokenGroupId || null,
      tenant_id: auth.tenantId,
    };

    const { data, error } = existingAccount
      ? await supabase.from('accounts').update(record).eq('instagram_id', instagramId).eq('tenant_id', auth.tenantId).select('id, instagram_id, username, display_name, avatar_url, followers_count, posts_count, status, category, token_group_id, tenant_id, created_at').single()
      : await supabase.from('accounts').insert(record).select('id, instagram_id, username, display_name, avatar_url, followers_count, posts_count, status, category, token_group_id, tenant_id, created_at').single();
    if (error) {
      return NextResponse.json({ success: false, error: `DB保存エラー: ${error.message}` }, { status: 500 });
    }

    return NextResponse.json({ success: true, data, message: `@${igData.username || instagramId} を連携しました` });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * アカウント削除
 */
export async function DELETE(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth || !auth.tenantId) {
      return NextResponse.json(
        { success: false, error: '認証が必要です' },
        { status: 401 },
      );
    }
    if (!canManageMembers(auth.tenantRole)) return NextResponse.json({ success: false, error: 'owner/admin権限が必要です' }, { status: 403 });

    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ success: false, error: '削除対象のIDが指定されていません。' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。' }, { status: 500 });
    }

    // テナントフィルタを付与して削除（他テナントのデータ削除を防止）
    const { error } = await supabase
      .from('accounts')
      .delete()
      .eq('id', id)
      .eq('tenant_id', auth.tenantId);
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'アカウントを削除しました' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
