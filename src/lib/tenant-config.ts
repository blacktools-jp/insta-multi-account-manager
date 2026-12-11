/**
 * テナント別設定の取得ヘルパー
 * ---------------------------------------------------------------
 * tenant_config テーブルからテナント固有の設定を取得する。
 * グローバル設定 (system_config / getConfig()) へのフォールバックは禁止。
 *
 * インフラ設定 (SUPABASE_*, CRON_SECRET) は従来通り getConfig() を使用。
 * テナント固有設定 (AIキー, Metaトークン等) は本モジュールを使用。
 */

import { getSupabase } from '@/lib/instagram';

/**
 * テナントの全設定を一括取得する（1クエリ）。
 * API ルートの入口で 1 回呼び、以後は同期的に参照する想定。
 *
 * @param tenantId - 対象テナントのUUID
 * @returns 設定のキー・バリュー連想配列
 * @throws テナント設定が取得できなかった場合
 */
export async function getAllTenantConfigs(
  tenantId: string,
): Promise<Record<string, string>> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase が未初期化です');
  }

  const { data, error } = await supabase
    .from('tenant_config')
    .select('key, value')
    .eq('tenant_id', tenantId);

  if (error) {
    throw new Error(`tenant_config 取得エラー: ${error.message}`);
  }

  const config: Record<string, string> = {};
  if (data) {
    for (const row of data) {
      // JSONB の値を文字列に変換 (二重クォート除去)
      const raw = row.value;
      if (typeof raw === 'string') {
        config[row.key] = raw;
      } else if (raw !== null && raw !== undefined) {
        // JSONB が文字列として格納されている場合 ("\"value\"")
        const str = JSON.stringify(raw);
        // 先頭・末尾の " を除去
        if (str.startsWith('"') && str.endsWith('"')) {
          config[row.key] = str.slice(1, -1);
        } else {
          config[row.key] = str;
        }
      }
    }
  }
  return config;
}

/**
 * テナントの特定キーの設定を取得する。
 * キーが存在しない場合はエラーを投げる（フォールバック禁止）。
 *
 * @param tenantId - 対象テナントのUUID
 * @param key - 設定キー名
 * @returns 設定値の文字列
 * @throws キーが見つからない場合
 */
export async function getTenantConfig(
  tenantId: string,
  key: string,
): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase が未初期化です');
  }

  const { data, error } = await supabase
    .from('tenant_config')
    .select('value')
    .eq('tenant_id', tenantId)
    .eq('key', key)
    .single();

  if (error || !data) {
    // [CRITICAL] ここで getConfig() を呼んではならない。必ずエラーを投げる。
    throw new Error(
      `テナント設定未登録: key=${key}, tenant=${tenantId}`,
    );
  }

  const raw = data.value;
  if (typeof raw === 'string') return raw;
  const str = JSON.stringify(raw);
  if (str.startsWith('"') && str.endsWith('"')) return str.slice(1, -1);
  return str;
}

/**
 * テナントの設定を保存する (UPSERT)。
 *
 * @param tenantId - 対象テナントのUUID
 * @param entries - 保存するキー・バリューのペア
 */
export async function upsertTenantConfig(
  tenantId: string,
  entries: Record<string, string>,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase が未初期化です');
  }

  /** 秘匿情報の可能性があるキー */
  const SECRET_KEYS = new Set([
    'META_ACCESS_TOKEN',
    'META_APP_SECRET',
    'META_TOKENS_JSON',
    'OPENAI_API_KEY',
    'ANTHROPIC_API_KEY',
    'DEEPSEEK_API_KEY',
    'GOOGLE_AI_STUDIO_API_KEY',
    'GOOGLE_VERTEX_CREDENTIALS',
    'TAVILY_API_KEY',
  ]);

  const rows = Object.entries(entries).map(([key, value]) => ({
    tenant_id: tenantId,
    key,
    value: JSON.stringify(value),
    is_secret: SECRET_KEYS.has(key),
    updated_at: new Date().toISOString(),
  }));

  if (rows.length === 0) return;

  const { error } = await supabase
    .from('tenant_config')
    .upsert(rows, { onConflict: 'tenant_id,key' });

  if (error) {
    throw new Error(`tenant_config 保存エラー: ${error.message}`);
  }
}
