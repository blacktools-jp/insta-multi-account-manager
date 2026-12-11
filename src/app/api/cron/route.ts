import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getConfig, getSupabase, resolveAccountMetaToken, publishMedia, publishCarousel, checkPublishRateLimit, postFirstComment } from '@/lib/instagram';
import { collectSingleAccount, logInsightCollection } from '@/lib/instagram-insights';
import { processDmReplyQueue } from '@/lib/dm-reply-queue';
import { fetchCompetitorData } from '@/lib/instagram-discovery';
import { generateReport, previousWeekBounds, previousMonthBounds } from '@/lib/report-generator';
import { extractHashtags } from '@/lib/stats-utils';
import { runRulesIndependently } from '@/lib/cron-utils';

export const dynamic = 'force-dynamic';
export const maxDuration = 180; // 動画ポーリング最大150秒 + マージン (P1-1)

/** 1アカウントあたりの推定最大APIコール数: info(1) + insights(1) + media_list(1) + media_insights(50×2) = 103 */
const ESTIMATED_API_CALLS_PER_ACCOUNT = 103;
/** トークンあたりの1時間Rate Limit安全閾値（Instagram上限200の90%） */
const RATE_LIMIT_THRESHOLD_PER_HOUR = 180;
/** 1tick あたりに消化するインサイト収集ジョブ数 (P1-1)
 * 旧: 1。500アカウントの完走に8.3時間要していた。
 * 新: 5 に引き上げ → 100分で完走。トークン単位Rate Limit (180/h) 保護は維持。 */
const INSIGHT_BATCH_PER_TICK = 5;

/**
 * GET: cronジョブエンドポイント
 * サーバーのcrontabから毎分叩く:
 *   curl -s "http://localhost:3000/insta-manager/api/cron?secret=<CRON_SECRET>"
 * 現在時刻とスケジュールルールを照合し、該当アカウントのキュー先頭を投稿する
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const config = getConfig();

    // CRON_SECRET による /api/cron の保護。
    // secret はクエリパラメータ ?secret= または Authorization: Bearer <secret> で渡す。
    // - 設定済み: 一致を必須とする。
    // - 未設定 かつ 本番(NODE_ENV=production): 誰でも叩ける無認証公開を防ぐため 401 で拒否する。
    //   （本番では .env に CRON_SECRET を設定し、crontab の URL に ?secret=<CRON_SECRET> を付与すること）
    // - 未設定 かつ 非本番(開発/テスト): 従来通り素通し（ローカル開発の利便性を維持）。
    const expectedSecret = config.CRON_SECRET || process.env.CRON_SECRET;
    if (expectedSecret) {
      const querySecret = url.searchParams.get('secret');
      const authHeader = request.headers?.get('authorization') || '';
      const bearerSecret = /^Bearer\s+/i.test(authHeader) ? authHeader.replace(/^Bearer\s+/i, '') : null;
      const headerSecret = request.headers?.get('x-cron-secret') || bearerSecret;
      const providedSecret = headerSecret || querySecret;
      const left = Buffer.from(providedSecret || '', 'utf8');
      const right = Buffer.from(expectedSecret, 'utf8');
      if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
        return NextResponse.json({ success: false, error: '認証が必要です' }, { status: 401 });
      }
    } else {
      console.error('[cron] CRON_SECRET が未設定です。本番では /api/cron を保護するため CRON_SECRET の設定が必須です。');
      return NextResponse.json({ success: false, error: 'CRON_SECRET is not configured' }, { status: 401 });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'DB未設定' }, { status: 500 });
    }

    // ハートビート記録: cron が実際に発火していることを証明する
    // system_kv テーブルが未作成でも投稿処理に影響しないよう try/catch で囲む
    try {
      await supabase.from('system_kv').upsert({
        key: 'cron_last_run',
        value: { time: new Date().toISOString(), status: 'started' },
        updated_at: new Date().toISOString(),
      }, { onConflict: 'key' });
    } catch { /* ハートビート失敗は無視 */ }

    // ─── トークン期限スキャン（1日1回）───
    // system_kv の key='last_token_expiry_scan' に保存した日付と今日を比較し、
    // 同日なら処理をスキップする。期限切れ・7日以内のアカウントを検出したら
    // system_kv の key='token_expiry_alerts' に結果を保存し、console.warn で記録する。
    const tokenExpiryScan: { skipped: boolean; expired: number; expiringSoon: number; accounts: { username: string; instagram_id: string; daysLeft: number }[] } = {
      skipped: true,
      expired: 0,
      expiringSoon: 0,
      accounts: [],
    };
    try {
      // JST の今日の日付文字列（例: "2026-06-13"）を取得するため、UTC+9 で計算
      const scanNow = new Date();
      const scanUtcBase = scanNow.getTime() + (scanNow.getTimezoneOffset() * 60000);
      const scanJst = new Date(scanUtcBase + (9 * 3600000));
      const scanTodayStr = `${scanJst.getFullYear()}-${String(scanJst.getMonth() + 1).padStart(2, '0')}-${String(scanJst.getDate()).padStart(2, '0')}`;

      // 前回スキャン日を確認
      const { data: kvData } = await supabase
        .from('system_kv')
        .select('value')
        .eq('key', 'last_token_expiry_scan')
        .maybeSingle();

      const lastScanDate = kvData?.value?.date as string | undefined;

      if (lastScanDate === scanTodayStr) {
        // 同日スキャン済みのためスキップ
        tokenExpiryScan.skipped = true;
      } else {
        tokenExpiryScan.skipped = false;

        // 全アカウントの token_expires_at を取得
        const { data: allAccounts } = await supabase
          .from('accounts')
          .select('instagram_id, username, display_name, token_expires_at');

        const nowMs = Date.now();
        const alertAccounts: { username: string; instagram_id: string; daysLeft: number }[] = [];
        let expiredCount = 0;
        let expiringSoonCount = 0;

        for (const acc of (allAccounts || [])) {
          if (!acc.token_expires_at) continue;
          const diffDays = Math.floor((new Date(acc.token_expires_at).getTime() - nowMs) / (1000 * 60 * 60 * 24));
          if (diffDays < 0) {
            expiredCount++;
            alertAccounts.push({ username: acc.username || acc.instagram_id, instagram_id: acc.instagram_id, daysLeft: diffDays });
          } else if (diffDays <= 7) {
            expiringSoonCount++;
            alertAccounts.push({ username: acc.username || acc.instagram_id, instagram_id: acc.instagram_id, daysLeft: diffDays });
          }
        }

        tokenExpiryScan.expired = expiredCount;
        tokenExpiryScan.expiringSoon = expiringSoonCount;
        tokenExpiryScan.accounts = alertAccounts;

        // 期限切れ・間近のアカウントが存在する場合はログ出力と system_kv への保存
        if (expiredCount > 0 || expiringSoonCount > 0) {
          const expiredNames = alertAccounts.filter(a => a.daysLeft < 0).map(a => `@${a.username}`).join(', ');
          const soonNames = alertAccounts.filter(a => a.daysLeft >= 0).map(a => `@${a.username}(残${a.daysLeft}日)`).join(', ');
          console.warn(`[cron] トークン期限アラート: 期限切れ=${expiredCount}件[${expiredNames}], 期限間近=${expiringSoonCount}件[${soonNames}]`);

          await supabase.from('system_kv').upsert({
            key: 'token_expiry_alerts',
            value: {
              scanned_at: new Date().toISOString(),
              expired: expiredCount,
              expiring_soon: expiringSoonCount,
              accounts: alertAccounts,
            },
            updated_at: new Date().toISOString(),
          }, { onConflict: 'key' });
        } else {
          console.log('[cron] トークン期限スキャン: 期限切れ・間近のアカウントなし');
        }

        // スキャン完了日を記録
        await supabase.from('system_kv').upsert({
          key: 'last_token_expiry_scan',
          value: { date: scanTodayStr, scanned_at: new Date().toISOString() },
          updated_at: new Date().toISOString(),
        }, { onConflict: 'key' });
      }
    } catch (tokenScanErr) {
      console.error('[cron] トークン期限スキャンエラー:', tokenScanErr);
    }

    // 確実な JST 時刻計算（インサイト処理・投稿処理の両方で使用するため先に計算）
    const now = new Date();
    const utcBase = now.getTime() + (now.getTimezoneOffset() * 60000);
    const jstNow = new Date(utcBase + (9 * 3600000));
    const year = jstNow.getFullYear();
    const month = String(jstNow.getMonth() + 1).padStart(2, '0');
    const day = String(jstNow.getDate()).padStart(2, '0');
    const hour = jstNow.getHours();
    const hourStr = String(hour).padStart(2, '0');
    const minuteStr = String(jstNow.getMinutes()).padStart(2, '0');

    const currentTime = `${hourStr}:${minuteStr}`;
    const todayStart = new Date(`${year}-${month}-${day}T00:00:00+09:00`).toISOString();

    // ─── インサイト自動収集設定を config から読み取り（デフォルト: ON, 03:00 JST） ───
    const insightEnabled = (config.INSIGHT_AUTO_COLLECT_ENABLED ?? 'true') !== 'false';
    const insightHour = config.INSIGHT_COLLECT_HOUR_JST || '03';
    const insightMinute = config.INSIGHT_COLLECT_MINUTE_JST || '00';

    // ─── 日次インサイト収集キュー登録 ───
    // ※ schedule_rules の有無に関わらず実行する（早期リターンの前に配置）
    if (insightEnabled && hourStr === insightHour && minuteStr === insightMinute) {
      try {
        const { data: accounts, error: accErr } = await supabase
          .from('accounts')
          .select('instagram_id, token_group_id, tenant_id')
          .eq('status', 'connected');

        if (accErr) throw accErr;

        let queued = 0;
        let skipped = 0;
        if (accounts && accounts.length > 0) {
          // パフォーマンス改善: アカウント毎の逐次select/insertをやめ、
          // (a) 既存pending/processingジョブを1回のクエリでまとめて取得
          // (b) 差分をJSで計算
          // (c) 対象を1回のバルクinsertに、へ書き換える（登録されるジョブの内容・件数は不変）。
          const accountIds = accounts.map(a => a.instagram_id);
          const { data: existingJobs } = await supabase
            .from('insight_job_queue')
            .select('account_id')
            .in('account_id', accountIds)
            .in('status', ['pending', 'processing']);

          const existingSet = new Set((existingJobs || []).map((j: { account_id: string }) => j.account_id));
          const toInsert = accounts.filter(a => !existingSet.has(a.instagram_id));
          skipped += accounts.length - toInsert.length;

          if (toInsert.length > 0) {
            const rows = toInsert.map(account => ({
              account_id: account.instagram_id,
              token_group_id: account.token_group_id || null,
              tenant_id: account.tenant_id || null,
              triggered_by: 'cron',
              priority: 0,
              collect_days: 3,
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
                  triggered_by: 'cron',
                  priority: 0,
                  collect_days: 3,
                });

                if (!insertErr) {
                  queued++;
                } else if (insertErr.code === '23505') {
                  skipped++;
                } else {
                  console.error(`[cron] キュー登録エラー (${account.instagram_id}):`, insertErr.message);
                }
              }
            } else {
              console.error('[cron] キュー一括登録エラー:', bulkInsertErr.message);
            }
          }
        }
        console.log(`[cron] 日次インサイト収集キュー登録完了 (${insightHour}:${insightMinute} JST) - 登録:${queued}件, スキップ:${skipped}件`);
      } catch (insightErr) {
        console.error('[cron] インサイト収集キュー登録失敗:', insightErr);
      }
    }

    // ─── インサイト収集キュー消化ワーカー (毎分実行) ───
    // 1回のCRON実行で最大 INSIGHT_BATCH_PER_TICK 件を処理する (P1-1)
    // トークン単位のRate Limit保護: 直近1時間で同一トークンの消費が180回を超えないようにする
    // ※ schedule_rules の有無に関わらず実行する
    let insightJobProcessed = 0;
    try {
      // pendingジョブを優先度順に取得（手動=1を優先、古いものから）
      const { data: pendingJobs } = await supabase
        .from('insight_job_queue')
        .select('*')
        .eq('status', 'pending')
        .order('priority', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(Math.max(INSIGHT_BATCH_PER_TICK * 4, 20));

      if (pendingJobs && pendingJobs.length > 0) {
        const oneHourAgo = new Date(Date.now() - 3600000).toISOString();

        for (const nextJob of pendingJobs) {
          if (insightJobProcessed >= INSIGHT_BATCH_PER_TICK) break;
          // トークングループ単位のRate Limit確認
          if (nextJob.token_group_id) {
            const { data: recentJobs } = await supabase
              .from('insight_job_queue')
              .select('api_calls_used')
              .eq('token_group_id', nextJob.token_group_id)
              .eq('status', 'completed')
              .gte('completed_at', oneHourAgo);

            const totalUsed = (recentJobs || []).reduce((sum: number, j: { api_calls_used: number | null }) => sum + (j.api_calls_used || 0), 0);

            if (totalUsed + ESTIMATED_API_CALLS_PER_ACCOUNT > RATE_LIMIT_THRESHOLD_PER_HOUR) {
              console.log(`[cron] Rate Limit保護: token_group=${nextJob.token_group_id} 直近1時間で${totalUsed}回消費済み。スキップ。`);
              continue;
            }
          }

          // 楽観的ロック: status=pending のジョブのみ processing に更新
          const { data: lockData, error: lockErr } = await supabase
            .from('insight_job_queue')
            .update({ status: 'processing', started_at: new Date().toISOString() })
            .eq('id', nextJob.id)
            .eq('status', 'pending')
            .select();

          if (lockErr || !lockData || lockData.length === 0) {
            continue; // 他のCRONが先に取得済み
          }

          // トークン取得
          // token は対象アカウント専用の保存値からのみ解決する。
          const jobToken = nextJob.tenant_id ? await resolveAccountMetaToken(supabase, nextJob.account_id, nextJob.tenant_id) : null;
          if (!jobToken) {
            await supabase.from('insight_job_queue').update({
              status: 'failed',
              completed_at: new Date().toISOString(),
              error_message: 'トークン未設定',
            }).eq('id', nextJob.id);
            insightJobProcessed++;
            continue;
          }

          // JST 今日の日付（UTC+9 固定オフセット: サーバーTZに依存しない）
          const todayStrForJob = `${year}-${month}-${day}`;

          try {
            const result = await collectSingleAccount(
              nextJob.account_id,
              jobToken,
              supabase,
              todayStrForJob,
              nextJob.collect_days || 3
            );

            await supabase.from('insight_job_queue').update({
              status: result.status === 'failed' ? 'failed' : 'completed',
              completed_at: new Date().toISOString(),
              api_calls_used: result.apiCalls,
              error_message: result.error || null,
            }).eq('id', nextJob.id);

            // APIリクエストログをDBに保存（共通関数）
            await logInsightCollection(supabase, nextJob.triggered_by, result.apiCalls, 1, result.status !== 'failed' ? 1 : 0);

            console.log(`[cron] インサイト収集完了: ${nextJob.account_id} (${result.status}, API ${result.apiCalls}回, メディア ${result.mediaCollected}件)`);
          } catch (err) {
            await supabase.from('insight_job_queue').update({
              status: 'failed',
              completed_at: new Date().toISOString(),
              error_message: err instanceof Error ? err.message : 'Unknown error',
            }).eq('id', nextJob.id);
            console.error(`[cron] インサイト収集失敗: ${nextJob.account_id}:`, err);
          }

          insightJobProcessed++;
        }
      }
    } catch (queueErr) {
      console.error('[cron] キュー消化エラー:', queueErr);
    }

    // ─── DM 自動返信キュー消化ワーカー (毎分実行) ───
    // pending かつ scheduled_at<=now() のジョブを最大 DM_BATCH_PER_TICK 件処理する。
    // 個別失敗は dm-reply-queue 側で failed/retry に落ちる。例外は投げないので try/catch は保険。
    let dmStats = { processed: 0, sent: 0, failed: 0, skipped: 0 };
    try {
      dmStats = await processDmReplyQueue(supabase, config);
      if (dmStats.processed > 0) {
        console.log(`[cron] DMキュー消化: processed=${dmStats.processed} sent=${dmStats.sent} failed=${dmStats.failed} skipped=${dmStats.skipped}`);
      }
    } catch (dmErr) {
      console.error('[cron] DMキュー消化エラー:', dmErr);
    }

    // ─── 競合スナップショット収集 (毎日 JST 03:30) ───
    // competitor_accounts から全件を token_group でバケット化し、1 分 tick ごとに 1 グループずつ
    // 処理する。1 アカウントあたり Discovery API 1 コール。Rate Limit 保護は token_group 単位で
    // 直近 1 時間のコール数を api_request_log から算出する。
    const competitorStats = { processed: 0, succeeded: 0, failed: 0, skipped: 0 };
    if (hourStr === '03' && minuteStr === '30') {
      try {
        const snapshotDate = `${year}-${month}-${day}`;
        const { data: comps } = await supabase
          .from('competitor_accounts')
          .select('id, account_id, competitor_username, tenant_id');

        if (comps && comps.length > 0) {
          // アカウントIDごとに token_group_id を解決
          const ownerAccountIds = Array.from(new Set((comps as Array<{ account_id: string }>).map(c => c.account_id)));
          const { data: ownerAccounts } = await supabase
            .from('accounts')
        .select('instagram_id, token_group_id, tenant_id')
            .in('instagram_id', ownerAccountIds);
          const tokenGroupMap = new Map<string, string | null>();
          for (const a of (ownerAccounts || [])) {
            tokenGroupMap.set(a.instagram_id, a.token_group_id || null);
          }

          // token_group ごとの Rate Limit 消費量（直近 1 時間）
          const oneHourAgoIso = new Date(Date.now() - 3600000).toISOString();
          const groupUsage = new Map<string, number>();

          // パフォーマンス改善: token_group_id (usageKey) 単位でバケット化し、
          // グループ間は Promise.all で並列化、グループ内は従来通りシリアル処理する。
          // groupUsage のRate Limitキャッシュ・カウントアップ・処理内容はグループ内シリアルのため従来通り維持される。
          type CompetitorRow = { id: string; account_id: string; competitor_username: string; tenant_id: string | null };
          const compBuckets = new Map<string, CompetitorRow[]>();
          for (const comp of comps as CompetitorRow[]) {
            const tokenGroupId = tokenGroupMap.get(comp.account_id) || null;
            const usageKey = tokenGroupId || '__default__';
            if (!compBuckets.has(usageKey)) compBuckets.set(usageKey, []);
            compBuckets.get(usageKey)!.push(comp);
          }

          await Promise.all(
            Array.from(compBuckets.entries()).map(async ([usageKey, bucketComps]) => {
              const tokenGroupId = usageKey === '__default__' ? null : usageKey;

              for (const comp of bucketComps) {
                const current = groupUsage.get(usageKey);
                let used = current;
                if (used === undefined) {
                  const { data: logs } = await supabase
                    .from('api_request_log')
                    .select('request_count')
                    .eq('token_group_id', tokenGroupId)
                    .gte('created_at', oneHourAgoIso);
                  used = (logs || []).reduce((s: number, r: { request_count: number | null }) => s + (r.request_count || 0), 0);
                  groupUsage.set(usageKey, used);
                }
                if (used + 1 > RATE_LIMIT_THRESHOLD_PER_HOUR) {
                  competitorStats.skipped++;
                  continue;
                }

                const token = comp.tenant_id
                  ? await resolveAccountMetaToken(supabase, comp.account_id, comp.tenant_id)
                  : null;
                if (!token) {
                  competitorStats.skipped++;
                  continue;
                }

                const cd = await fetchCompetitorData(comp.account_id, comp.competitor_username, token);
                competitorStats.processed++;
                groupUsage.set(usageKey, used + 1);

                // api_request_log へ 1 コール記録（Rate Limit 計測のため）
                try {
                  await supabase.from('api_request_log').insert({
                    token_group_id: tokenGroupId,
                    request_count: 1,
                    accounts_processed: 1,
                    accounts_succeeded: cd ? 1 : 0,
                    triggered_by: 'cron-competitor',
                  });
                } catch { /* ログは Rate Limit 計測用。失敗は致命でない */ }

                if (!cd) { competitorStats.failed++; continue; }

                const mediaSample = cd.media.slice(0, 30).map(m => ({
                  type: m.mediaType,
                  timestamp: m.timestamp,
                  likes: m.likeCount,
                  comments: m.commentsCount,
                  hashtags: extractHashtags(m.caption),
                }));
                const avgLikes = cd.media.length
                  ? parseFloat((cd.media.reduce((s, m) => s + m.likeCount, 0) / cd.media.length).toFixed(1))
                  : 0;
                const avgComments = cd.media.length
                  ? parseFloat((cd.media.reduce((s, m) => s + m.commentsCount, 0) / cd.media.length).toFixed(1))
                  : 0;

                const { error: upErr } = await supabase
                  .from('competitor_snapshots')
                  .upsert({
                    competitor_id: comp.id,
                    snapshot_date: snapshotDate,
                    followers_count: cd.followersCount,
                    media_count: cd.mediaCount,
                    avg_likes: avgLikes,
                    avg_comments: avgComments,
                    media_sample: mediaSample,
                  }, { onConflict: 'competitor_id,snapshot_date' });

                if (upErr) competitorStats.failed++;
                else competitorStats.succeeded++;
              }
            })
          );
          console.log(`[cron] 競合スナップショット: processed=${competitorStats.processed} ok=${competitorStats.succeeded} failed=${competitorStats.failed} skipped=${competitorStats.skipped}`);
        }
      } catch (csErr) {
        console.error('[cron] 競合スナップショット収集エラー:', csErr);
      }
    }

    // ─── 週次レポート生成 (毎週月曜 JST 04:00) ───
    // 先週(月〜日)を集計対象とし、全アカウント集計 (account_id=NULL) で 1 レポート生成する。
    let weeklyReportStats = { generated: false, id: '', status: '' as string };
    if (jstNow.getDay() === 1 && hourStr === '04' && minuteStr === '00') {
      try {
        const { start, end } = previousWeekBounds(jstNow);
        const result = await generateReport(supabase, {
          accountId: null,
          reportType: 'weekly',
          periodStart: start,
          periodEnd: end,
        });
        weeklyReportStats = { generated: true, id: result.id, status: result.status };
        console.log(`[cron] 週次レポート生成: ${start} 〜 ${end} status=${result.status}`);
      } catch (wrErr) {
        console.error('[cron] 週次レポート生成エラー:', wrErr);
      }
    }

    // ─── 月次レポート生成 (毎月1日 JST 04:00) ───
    let monthlyReportStats = { generated: false, id: '', status: '' as string };
    if (jstNow.getDate() === 1 && hourStr === '04' && minuteStr === '00') {
      try {
        const { start, end } = previousMonthBounds(jstNow);
        const result = await generateReport(supabase, {
          accountId: null,
          reportType: 'monthly',
          periodStart: start,
          periodEnd: end,
        });
        monthlyReportStats = { generated: true, id: result.id, status: result.status };
        console.log(`[cron] 月次レポート生成: ${start} 〜 ${end} status=${result.status}`);
      } catch (mrErr) {
        console.error('[cron] 月次レポート生成エラー:', mrErr);
      }
    }

    // 有効なスケジュールルールを全取得（PRESET_/MASTER_ テンプレートは除外）
    // placement カラムで投稿先を判定するため、仮想IDハック不要
    const { data: rules, error: rulesErr } = await supabase
      .from('schedule_rules')
      .select('*')
      .eq('enabled', true)
      .not('account_id', 'like', 'PRESET_%')
      .not('account_id', 'like', 'MASTER_%');

    if (rulesErr) throw rulesErr;
    if (!rules || rules.length === 0) {
      try {
        await supabase.from('system_kv').upsert({
          key: 'cron_last_run',
          value: { time: new Date().toISOString(), status: 'completed', posted: 0, rules_checked: 0, insight_job_processed: insightJobProcessed, dm: dmStats },
          updated_at: new Date().toISOString(),
        }, { onConflict: 'key' });
      } catch { /* ハートビート失敗は無視 */ }
      return NextResponse.json({
        success: true,
        message: '有効なルールなし',
        posted: 0,
        insight_job_processed: insightJobProcessed,
        dm: dmStats,
        competitors: competitorStats,
        weeklyReport: weeklyReportStats,
        monthlyReport: monthlyReportStats,
        tokenExpiryScan,
      });
    }

    const results: { accountId: string; placement: string; status: string; error?: string }[] = [];

    // ─── P1-1: トークングループ単位に並列化 ───
    // 同一トークン内はRate Limit保護のためシリアル、トークン間は並列に処理する。
    // 事前に accounts を一括取得して rule → token_group_id 辞書を作る (N+1回避)。
    const accountIds = Array.from(new Set(rules.map(r => r.account_id)));
    const { data: accountsForRules } = await supabase
      .from('accounts')
      .select('instagram_id, token_group_id')
      .in('instagram_id', accountIds);

    const accountTokenGroupMap = new Map<string, string | null>();
    for (const a of (accountsForRules || [])) {
      accountTokenGroupMap.set(a.instagram_id, a.token_group_id || null);
    }

    // rules を token_group_id でバケット分け (null は '__default__' に集約)
    const ruleBuckets = new Map<string, typeof rules>();
    for (const rule of rules) {
      const groupKey = accountTokenGroupMap.get(rule.account_id) || '__default__';
      if (!ruleBuckets.has(groupKey)) ruleBuckets.set(groupKey, []);
      ruleBuckets.get(groupKey)!.push(rule);
    }

    /** 1 ルールの投稿処理。従来の for ループ本体をそのまま関数化。 */
    const processRule = async (rule: typeof rules[number]) => {
      const placement: 'feed' | 'reels' | 'story' = rule.placement || 'feed';
      let nextMediaIdForRollback: string | null = null;

      try {
        let shouldPost = false;

        if (rule.rule_type === 'fixed') {
          const timeStrings: string[] = ((rule.fixed_times || []) as (string | {time: string})[]).map((t: string | {time: string}) => typeof t === 'string' ? t : t.time).filter(Boolean);
          shouldPost = timeStrings.includes(currentTime);
        } else if (rule.rule_type === 'random') {
          let inActiveHours = true;
          if (rule.active_hours === '日中のみ (08:00 - 22:00)') {
            inActiveHours = hour >= 8 && hour < 22;
          } else if (rule.active_hours === '夜間のみ (20:00 - 02:00)') {
            inActiveHours = hour >= 20 || hour < 2;
          }

          if (inActiveHours) {
            let maxPostsPerDay = 3;
            if (rule.daily_posts === '1時間に1回 (計24回)') maxPostsPerDay = 24;
            else if (rule.daily_posts === '1日3回') maxPostsPerDay = 3;
            else if (rule.daily_posts === '1日1回') maxPostsPerDay = 1;

            const { count, error: countErr } = await supabase
              .from('media_library')
              .select('*', { count: 'exact', head: true })
              .eq('account_id', rule.account_id)
              .eq('placement', placement)
              .eq('status', 'published')
              .gte('published_at', todayStart);

            if (countErr) throw countErr;

            const todayCount = count || 0;
            if (todayCount >= maxPostsPerDay) {
              results.push({ accountId: rule.account_id, placement, status: 'skipped', error: `本日上限(${maxPostsPerDay}件)到達` });
              return;
            }

            let activeMinutes = 1440;
            if (rule.active_hours === '日中のみ (08:00 - 22:00)') activeMinutes = 840;
            else if (rule.active_hours === '夜間のみ (20:00 - 02:00)') activeMinutes = 360;

            const remainingPosts = maxPostsPerDay - todayCount;
            const probability = remainingPosts / activeMinutes;
            shouldPost = Math.random() < probability;
          }
        }

        if (!shouldPost) return;

        // アカウント情報取得 (P2-2 のため tenant_id も取得)
        const { data: account, error: accErr } = await supabase
          .from('accounts')
          .select('instagram_id, token_group_id, tenant_id')
          .eq('instagram_id', rule.account_id)
          .eq('tenant_id', rule.tenant_id)
          .single();

        if (accErr || !account) {
          results.push({ accountId: rule.account_id, placement, status: 'skipped', error: 'アカウント未登録' });
          return;
        }

        // 対象アカウント専用トークンのみを使用する。
        const token = account.tenant_id ? await resolveAccountMetaToken(supabase, account.instagram_id, account.tenant_id) : null;
        if (!token) {
          results.push({ accountId: rule.account_id, placement, status: 'skipped', error: 'トークン未設定' });
          return;
        }

        // P1-2: 投稿側 Rate Limit チェック
        // 動画は最大 14 call (container + polling 12 + publish) / 画像は 2 call。
        // 保守的に 14 で見積もる (実消費は publishApiCalls で記録される)。
        const rateLimit = await checkPublishRateLimit(supabase, account.token_group_id || null, 14);
        if (!rateLimit.allowed) {
          results.push({ accountId: rule.account_id, placement, status: 'skipped', error: rateLimit.reason });
          return;
        }

        // キューの先頭メディアを取得（placement カラムで絞り込み）
        // カルーセルのリードアイテム(carousel_order=0)と単体アイテムのみ取得
        const { data: nextMedia, error: nextErr } = await supabase
          .from('media_library')
          .select('*')
          .eq('account_id', rule.account_id)
          .eq('placement', placement)
          .eq('status', 'queued')
          .or('carousel_group_id.is.null,carousel_order.eq.0')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(1)
          .single();

        if (nextErr || !nextMedia) {
          results.push({ accountId: rule.account_id, placement, status: 'skipped', error: 'ストック空' });
          return;
        }

        nextMediaIdForRollback = nextMedia.id;

        // 楽観的ロック（二重投稿防止: .select() で更新行数を確認）
        const { data: lockData, error: lockErr } = await supabase
          .from('media_library')
          .update({ status: 'publishing' })
          .eq('id', nextMedia.id)
          .eq('status', 'queued')
          .select();

        if (lockErr || !lockData || lockData.length === 0) {
          results.push({ accountId: rule.account_id, placement, status: 'skipped', error: 'ロック取得失敗(競合)' });
          return;
        }

        // カルーセル投稿 or 単体投稿を判定
        let result: { success: boolean; igMediaId?: string; error?: string; apiCalls: number };

        if (nextMedia.carousel_group_id) {
          // ── カルーセル投稿 ──
          // 同グループの全兄弟を取得
          const { data: carouselItems, error: carouselErr } = await supabase
            .from('media_library')
            .select('*')
            .eq('carousel_group_id', nextMedia.carousel_group_id)
            .eq('account_id', rule.account_id)
            .order('carousel_order', { ascending: true });

          if (carouselErr || !carouselItems || carouselItems.length < 2) {
            await supabase.from('media_library').update({ status: 'queued' }).eq('id', nextMedia.id);
            results.push({ accountId: rule.account_id, placement, status: 'skipped', error: 'カルーセルには2枚以上必要' });
            return;
          }

          // 全兄弟を一括ロック（原子的）
          const { data: lockedSiblings, error: lockSibErr } = await supabase
            .from('media_library')
            .update({ status: 'publishing' })
            .eq('carousel_group_id', nextMedia.carousel_group_id)
            .eq('status', 'queued')
            .select();

          // リードは既にpublishingなので、ロック数 + 1 = 全アイテム数
          if (lockSibErr || !lockedSiblings || (lockedSiblings.length + 1) < carouselItems.length) {
            // ロールバック
            await supabase.from('media_library')
              .update({ status: 'queued' })
              .eq('carousel_group_id', nextMedia.carousel_group_id);
            results.push({ accountId: rule.account_id, placement, status: 'skipped', error: 'カルーセルロック競合' });
            return;
          }

          const items = carouselItems.map(item => ({
            fileUrl: item.file_url,
            contentType: item.content_type,
          }));

          result = await publishCarousel(
            account.instagram_id,
            token,
            items,
            carouselItems[0].caption || ''
          );

          const pubNow = new Date().toISOString();
          if (result.success) {
            await supabase.from('media_library').update({
              status: 'published',
              published_at: pubNow,
              ig_media_id: result.igMediaId,
              error_message: null
            }).in('id', carouselItems.map(item => item.id));

            // ── ファーストコメント投稿（カルーセル） ──
            // リードアイテムの first_comment を使用（カルーセルはリードが代表）
            const carouselFirstComment = carouselItems[0]?.first_comment;
            if (carouselFirstComment && result.igMediaId) {
              const fcResult = await postFirstComment(result.igMediaId, carouselFirstComment, token);
              // post_history には cron 経由の場合 ID が無いため、失敗はログのみ
              if (!fcResult.success) {
                console.warn(`[cron] ファーストコメント失敗 (カルーセル mediaId=${result.igMediaId}):`, fcResult.error);
              }
            }

            results.push({ accountId: rule.account_id, placement, status: 'published' });
          } else {
            await supabase.from('media_library').update({
              status: 'failed',
              error_message: result.error,
              failed_at: pubNow
            }).in('id', carouselItems.map(item => item.id));
            results.push({ accountId: rule.account_id, placement, status: 'failed', error: result.error });
          }
        } else {
          // ── 単体投稿 ──
          result = await publishMedia(
            account.instagram_id,
            token,
            nextMedia.file_url,
            nextMedia.content_type,
            nextMedia.caption || '',
            placement
          );

          if (result.success) {
            await supabase.from('media_library').update({
              status: 'published',
              published_at: new Date().toISOString(),
              ig_media_id: result.igMediaId,
              error_message: null
            }).eq('id', nextMedia.id);

            // ── ファーストコメント投稿（単体） ──
            if (nextMedia.first_comment && result.igMediaId) {
              const fcResult = await postFirstComment(result.igMediaId, nextMedia.first_comment, token);
              if (!fcResult.success) {
                console.warn(`[cron] ファーストコメント失敗 (mediaId=${result.igMediaId}):`, fcResult.error);
              }
            }

            results.push({ accountId: rule.account_id, placement, status: 'published' });
          } else {
            await supabase.from('media_library').update({
              status: 'failed',
              error_message: result.error,
              failed_at: new Date().toISOString()
            }).eq('id', nextMedia.id);
            results.push({ accountId: rule.account_id, placement, status: 'failed', error: result.error });
          }
        }

        // 投稿APIリクエストログを記録 (P1-2: token_group_id を記録してRate Limit集計に使う)
        const publishApiCalls = result.apiCalls || (nextMedia.content_type?.startsWith('video') ? 4 : 2); // フォールバック
        try {
          await supabase.from('api_request_log').insert({
            triggered_by: 'cron-publish',
            request_count: publishApiCalls,
            accounts_processed: 1,
            accounts_succeeded: result.success ? 1 : 0,
            token_group_id: account.token_group_id || null,
          });
        } catch (logErr) {
          console.error('[cron] 投稿APIリクエストログ保存失敗:', logErr);
        }
      } catch (innerErr: unknown) {
        console.error(`Error processing rule for account ${rule.account_id} (${placement}):`, innerErr);
        if (nextMediaIdForRollback) {
          try {
            await supabase.from('media_library').update({
              status: 'failed',
              error_message: innerErr instanceof Error ? innerErr.message : 'Unknown exception',
              failed_at: new Date().toISOString()
            }).eq('id', nextMediaIdForRollback);
          } catch (rollbackErr) {
            console.error(`CRITICAL: Rollback failed for media ${nextMediaIdForRollback}:`, rollbackErr);
          }
        }
        results.push({ accountId: rule.account_id, placement, status: 'failed', error: innerErr instanceof Error ? innerErr.message : 'Unknown exception' });
      }
    };

    // ─── グループ間並列 / グループ内シリアル実行 ───
    await Promise.all(Array.from(ruleBuckets.values()).map(bucket =>
      runRulesIndependently(bucket, processRule, (rule, error) => {
        console.error(`[cron] ルール処理継続: account=${rule.account_id}`, error);
      })
    ));

    const postedCount = results.filter(r => r.status === 'published').length;

    // ハートビート更新: 完了状態と結果を記録
    try {
      await supabase.from('system_kv').upsert({
        key: 'cron_last_run',
        value: {
          time: new Date().toISOString(),
          status: 'completed',
          posted: postedCount,
          rules_checked: rules.length,
          insight_job_processed: insightJobProcessed,
          dm: dmStats,
        },
        updated_at: new Date().toISOString(),
      }, { onConflict: 'key' });
    } catch { /* ハートビート失敗は無視 */ }

    return NextResponse.json({
      success: true,
      time: currentTime,
      posted: postedCount,
      dm: dmStats,
      competitors: competitorStats,
      weeklyReport: weeklyReportStats,
      monthlyReport: monthlyReportStats,
      tokenExpiryScan,
      results,
    });

  } catch (err: unknown) {
    console.error('Cron error:', err);
    const errorMsg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
