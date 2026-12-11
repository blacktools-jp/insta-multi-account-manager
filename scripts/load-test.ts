/**
 * 負荷試験スクリプト (staging / 本番昇格前の実地検証用)
 * ---------------------------------------------------------------
 * 目的:
 *   P1-1 並列化 / P1-3 署名付き URL / P2-2 暗号化 などの導入後、
 *   実ワークロード想定での応答性能を staging で確認する。
 *
 * 使用方法:
 *   # 依存ゼロ、ts-node で直接実行
 *   BASE_URL=http://staging.example.com ACCOUNT_ID=17841400000000000 \
 *     npx ts-node scripts/load-test.ts
 *
 * オプション (環境変数):
 *   BASE_URL          (default: http://localhost:3000/insta-manager)
 *   ACCOUNT_ID        署名付き URL 発行に使用する instagram_id
 *   X_API_KEY         accounts.webhook_api_key
 *   HEALTH_CONCURRENCY  /api/health 同時接続数 (default: 50)
 *   HEALTH_ITERATIONS   /api/health 反復回数 (default: 200)
 *   UPLOAD_CONCURRENCY  /api/library/upload-url 同時 (default: 20)
 *   UPLOAD_ITERATIONS   (default: 100)
 *   CRON_ITERATIONS     /api/cron 連続呼び出し (default: 60)
 *
 * 注意:
 *   - 本スクリプトは Meta Graph API を一切叩かない (cron 呼び出しだけは
 *     内部で Graph API に到達し得るため、テスト用テナント/トークンで実行)
 *   - 本番 Supabase 環境で叩くと api_request_log に汚染レコードが残るので
 *     必ず staging or ローカルで実行すること。
 */

interface LatencyStats {
  count: number;
  errors: number;
  p50: number;
  p95: number;
  p99: number;
  avg: number;
  min: number;
  max: number;
}

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000/insta-manager';
const ACCOUNT_ID = process.env.ACCOUNT_ID || '';
const X_API_KEY = process.env.X_API_KEY || '';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

function stats(latencies: number[], errors: number): LatencyStats {
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    count: latencies.length,
    errors,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    avg: sorted.reduce((s, v) => s + v, 0) / Math.max(1, sorted.length),
    min: sorted[0] || 0,
    max: sorted[sorted.length - 1] || 0,
  };
}

async function withTiming(fn: () => Promise<Response>): Promise<{ ms: number; ok: boolean; status: number }> {
  const t0 = performance.now();
  try {
    const res = await fn();
    const ms = performance.now() - t0;
    return { ms, ok: res.ok, status: res.status };
  } catch {
    return { ms: performance.now() - t0, ok: false, status: 0 };
  }
}

async function runConcurrent(
  iterations: number,
  concurrency: number,
  fn: () => Promise<Response>,
): Promise<LatencyStats> {
  const latencies: number[] = [];
  let errors = 0;
  let inflight = 0;
  let started = 0;
  let resolved = 0;

  return new Promise((resolve) => {
    const tryLaunch = () => {
      while (inflight < concurrency && started < iterations) {
        started++;
        inflight++;
        withTiming(fn).then((r) => {
          if (!r.ok) errors++;
          latencies.push(r.ms);
          inflight--;
          resolved++;
          if (resolved === iterations) {
            resolve(stats(latencies, errors));
          } else {
            tryLaunch();
          }
        });
      }
    };
    tryLaunch();
  });
}

function table(title: string, s: LatencyStats) {
  const fmt = (n: number) => `${n.toFixed(1)}ms`;
  console.log(`\n### ${title}\n`);
  console.log('| metric | value |');
  console.log('|---|---|');
  console.log(`| count | ${s.count} |`);
  console.log(`| errors | ${s.errors} |`);
  console.log(`| min | ${fmt(s.min)} |`);
  console.log(`| avg | ${fmt(s.avg)} |`);
  console.log(`| p50 | ${fmt(s.p50)} |`);
  console.log(`| p95 | ${fmt(s.p95)} |`);
  console.log(`| p99 | ${fmt(s.p99)} |`);
  console.log(`| max | ${fmt(s.max)} |`);
}

async function main() {
  console.log(`# Load Test Report\n\nBASE_URL: ${BASE_URL}\nStarted: ${new Date().toISOString()}\n`);

  // 1) /api/health
  const healthIter = Number(process.env.HEALTH_ITERATIONS || 200);
  const healthConc = Number(process.env.HEALTH_CONCURRENCY || 50);
  console.log(`\n## Scenario 1: /api/health (${healthIter} req, concurrency ${healthConc})`);
  const hs = await runConcurrent(healthIter, healthConc, () =>
    fetch(`${BASE_URL}/api/health`),
  );
  table('/api/health', hs);

  // 2) /api/library/upload-url (認証が有効なときのみ)
  if (ACCOUNT_ID && X_API_KEY) {
    const upIter = Number(process.env.UPLOAD_ITERATIONS || 100);
    const upConc = Number(process.env.UPLOAD_CONCURRENCY || 20);
    console.log(`\n## Scenario 2: /api/library/upload-url (${upIter} req, concurrency ${upConc})`);
    const us = await runConcurrent(upIter, upConc, () =>
      fetch(`${BASE_URL}/api/library/upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': X_API_KEY,
        },
        body: JSON.stringify({
          accountId: ACCOUNT_ID,
          fileName: `load-test-${Date.now()}.mp4`,
          contentType: 'video/mp4',
        }),
      }),
    );
    table('/api/library/upload-url', us);
  } else {
    console.log('\n## Scenario 2: /api/library/upload-url');
    console.log('\n> SKIPPED (ACCOUNT_ID / X_API_KEY 未設定)');
  }

  // 3) /api/cron 連続呼び出し (固定時刻集中投稿の耐性確認)
  const cronIter = Number(process.env.CRON_ITERATIONS || 60);
  console.log(`\n## Scenario 3: /api/cron シリアル連続 (${cronIter} 回)`);
  const cronLatencies: number[] = [];
  let cronErrors = 0;
  for (let i = 0; i < cronIter; i++) {
    const r = await withTiming(() => fetch(`${BASE_URL}/api/cron`));
    cronLatencies.push(r.ms);
    if (!r.ok) cronErrors++;
    // 毎秒 1 回ペースで叩く (分間 60 回 = 実運用 cron と同等)
    await new Promise((r) => setTimeout(r, 1000));
  }
  table('/api/cron', stats(cronLatencies, cronErrors));

  console.log(`\n---\nFinished: ${new Date().toISOString()}`);
}

main().catch((e) => {
  console.error('load-test fatal:', e);
  process.exit(1);
});
