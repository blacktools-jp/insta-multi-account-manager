/**
 * Threads 投稿用資格情報の登録・確認 API（CLI 向け）
 *
 * PUT  : threads_user_id + access_token を暗号化して accounts に保存
 * GET  : 登録有無のみ返す（トークン本体は返さない）
 *
 * 認証: X-API-KEY（accountId と一致必須）またはセッション
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { authenticateApiRequest } from '@/lib/api-auth';
import { encryptToken, isEncryptionConfigured } from '@/lib/crypto';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    if (!accountId) {
      return NextResponse.json(
        { success: false, error: 'accountId は必須です。' },
        { status: 400 },
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。' }, { status: 500 });
    }

    const auth = await authenticateApiRequest(request, accountId, supabase);
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const { data, error } = await supabase
      .from('accounts')
      .select('threads_user_id, threads_access_token_encrypted')
      .eq('instagram_id', accountId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ success: false, error: 'Account not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      configured: Boolean(data.threads_user_id && data.threads_access_token_encrypted),
      threadsUserId: data.threads_user_id || null,
      // トークンは絶対に返さない
      hasAccessToken: Boolean(data.threads_access_token_encrypted),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const accountId = body.accountId as string | undefined;
    const threadsUserId = (body.threadsUserId as string | undefined)?.trim();
    const accessToken = (body.accessToken as string | undefined)?.trim();

    if (!accountId) {
      return NextResponse.json(
        { success: false, error: 'accountId は必須です。' },
        { status: 400 },
      );
    }
    if (!threadsUserId || !accessToken) {
      return NextResponse.json(
        { success: false, error: 'threadsUserId と accessToken は必須です。' },
        { status: 400 },
      );
    }

    if (!isEncryptionConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error:
            'CONFIG_ENCRYPTION_KEY が未設定のためトークンを保存できません。サーバー環境変数を設定してください。',
        },
        { status: 500 },
      );
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase未設定です。' }, { status: 500 });
    }

    const auth = await authenticateApiRequest(request, accountId, supabase, { write: true });
    if (!auth.success) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    let encrypted: string;
    try {
      encrypted = encryptToken(accessToken);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return NextResponse.json(
        { success: false, error: `トークン暗号化に失敗しました: ${msg}` },
        { status: 500 },
      );
    }

    const { data, error } = await supabase
      .from('accounts')
      .update({
        threads_user_id: threadsUserId,
        threads_access_token_encrypted: encrypted,
      })
      .eq('instagram_id', accountId)
      .select('instagram_id, threads_user_id')
      .maybeSingle();

    if (error) {
      // カラム未マイグレーション時のヒント
      if (/threads_user_id|threads_access_token/i.test(error.message)) {
        return NextResponse.json(
          {
            success: false,
            error:
              'DB に Threads 用カラムがありません。migrations/034_accounts_threads_columns.sql を Supabase で実行してください。',
          },
          { status: 500 },
        );
      }
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ success: false, error: 'Account not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      threadsUserId: data.threads_user_id,
      message: 'Threads 資格情報を保存しました。',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
