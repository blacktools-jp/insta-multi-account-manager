/**
 * インサイト収集API（キュー登録版）
 * POST /api/analytics/collect
 *
 * 全アカウント(または指定アカウント)のインサイト収集ジョブを
 * insight_job_queue テーブルに登録する。
 * 実際の収集処理は cron/route.ts のキュー消化ワーカーが毎分1件ずつ実行する。
 */
import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getConfig, getSupabase, resolveAccountMetaToken } from '@/lib/instagram';
import { authorizeTenantContext, getAuthContext } from '@/lib/auth';
import { collectSingleAccount, logInsightCollection } from '@/lib/instagram-insights';

/** タイミング攻撃に安全なシークレット比較 */
function safeCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const dynamic = 'force-dynamic';
export const maxDuration = 120; // 即時収集モードのため長めに設定

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const targetAccountId = body.accountId as string | undefined;
    const collectDays = typeof body.collectDays === 'number' && body.collectDays > 0 ? body.collectDays : 3;
    const immediate = body.immediate === true;

    const config = getConfig();

    // 認証チェック:
    // - immediate=true（ブラウザからの手動実行）はgetAuthContextで認証
    // - キュー登録モード（cron/外部）は CRON_SECRET による認証を要求
    let requestTenantId: string | null = null;
    if (immediate) {
      const auth = authorizeTenantContext(await getAuthContext(request), { write: true });
      if (auth instanceof Response) return auth;
      requestTenantId = auth.tenantId;
    } else {
      const appSecret = config.CRON_SECRET || process.env.CRON_SECRET;
      const headerSecret = request.headers.get('x-cron-secret') || request.headers.get('x-app-secret') ||
        request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
      const querySecret = new URL(request.url).searchParams.get('secret') || undefined;
      const headerMatch = appSecret && headerSecret ? safeCompare(headerSecret, appSecret) : false;
      const queryMatch = appSecret && querySecret ? safeCompare(querySecret, appSecret) : false;
      if (!appSecret || (!headerMatch && !queryMatch)) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    // 対象アカウント一覧を取得
    let query = supabase.from('accounts').select('instagram_id, token_group_id, tenant_id').eq('status', 'connected');
    if (targetAccountId) {
      query = query.eq('instagram_id', targetAccountId);
    }
    if (requestTenantId) query = query.eq('tenant_id', requestTenantId);
    const { data: accounts, error: accErr } = await query;
    if (accErr) throw accErr;
    if (!accounts || accounts.length === 0) {
      return NextResponse.json({ success: true, message: '対象アカウントなし', queued: 0, skipped: 0 });
    }

    // ── 即時収集モード ──
    if (immediate) {
      // 排他ロック: 同時実行を防止
      try {
        const { data: lockData } = await supabase
          .from('system_kv')
          .select('value')
          .eq('key', 'immediate_collect_lock')
          .single();

        if (lockData?.value) {
          const lockValue = lockData.value as { locked: boolean; started_at?: string };
          if (lockValue.locked) {
            const startedAt = lockValue.started_at ? new Date(lockValue.started_at).getTime() : 0;
            const elapsed = Date.now() - startedAt;
            // 5分以上経過したロックは無視（クラッシュ等で残った場合）
            if (elapsed < 300000) {
              return NextResponse.json({
                success: false,
                error: '別の即時収集が実行中です。完了後に再度お試しください。',
              }, { status: 409 });
            }
          }
        }
      } catch { /* system_kv未作成やロック未存在は無視して続行 */ }

      // ロック取得
      try {
        await supabase.from('system_kv').upsert({
          key: 'immediate_collect_lock',
          value: { locked: true, started_at: new Date().toISOString() },
          updated_at: new Date().toISOString(),
        }, { onConflict: 'key' });
      } catch { /* ロック取得失敗は無視して続行 */ }

      const jstNow = new Date(Date.now() + (9 * 3600000));
      const todayStr = `${jstNow.getFullYear()}-${String(jstNow.getMonth() + 1).padStart(2, '0')}-${String(jstNow.getDate()).padStart(2, '0')}`;

      // パフォーマンス改善: cron の投稿処理と同じ「token_group_id 単位でバケット化 →
      // グループ間 Promise.all・グループ内シリアル」パターンで並列化する。
      // 同一トークン（グループ）内の逐次処理はRate Limit保護のため維持しつつ、
      // 異なるトークングループ間は並列実行して maxDuration=120 超過を防ぐ。
      // 結果配列は account の元の並び順を index で保持するため、挙動（レスポンス内容）は変わらない。
      const results: { accountId: string; status: string; media: number; apiCalls: number; error?: string }[] = new Array(accounts.length);
      const tokenCache = new Map<string, string | null>();

      const collectBuckets = new Map<string, { account: typeof accounts[number]; index: number }[]>();
      accounts.forEach((account, index) => {
        const cacheKey = account.tenant_id
          ? `${account.tenant_id}_${account.token_group_id || 'default'}`
          : `__notenant__${account.token_group_id || 'default'}`;
        if (!collectBuckets.has(cacheKey)) collectBuckets.set(cacheKey, []);
        collectBuckets.get(cacheKey)!.push({ account, index });
      });

      await Promise.all(
        Array.from(collectBuckets.entries()).map(async ([cacheKey, items]) => {
          for (const { account, index } of items) {
            let token: string | null = null;
            if (account.tenant_id) token = await resolveAccountMetaToken(supabase, account.instagram_id, account.tenant_id);

            if (!token) {
              results[index] = { accountId: account.instagram_id, status: 'failed', media: 0, apiCalls: 0, error: 'トークン未設定' };
              continue;
            }
            try {
              const result = await collectSingleAccount(
                account.instagram_id,
                token,
                supabase,
                todayStr,
                collectDays
              );
              results[index] = {
                accountId: account.instagram_id,
                status: result.status,
                media: result.mediaCollected,
                apiCalls: result.apiCalls,
                error: result.error,
              };
            } catch (err: unknown) {
              results[index] = {
                accountId: account.instagram_id,
                status: 'failed',
                media: 0,
                apiCalls: 0,
                error: err instanceof Error ? err.message : 'Unknown error',
              };
            }
          }
        })
      );

      // ロック解除
      try {
        await supabase.from('system_kv').upsert({
          key: 'immediate_collect_lock',
          value: { locked: false, completed_at: new Date().toISOString() },
          updated_at: new Date().toISOString(),
        }, { onConflict: 'key' });
      } catch { /* ロック解除失敗は無視 */ }

      const succeeded = results.filter(r => r.status !== 'failed').length;
      const totalMedia = results.reduce((sum, r) => sum + r.media, 0);
      const totalApi = results.reduce((sum, r) => sum + r.apiCalls, 0);
      const allFailed = succeeded === 0 && results.length > 0;

      // 即時収集のログ記録（手動でもcronと同じログテーブルに残す）
      await logInsightCollection(supabase, 'manual', totalApi, results.length, succeeded);

      return NextResponse.json({
        success: !allFailed,
        immediate: true,
        accounts: results.length,
        succeeded,
        totalMedia,
        totalApiCalls: totalApi,
        results,
        message: allFailed
          ? `全${results.length}件のアカウントで収集に失敗しました: ${results.map(r => r.error).filter(Boolean).join(', ')}`
          : `${succeeded}/${results.length}件のアカウントを即時収集しました（メディア${totalMedia}件, API${totalApi}回）`,
      }, { status: allFailed ? 500 : 200 });
    }

    // ── キュー登録モード（従来通り） ──
    const triggeredBy = request.headers.get('x-triggered-by') || 'manual';
    let queued = 0;
    let skipped = 0;

    // パフォーマンス改善: アカウント毎の逐次select/insertをやめ、
    // (a) 既存pending/processingジョブを1回のクエリでまとめて取得
    // (b) 差分をJSで計算
    // (c) 対象を1回のバルクinsertに、へ書き換える（登録されるジョブの内容・件数は不変）。
    const collectAccountIds = accounts.map(a => a.instagram_id);
    const { data: existingJobs } = await supabase
      .from('insight_job_queue')
      .select('account_id')
      .in('account_id', collectAccountIds)
      .in('status', ['pending', 'processing']);

    const existingJobSet = new Set((existingJobs || []).map((j: { account_id: string }) => j.account_id));
    const toInsert = accounts.filter(a => !existingJobSet.has(a.instagram_id));
    skipped += accounts.length - toInsert.length;

    if (toInsert.length > 0) {
      const rows = toInsert.map(account => ({
        account_id: account.instagram_id,
        token_group_id: account.token_group_id || null,
        tenant_id: account.tenant_id || null,
        triggered_by: triggeredBy,
        priority: triggeredBy === 'manual' ? 1 : 0,
        collect_days: collectDays,
      }));

      const { error: bulkInsertErr } = await supabase.from('insight_job_queue').insert(rows);

      if (!bulkInsertErr) {
        queued += toInsert.length;
      } else if (bulkInsertErr.code === '23505') {
        // 稀な競合（select後のレースで別プロセスが同一アカウントのジョブを登録）発生時のみ、
        // 従来通り1件ずつinsertして重複分だけをskip扱いにフォールバックする（挙動不変を保証）。
        for (const account of toInsert) {
          const { error: insertErr } = await supabase.from('insight_job_queue').insert({
            account_id: account.instagram_id,
            token_group_id: account.token_group_id || null,
            tenant_id: account.tenant_id || null,
            triggered_by: triggeredBy,
            priority: triggeredBy === 'manual' ? 1 : 0,
            collect_days: collectDays,
          });

          if (insertErr) {
            // 部分UNIQUEインデックスによる重複エラーの場合はスキップ扱い
            if (insertErr.code === '23505') {
              skipped++;
            } else {
              console.error(`[analytics/collect] キュー登録エラー (${account.instagram_id}):`, insertErr.message);
            }
          } else {
            queued++;
          }
        }
      } else {
        console.error('[analytics/collect] キュー一括登録エラー:', bulkInsertErr.message);
      }
    }

    return NextResponse.json({
      success: true,
      queued,
      skipped,
      total: accounts.length,
      collectDays,
      message: `${queued}件のジョブをキューに登録しました（${skipped}件は既に実行待ち）`,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[analytics/collect] Error:', errorMsg);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
