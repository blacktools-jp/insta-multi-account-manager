/**
 * GET /api/health
 * ---------------------------------------------------------------
 * 外形監視用の総合ヘルスチェック (P0-6 後段)。UptimeRobot / Datadog / Mackerel
 * 等から一定間隔で叩いて、以下のシグナルを一括で取得する想定:
 *
 *   - cron の最終発火時刻と新鮮度
 *   - Supabase 疎通 (tenants テーブル 1 行 SELECT)
 *   - CONFIG_ENCRYPTION_KEY 設定有無 (P2-2 の前提)
 *   - insight_job_queue の pending/processing 件数
 *   - media_library の queued 件数
 *
 * HTTP ステータス:
 *   200 OK          … healthy または degraded (警告レベル)
 *   503 Unavailable … down (外部監視で critical アラートを発火する前提)
 *
 * レスポンス body 例 (抜粋):
 *   {
 *     "status": "ok" | "degraded" | "down",
 *     "checks": { cron: {...}, db: {...}, encryption: {...}, queue: {...} },
 *     "timestamp": "2026-04-14T12:34:56.000Z",
 *     "version": "0.1.166"
 *   }
 */
import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/instagram';
import { isEncryptionConfigured } from '@/lib/crypto';

export const dynamic = 'force-dynamic';

type CheckStatus = 'ok' | 'warn' | 'fail';

interface CheckResult {
  status: CheckStatus;
  message?: string;
  [key: string]: unknown;
}

const CRON_FRESH_SECONDS = 180;     // 3 分以上発火がないと fail
const CRON_WARN_SECONDS = 120;      // 2 分以上で warn

export async function GET() {
  const checks: Record<string, CheckResult> = {};
  const startedAt = Date.now();

  const supabase = getSupabase();
  if (!supabase) {
    checks.db = { status: 'fail', message: 'DB未設定 (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)' };
    return finalize(checks, startedAt, 'down');
  }

  // ── 1) DB 疎通 (軽量クエリ) ──────────────────────────────
  try {
    const { error } = await supabase.from('tenants').select('id', { count: 'exact', head: true }).limit(1);
    if (error) {
      checks.db = { status: 'fail', message: error.message };
    } else {
      checks.db = { status: 'ok' };
    }
  } catch (e) {
    checks.db = { status: 'fail', message: e instanceof Error ? e.message : 'exception' };
  }

  // ── 2) cron 新鮮度 ─────────────────────────────────────
  try {
    const { data } = await supabase
      .from('system_kv')
      .select('value')
      .eq('key', 'cron_last_run')
      .maybeSingle();
    if (!data?.value) {
      checks.cron = { status: 'warn', message: 'cron_last_run 未記録 (初回起動直後?)' };
    } else {
      const v = data.value as { time?: string; status?: string; posted?: number; insight_job_processed?: number };
      const lastRun = v.time ? new Date(v.time).getTime() : 0;
      const ageSec = Math.round((Date.now() - lastRun) / 1000);
      const stuck = v.status === 'started' && ageSec > CRON_WARN_SECONDS;
      if (stuck) {
        checks.cron = { status: 'fail', message: `cron が started のまま ${ageSec}s 経過`, age_seconds: ageSec, last_run: v.time };
      } else if (ageSec > CRON_FRESH_SECONDS) {
        checks.cron = { status: 'fail', message: `cron が ${ageSec}s 発火していません`, age_seconds: ageSec, last_run: v.time };
      } else if (ageSec > CRON_WARN_SECONDS) {
        checks.cron = { status: 'warn', message: `cron の発火が遅延気味 (${ageSec}s)`, age_seconds: ageSec, last_run: v.time };
      } else {
        checks.cron = { status: 'ok', age_seconds: ageSec, last_run: v.time, posted: v.posted, insight_job_processed: v.insight_job_processed };
      }
    }
  } catch (e) {
    checks.cron = { status: 'fail', message: e instanceof Error ? e.message : 'exception' };
  }

  // ── 3) 暗号化鍵 (P2-2) ────────────────────────────────
  checks.encryption = isEncryptionConfigured()
    ? { status: 'ok' }
    : { status: 'warn', message: 'CONFIG_ENCRYPTION_KEY 未設定 (tenant_meta_tokens を使う場合は必須)' };

  // ── 4) キュー滞留 ─────────────────────────────────────
  try {
    const { count: pendingInsight } = await supabase
      .from('insight_job_queue')
      .select('id', { count: 'exact', head: true })
      .in('status', ['pending', 'processing']);
    const { count: queuedMedia } = await supabase
      .from('media_library')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'queued');
    checks.queue = {
      status: (pendingInsight || 0) > 2000 || (queuedMedia || 0) > 5000 ? 'warn' : 'ok',
      insight_pending: pendingInsight || 0,
      media_queued: queuedMedia || 0,
    };
  } catch (e) {
    checks.queue = { status: 'warn', message: e instanceof Error ? e.message : 'exception' };
  }

  // ── 総合判定 ──────────────────────────────────────────
  const hasFail = Object.values(checks).some((c) => c.status === 'fail');
  const hasWarn = Object.values(checks).some((c) => c.status === 'warn');
  const overall: 'ok' | 'degraded' | 'down' = hasFail ? 'down' : hasWarn ? 'degraded' : 'ok';
  return finalize(checks, startedAt, overall);
}

function finalize(checks: Record<string, CheckResult>, startedAt: number, overall: 'ok' | 'degraded' | 'down') {
  void checks;
  void startedAt;
  const body = { status: overall, timestamp: new Date().toISOString() };
  return NextResponse.json(body, { status: overall === 'down' ? 503 : 200 });
}
