/**
 * P2-2: レガシー META_TOKENS_JSON から tenant_meta_tokens への移行スクリプト
 * ---------------------------------------------------------------
 * 使用方法 (サーバー上):
 *   cd <アプリのディレクトリ>
 *   # dry-run (実際には書き込まない)
 *   npx ts-node scripts/migrate-meta-tokens.ts --dry-run
 *   # 本番実行
 *   npx ts-node scripts/migrate-meta-tokens.ts --apply
 *
 * 前提:
 *   - CONFIG_ENCRYPTION_KEY (32byte hex/base64) が .env.local に設定済み
 *   - SUPABASE_SERVICE_ROLE_KEY が設定済み
 *   - tenant_meta_tokens テーブル (migration 018) 適用済み
 *   - デフォルトテナント (00000000-0000-0000-0000-000000000001) が存在
 *
 * 処理内容:
 *   1. system-config.json または system_config.META_TOKENS_JSON を読み込む
 *   2. 各トークンを AES-256-GCM で暗号化
 *   3. tenant_meta_tokens へ upsert (tenant_id = default, group_key = 既存 id)
 *   4. 結果サマリを表示
 *
 * 安全性:
 *   - dry-run がデフォルト。--apply を付けたときのみ DB 書き込み
 *   - 既存 system-config.json は一切削除/変更しない
 *   - 同じ group_key があれば onConflict で更新のみ
 */
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import { encryptToken, isEncryptionConfigured } from '../src/lib/crypto';

interface LegacyTokenEntry {
  id: string;
  name?: string;
  token: string;
}

const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';

function loadLegacyTokens(): LegacyTokenEntry[] {
  const configPath = path.join(process.cwd(), 'system-config.json');
  if (!fs.existsSync(configPath)) {
    console.error('[migrate] system-config.json not found');
    return [];
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  if (!raw.trim()) return [];
  const cfg = JSON.parse(raw);

  // META_TOKENS_JSON (複数トークン)
  if (cfg.META_TOKENS_JSON) {
    try {
      const arr = JSON.parse(cfg.META_TOKENS_JSON) as LegacyTokenEntry[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    } catch {
      /* fall through */
    }
  }

  // META_ACCESS_TOKEN (単一トークン)
  if (cfg.META_ACCESS_TOKEN) {
    return [{ id: 'default', name: 'Default Meta Token', token: cfg.META_ACCESS_TOKEN }];
  }

  return [];
}

async function main() {
  const apply = process.argv.includes('--apply');
  const dryRun = !apply;

  console.log(`[migrate] mode=${dryRun ? 'DRY-RUN' : 'APPLY'}`);

  if (!isEncryptionConfigured()) {
    console.error('[migrate] CONFIG_ENCRYPTION_KEY is not set. Abort.');
    process.exit(1);
  }

  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    console.error('[migrate] NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing. Abort.');
    process.exit(1);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  const tokens = loadLegacyTokens();
  if (tokens.length === 0) {
    console.log('[migrate] No legacy tokens found. Nothing to do.');
    return;
  }

  console.log(`[migrate] Found ${tokens.length} legacy token(s).`);

  let succeeded = 0;
  let failed = 0;
  for (const t of tokens) {
    if (!t.token || typeof t.token !== 'string') {
      console.warn(`[migrate] skip: id=${t.id} has empty token`);
      continue;
    }
    const ciphertext = encryptToken(t.token);
    const row = {
      tenant_id: DEFAULT_TENANT_ID,
      group_key: t.id,
      display_name: t.name || t.id,
      token_ciphertext: ciphertext,
      encryption_version: 1,
    };

    if (dryRun) {
      console.log(`[migrate] DRY-RUN would upsert group_key=${t.id} name=${row.display_name}`);
      succeeded++;
    } else {
      const { error } = await supabase
        .from('tenant_meta_tokens')
        .upsert(row, { onConflict: 'tenant_id,group_key' });
      if (error) {
        console.error(`[migrate] FAIL group_key=${t.id}: ${error.message}`);
        failed++;
      } else {
        console.log(`[migrate] OK   group_key=${t.id}`);
        succeeded++;
      }
    }
  }

  console.log(`[migrate] done. succeeded=${succeeded} failed=${failed} dry_run=${dryRun}`);
  if (dryRun) {
    console.log('[migrate] To actually write, re-run with --apply');
  }
}

main().catch((e) => {
  console.error('[migrate] fatal:', e);
  process.exit(1);
});
