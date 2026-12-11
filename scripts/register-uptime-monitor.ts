/**
 * UptimeRobot 監視モニター自動登録スクリプト
 * ---------------------------------------------------------------
 * /api/health を UptimeRobot に登録して外形監視を開始する。
 *
 * 前提:
 *   1. UptimeRobot に無料サインアップ済み
 *      https://uptimerobot.com/
 *   2. My Settings → API Settings で "Main API Key" を発行
 *      (Read-Only ではなく Main を使用する必要がある)
 *   3. 本番 URL が外部から到達可能 (P0-1 HTTPS 化完了後)
 *
 * 使用方法:
 *   UPTIME_ROBOT_API_KEY=u123456-xxxx \
 *     BASE_URL=https://example.com/insta-manager \
 *     npx ts-node scripts/register-uptime-monitor.ts
 *
 * 環境変数:
 *   UPTIME_ROBOT_API_KEY (必須)  UptimeRobot Main API Key
 *   BASE_URL             (必須)  監視対象のベース URL (/insta-manager まで)
 *   MONITOR_NAME_PREFIX  (任意)  モニター名のプレフィックス (default: "insta-manager")
 *   ALERT_CONTACT_IDS    (任意)  事前に作成済みのアラート連絡先 ID (カンマ区切り)
 *                               未指定の場合は UptimeRobot デフォルトの連絡先
 *
 * 登録されるモニター:
 *   1) health-ok    : /api/health に対して "status":"ok" キーワード存在チェック
 *                     → degraded/down のレスポンスや 5xx で即時アラート
 *   2) login-reach  : /login に対して HTTP 200 到達確認
 *                     → UI 不達を即検知
 *
 * ロールバック:
 *   UptimeRobot Dashboard から対象モニターを手動削除、または
 *   --delete フラグ付き再実行で MONITOR_NAME_PREFIX にマッチするものを一括削除
 */
const API_BASE = 'https://api.uptimerobot.com/v2';

const API_KEY = process.env.UPTIME_ROBOT_API_KEY;
const BASE_URL = process.env.BASE_URL;
const PREFIX = process.env.MONITOR_NAME_PREFIX || 'insta-manager';
const ALERT_CONTACTS = (process.env.ALERT_CONTACT_IDS || '').trim();
const DELETE_MODE = process.argv.includes('--delete');

if (!API_KEY) {
  console.error('UPTIME_ROBOT_API_KEY is required.');
  process.exit(1);
}
if (!BASE_URL) {
  console.error('BASE_URL is required (e.g. https://example.com/insta-manager).');
  process.exit(1);
}

interface UrlEncodedRecord {
  [k: string]: string | number | undefined;
}

async function urRequest(endpoint: string, params: UrlEncodedRecord): Promise<Record<string, unknown>> {
  const body = new URLSearchParams();
  body.set('api_key', API_KEY as string);
  body.set('format', 'json');
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    body.set(k, String(v));
  }
  const res = await fetch(`${API_BASE}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (json.stat !== 'ok') {
    throw new Error(`${endpoint} failed: ${JSON.stringify(json.error || json)}`);
  }
  return json;
}

async function listMonitors(): Promise<{ id: number; friendly_name: string; url: string }[]> {
  const res = await urRequest('getMonitors', { search: PREFIX });
  return ((res.monitors as unknown[]) || []) as { id: number; friendly_name: string; url: string }[];
}

async function deleteByName(prefix: string) {
  const monitors = await listMonitors();
  const targets = monitors.filter((m) => m.friendly_name.startsWith(prefix));
  if (targets.length === 0) {
    console.log(`[delete] 対象モニターなし (prefix=${prefix})`);
    return;
  }
  for (const m of targets) {
    await urRequest('deleteMonitor', { id: m.id });
    console.log(`[delete] removed: ${m.friendly_name} (id=${m.id})`);
  }
}

interface CreateOptions {
  friendly_name: string;
  url: string;
  type: 1 | 2;          // 1=HTTP(s), 2=Keyword
  keyword_type?: 1 | 2; // 1=exists, 2=not exists
  keyword_value?: string;
  interval?: number;    // seconds, min 300 for free plan
}

async function createOrUpdate(opts: CreateOptions) {
  const existing = await listMonitors();
  const hit = existing.find((m) => m.friendly_name === opts.friendly_name);

  const base: UrlEncodedRecord = {
    friendly_name: opts.friendly_name,
    url: opts.url,
    type: opts.type,
    interval: opts.interval || 300,
  };
  if (opts.type === 2) {
    base.keyword_type = opts.keyword_type || 2;
    base.keyword_value = opts.keyword_value || '';
  }
  if (ALERT_CONTACTS) {
    // UptimeRobot expects alert_contacts like "123_5_0-456_5_0"
    const formatted = ALERT_CONTACTS.split(',')
      .map((id) => `${id.trim()}_5_0`)
      .join('-');
    base.alert_contacts = formatted;
  }

  if (hit) {
    await urRequest('editMonitor', { id: hit.id, ...base });
    console.log(`[update] ${opts.friendly_name} (id=${hit.id})`);
  } else {
    const res = await urRequest('newMonitor', base);
    const id = (res.monitor as { id?: number } | undefined)?.id;
    console.log(`[create] ${opts.friendly_name} (id=${id})`);
  }
}

async function main() {
  if (DELETE_MODE) {
    await deleteByName(PREFIX);
    return;
  }

  // 1) /api/health キーワードチェック ("status":"ok" がレスポンスに含まれるか)
  await createOrUpdate({
    friendly_name: `${PREFIX}-health-ok`,
    url: `${BASE_URL}/api/health`,
    type: 2,
    keyword_type: 2, // 2 = NOT exists
    keyword_value: '"status":"ok"',
    interval: 300,
  });

  // 2) /login ページ到達性
  await createOrUpdate({
    friendly_name: `${PREFIX}-login-reach`,
    url: `${BASE_URL}/login`,
    type: 1, // HTTP(s) up/down
    interval: 300,
  });

  console.log('\n[done] 登録完了。UptimeRobot ダッシュボードで確認してください:');
  console.log('  https://uptimerobot.com/dashboard');
}

main().catch((e) => {
  console.error('register-uptime-monitor fatal:', e);
  process.exit(1);
});
