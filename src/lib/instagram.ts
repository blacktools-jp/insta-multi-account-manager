/**
 * Instagram Graph API 共通ライブラリ
 * publish/route.ts と cron/route.ts から共通で使用
 */
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { INSTAGRAM_API_VERSION } from '@/lib/constants';

/** getConfig() のメモリキャッシュ（TTL: 30秒） */
let _configCache: { data: Record<string, string>; expiry: number } | null = null;
const CONFIG_CACHE_TTL_MS = 30_000;

/** P1-4 で追加: DB からの上書きキャッシュ (非同期でロードされ、次回の
 *  getConfig() 呼び出し時に FS の内容とマージされる) */
let _dbConfigOverlay: Record<string, string> | null = null;

/**
 * 設定を取得する (同期)。
 *
 * 優先順位 (Phase 1 現在): FS (system-config.json) + DB overlay (あれば)
 * Phase 2 で Supabase Vault に完全移行する際に DB を主ソースへ昇格させる。
 *
 * DB overlay は loadSystemConfigFromDB() が非同期にセットする。未ロード時は
 * FS のみを返すため、既存動作と後方互換。
 */
export function getConfig(): Record<string, string> {
  const now = Date.now();
  if (_configCache && now < _configCache.expiry) return _configCache.data;

  const configPath = path.join(process.cwd(), 'system-config.json');
  let fsData: Record<string, string> = {};
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    fsData = raw.trim() ? JSON.parse(raw) : {};
  }

  // DB overlay がロード済みなら FS を上書き (DB が新しい値を持っている前提)
  const merged = _dbConfigOverlay
    ? { ...fsData, ..._dbConfigOverlay }
    : fsData;

  _configCache = { data: merged, expiry: now + CONFIG_CACHE_TTL_MS };
  return merged;
}

/** 設定キャッシュを強制破棄 (設定保存直後に呼ぶ) */
export function invalidateConfigCache() {
  _configCache = null;
}

/**
 * JSONB から読み出した値を生文字列へ安全に戻す。
 *
 * `upsertSystemConfigToDB` は `JSON.stringify(value)` を使って書き込むため、
 * 設定画面から既に `"abc"` のようにクォートを含んだ文字列を保存すると
 * DB 上では `"\"abc\""` と二重にラップされる。読み戻すと `"abc"` (クォート付き)
 * になり、HMAC 鍵や検証トークンとして使うと完全に不一致となる。
 * ここで最大 3 段まで `"..."` の包みを JSON.parse で剥がす。
 */
function unwrapDbValue(raw: unknown): string {
  let v: unknown = raw;
  for (let i = 0; i < 3; i++) {
    if (typeof v !== 'string') break;
    const trimmed = v.trim();
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
      try {
        v = JSON.parse(trimmed);
        continue;
      } catch {
        break;
      }
    }
    break;
  }
  if (typeof v === 'string') return v;
  // JSON.stringify(undefined) は undefined を返すため、string 型の戻り値保証のため
  // ?? '' でフォールバックする。
  return JSON.stringify(v) ?? '';
}

/**
 * 秘匿値 (App Secret / Verify Token 等) から不可視・制御文字および
 * 先頭末尾を囲むクォートを除去する。貼り付け時の BOM / ゼロ幅スペース /
 * 改行混入にも耐えるようにする。
 */
export function sanitizeSecret(v: string | null | undefined): string {
  if (!v) return '';
  let s = v.replace(/[\u0000-\u001F\u007F\u200B-\u200F\uFEFF]/g, '').trim();
  if (s.length >= 2) {
    const first = s[0];
    const last = s[s.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      s = s.slice(1, -1);
    }
  }
  return s;
}

/**
 * P1-4: system_config テーブルから値を読み込み DB overlay を更新する。
 * 非同期。失敗時は黙って諦める (既存挙動維持)。
 * 本関数はリクエストハンドラの最初に await なしで呼び出すことを想定。
 */
export async function loadSystemConfigFromDB(): Promise<void> {
  try {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data, error } = await supabase.from('system_config').select('key, value');
    if (error || !data) return;
    const overlay: Record<string, string> = {};
    for (const row of data as { key: string; value: unknown }[]) {
      overlay[row.key] = unwrapDbValue(row.value);
    }
    _dbConfigOverlay = overlay;
    _configCache = null; // 次回 getConfig でマージし直す
  } catch {
    /* DB 未接続/未マイグレーションでも既存動作を維持 */
  }
}

/**
 * P1-4: 設定値を DB に書き込む (UPSERT)。
 * FS (system-config.json) への書き込みは settings/route.ts 側の既存実装に任せ、
 * ここでは DB だけを更新する。
 * 失敗しても例外を投げない (settings API の呼び出しを壊さない)。
 */
export async function upsertSystemConfigToDB(entries: Record<string, string>): Promise<void> {
  try {
    const supabase = getSupabase();
    if (!supabase) return;
    const rows = Object.entries(entries).map(([key, value]) => ({
      key,
      // 文字列は JSONB に string として格納 (JSON.stringify で "..." ラップ)
      value: JSON.stringify(value),
      is_secret: SECRET_KEYS.has(key),
    }));
    if (rows.length === 0) return;
    const { error } = await supabase.from('system_config').upsert(rows, { onConflict: 'key' });
    if (error) console.warn('[upsertSystemConfigToDB] failed:', error.message);
    // ローカルキャッシュも反映
    _dbConfigOverlay = { ..._dbConfigOverlay, ...entries };
    _configCache = null;
  } catch (e) {
    console.warn('[upsertSystemConfigToDB] exception:', e);
  }
}

/** 秘匿情報の可能性があるキー集合 (DB の is_secret フラグ付与用) */
const SECRET_KEYS = new Set<string>([
  'SUPABASE_SERVICE_ROLE_KEY',
  'META_ACCESS_TOKEN',
  'META_APP_SECRET',
  'META_TOKENS_JSON',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'DEEPSEEK_API_KEY',
  'GOOGLE_AI_STUDIO_API_KEY',
  'GOOGLE_VERTEX_CREDENTIALS',
  'TAVILY_API_KEY',
  'CRON_SECRET',
]);

export function getSupabase() {
  const config = getConfig();
  const url = sanitizeSecret(config.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = sanitizeSecret(config.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) return null;
  try {
    return createClient(url, key, { auth: { persistSession: false } });
  } catch (err) {
    // シークレット情報はマスクして出力（先頭4文字＋長さのみ）
    const maskedUrl = url ? `${url.slice(0, 4)}****(len=${url.length})` : 'empty';
    const maskedKey = key ? `${key.slice(0, 4)}****(len=${key.length})` : 'empty';
    console.error(`[getSupabase] initialize error: typeOfUrl=${typeof url}, url=${maskedUrl}, typeOfKey=${typeof key}, key=${maskedKey}`, err instanceof Error ? err.message : String(err));
    return null;
  }
}

/**
 * P2-2: テナント単位の暗号化済みトークンを取得する (async)。
 *
 * tenant/group の完全一致のみ。欠落・DB不在・復号失敗は安全側に倒して null。
 */
export async function getTenantMetaToken(
  tenantId: string,
  groupKey: string | null | undefined,
  config?: Record<string, string>,
): Promise<string | null> {
  void config;
  if (!tenantId || !groupKey) return null;
  try {
    const supabase = getSupabase();
    if (supabase && tenantId) {
      const query = supabase
        .from('tenant_meta_tokens')
        .select('token_ciphertext, encryption_version')
        .eq('tenant_id', tenantId)
        .eq('group_key', groupKey);
      const { data, error } = await query.limit(1).maybeSingle();
      if (!error && data?.token_ciphertext) {
        // 遅延読み込みして循環依存を回避
        const { decryptToken } = await import('./crypto');
        try {
          return decryptToken(data.token_ciphertext);
        } catch (e) {
          console.warn('[getTenantMetaToken] token decryption failed');
        }
      }
    }
  } catch (e) {
    console.warn('[getTenantMetaToken] token lookup failed');
  }
  return null;
}

/** アカウント所属を確認して、そのアカウント専用トークンを解決する。 */
export async function resolveAccountMetaToken(
  supabase: ReturnType<typeof getSupabase>, accountId: string, tenantId: string,
): Promise<string | null> {
  if (!supabase || !accountId || !tenantId) return null;
  const { data: account, error } = await supabase.from('accounts')
    .select('tenant_id, token_group_id, page_access_token_encrypted')
    .eq('instagram_id', accountId).eq('tenant_id', tenantId).maybeSingle();
  if (error || !account) return null;
  if (account.tenant_id && account.token_group_id) {
    const grouped = await getTenantMetaToken(account.tenant_id, account.token_group_id);
    if (grouped) return grouped;
  }
  if (!account.page_access_token_encrypted) return null;
  try {
    const { decryptToken } = await import('./crypto');
    return decryptToken(account.page_access_token_encrypted);
  } catch {
    console.warn('[resolveAccountMetaToken] account token decryption failed');
    return null;
  }
}

/** Instagram Graph API のトークン単位 1 時間 Rate Limit 安全閾値 (Meta 上限 200 の 90%) */
export const RATE_LIMIT_THRESHOLD_PER_HOUR = 180;

/**
 * P1-2: 投稿前の Rate Limit チェック
 * -------------------------------------------------------------
 * 直近 1 時間の api_request_log に記録された request_count を
 * token_group_id 単位で集計し、想定消費 projectedCalls を加算して
 * 上限 (RATE_LIMIT_THRESHOLD_PER_HOUR) を超えそうなら投稿を見送る。
 *
 * tokenGroupId が null (シングルトークン運用) の場合は
 * token_group_id IS NULL で集計する。
 *
 * 戻り値:
 *   allowed: true  → 投稿可
 *   allowed: false → スキップ推奨 (reason に理由)
 */
export async function checkPublishRateLimit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  tokenGroupId: string | null,
  projectedCalls: number,
): Promise<{ allowed: boolean; used: number; threshold: number; reason?: string }> {
  try {
    const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
    let query = supabase
      .from('api_request_log')
      .select('request_count')
      .gte('created_at', oneHourAgo);

    if (tokenGroupId) {
      query = query.eq('token_group_id', tokenGroupId);
    } else {
      query = query.is('token_group_id', null);
    }

    const { data, error } = await query;
    if (error) {
      // 集計失敗時は安全側: 投稿許可 (既存挙動を壊さない)
      console.warn('[checkPublishRateLimit] 集計失敗。スキップせず続行:', error.message);
      return { allowed: true, used: 0, threshold: RATE_LIMIT_THRESHOLD_PER_HOUR };
    }

    const used = (data || []).reduce(
      (sum: number, row: { request_count: number | null }) => sum + (row.request_count || 0),
      0,
    );

    if (used + projectedCalls > RATE_LIMIT_THRESHOLD_PER_HOUR) {
      return {
        allowed: false,
        used,
        threshold: RATE_LIMIT_THRESHOLD_PER_HOUR,
        reason: `Rate Limit 保護: 直近1時間で ${used} 回消費済み (閾値 ${RATE_LIMIT_THRESHOLD_PER_HOUR})`,
      };
    }

    return { allowed: true, used, threshold: RATE_LIMIT_THRESHOLD_PER_HOUR };
  } catch (err) {
    console.warn('[checkPublishRateLimit] 例外発生。スキップせず続行:', err);
    return { allowed: true, used: 0, threshold: RATE_LIMIT_THRESHOLD_PER_HOUR };
  }
}

/**
 * 動画のアップロード状態をポーリング（Reels用）
 * 指数バックオフ: 初回2秒、×1.5倍、上限8秒、maxRetries=20で合計約150秒ポーリング
 */
export async function waitForVideoReady(containerId: string, token: string, maxRetries = 20): Promise<{ ready: boolean; calls: number; errorDetail?: string }> {
  let calls = 0;
  const BASE_DELAY = 2000;
  const MAX_DELAY = 8000;

  for (let i = 0; i < maxRetries; i++) {
    const delay = Math.min(BASE_DELAY * Math.pow(1.5, i), MAX_DELAY);
    await new Promise(r => setTimeout(r, delay));
    const res = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${containerId}?fields=status_code,status&access_token=${token}`
    );
    calls++;
    const data = await res.json();
    console.log(`[waitForVideoReady] attempt=${i+1}/${maxRetries} containerId=${containerId} status_code=${data.status_code} status=${data.status || 'N/A'}`);
    if (data.status_code === 'FINISHED') return { ready: true, calls };
    if (data.status_code === 'ERROR') {
      console.error(`[waitForVideoReady] ERROR detected: ${JSON.stringify(data)}`);
      return { ready: false, calls, errorDetail: data.status || 'Instagram側で動画処理エラー' };
    }
  }
  return { ready: false, calls };
}

/**
 * AI生成ラベル（AI情報ラベル）を付与すべきアカウントかどうか。
 *
 * Metaは2026-12-02に写実AI画像へ開示義務を拡大し、未開示の写実AIは
 * おすすめ（Explore/Reels/Feed）の対象外になる。一方でラベル付きは
 * 公式には降格されない。本人の決定（2026-12-05）により、AIペルソナ
 * アカウントの投稿にはコンテナ作成時に is_ai_generated=true を付ける。
 *
 * 対象は system-config の AI_LABEL_IG_USER_IDS（カンマ区切りの
 * Instagram ユーザーID）に列挙されたアカウントのみ。他アカウントの
 * 投稿には付けない。新規ペルソナを登録したらそのIDをここへ追加すること。
 */
export function isAiGeneratedLabelEnabled(igUserId: string): boolean {
  const raw = getConfig()['AI_LABEL_IG_USER_IDS'] || '';
  if (!raw) return false;
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(igUserId);
}

/**
 * Instagram Graph API でメディアを投稿する
 * 画像: image_url → media_publish
 * 動画: video_url (REELS) → ポーリング → media_publish
 */
export async function publishMedia(
  igUserId: string,
  token: string,
  fileUrl: string,
  contentType: string,
  caption: string,
  placement: 'feed' | 'reels' | 'story' = 'feed'
): Promise<{ success: boolean; igMediaId?: string; error?: string; apiCalls: number }> {
  let apiCalls = 0;
  const isVideo = contentType.startsWith('video');
  
  // =========================================================
  // 【重要】Metaのドメインブロック回避ロジック (一時アップロード)
  // 自サーバーの public/uploads 配下に置かれたローカルURL (/uploads/ を含む) の場合、
  // Metaからのアクセスが404エラー連続によりスパム判定でブロックされることがあるため、
  // 一時的にSupabase Storageへ転送してから送信する。
  // （環境固有ドメインをハードコードせず、ローカルアップロードのパスで判定する）
  // =========================================================
  let finalUrlForMeta = fileUrl;
  let tempSupabaseFilename: string | null = null;
  const supabase = getSupabase();

  try {
    if (fileUrl.includes('/uploads/') && supabase) {
      try {
        const localFilename = fileUrl.split('/').pop();
        if (localFilename) {
          const localPath = path.join(process.cwd(), 'public', 'uploads', localFilename);
          const fileData = await fs.promises.readFile(localPath);
          tempSupabaseFilename = `temp_${Date.now()}_${localFilename}`;
          
          const blob = new Blob([fileData], { type: contentType });
          const { error: uploadErr } = await supabase.storage.from('media_storage').upload(tempSupabaseFilename, blob, { contentType });
          if (!uploadErr) {
            const { data } = supabase.storage.from('media_storage').getPublicUrl(tempSupabaseFilename);
            finalUrlForMeta = data.publicUrl;
            console.log(`[publishMedia] Domain block bypass: Uploaded temporary file to Supabase: ${finalUrlForMeta}`);
          }
        }
      } catch (e) {
        console.warn('[publishMedia] Temporary upload to Supabase failed, falling back to local URL:', e);
      }
    }

    // Step 1: コンテナ作成
    const containerParams = new URLSearchParams({ access_token: token, caption });

    if (placement === 'story') {
      // ストーリーズ投稿
      containerParams.set('media_type', 'STORIES');
      if (isVideo) {
        containerParams.set('video_url', finalUrlForMeta);
      } else {
        containerParams.set('image_url', finalUrlForMeta);
      }
    } else if (placement === 'reels') {
      // リール投稿（動画専用）
      containerParams.set('media_type', 'REELS');
      if (isVideo) {
        containerParams.set('video_url', finalUrlForMeta);
      } else {
        // 画像はリールに投稿不可 → フィード投稿にフォールバック
        console.warn(`[publishMedia] リール指定だが画像ファイルのためフィード投稿にフォールバック (account: ${igUserId})`);
        containerParams.set('image_url', finalUrlForMeta);
        containerParams.delete('media_type');
      }
    } else {
      // フィード投稿
      if (isVideo) {
        containerParams.set('video_url', finalUrlForMeta);
        containerParams.set('media_type', 'REELS'); // Meta仕様: 動画はREELS扱い
      } else {
        containerParams.set('image_url', finalUrlForMeta);
      }
    }

    // AI生成ラベル: 対象アカウントはコンテナ作成時に is_ai_generated=true を付与
    if (isAiGeneratedLabelEnabled(igUserId)) {
      containerParams.set('is_ai_generated', 'true');
    }

    const containerRes = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${igUserId}/media?${containerParams.toString()}`,
      { method: 'POST' }
    );
    apiCalls++;
    const containerData = await containerRes.json();
    if (containerData.error) {
      return { success: false, error: containerData.error.message, apiCalls };
    }
    const creationId = containerData.id;

    // Step 2: 動画の場合は処理完了を待つ
    if (isVideo) {
      const { ready, calls, errorDetail } = await waitForVideoReady(creationId, token);
      apiCalls += calls;
      if (!ready) {
        if (errorDetail) {
          return { success: false, error: `動画処理エラー: ${errorDetail}。再生成ボタンで動画を再変換してから再度お試しください。`, apiCalls };
        }
        // ポーリング合計時間を動的計算（BASE_DELAY=2s, ×1.5, MAX_DELAY=8s, maxRetries=20）
        const estSec = Math.round(calls * 6); // 平均約6秒/回で概算
        return { success: false, error: `動画処理タイムアウト（約${estSec}秒経過）。動画が大きすぎるか、Instagram側の処理が混雑しています。再生成ボタンで動画を再変換してから再度お試しください。`, apiCalls };
      }
    }

    // Step 3: 公開
    const publishParams = new URLSearchParams({
      creation_id: creationId,
      access_token: token,
    });
    const publishRes = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${igUserId}/media_publish?${publishParams.toString()}`,
      { method: 'POST' }
    );
    apiCalls++;
    const publishData = await publishRes.json();
    if (publishData.error) {
      return { success: false, error: publishData.error.message, apiCalls };
    }

    return { success: true, igMediaId: publishData.id, apiCalls };
    
  } finally {
    // 成功・失敗に関わらず、一時的にSupabaseへアップロードしたファイルを削除してクリーンアップする
    if (tempSupabaseFilename && supabase) {
      try {
        await supabase.storage.from('media_storage').remove([tempSupabaseFilename]);
        console.log(`[publishMedia] Cleaned up temporary Supabase file: ${tempSupabaseFilename}`);
      } catch (cleanupErr) {
        console.warn(`[publishMedia] Failed to cleanup temporary Supabase file ${tempSupabaseFilename}:`, cleanupErr);
      }
    }
  }
}


/**
 * 投稿公開直後に1コメント目（ファーストコメント）を投稿する。
 *
 * - 使用API: POST graph.facebook.com/{ver}/{IG_MEDIA_ID}/comments
 * - 必要権限: instagram_manage_comments
 * - 投稿に使ったアクセストークンをそのまま使用できる
 *
 * 失敗してもメイン投稿の成功は取り消さない設計のため、例外をスローせず
 * { success, error } 形式で返す。呼び出し元はログのみ記録して続行すること。
 */
export async function postFirstComment(
  mediaId: string,
  message: string,
  accessToken: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const params = new URLSearchParams({
      message,
      access_token: accessToken,
    });
    const res = await fetch(
      `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${mediaId}/comments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      }
    );
    const data = await res.json();

    if (data.error) {
      const errMsg = `Meta APIエラー (${data.error.code || 'unknown'}): ${data.error.message}`;
      console.warn(`[postFirstComment] 失敗 mediaId=${mediaId}:`, errMsg);
      return { success: false, error: errMsg };
    }

    console.log(`[postFirstComment] 成功 mediaId=${mediaId} commentId=${data.id}`);
    return { success: true };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn(`[postFirstComment] 例外 mediaId=${mediaId}:`, errMsg);
    return { success: false, error: errMsg };
  }
}

/**
 * Instagram Graph API でカルーセル投稿を行う
 * 1. 各メディアの子コンテナ作成 (is_carousel_item=true)
 * 2. 動画の子コンテナはポーリングで処理完了を待つ
 * 3. 親コンテナ作成 (media_type=CAROUSEL, children=子ID群)
 * 4. 親コンテナもポーリングで FINISHED を待つ
 * 5. 公開 (media_publish)
 */
export async function publishCarousel(
  igUserId: string,
  token: string,
  items: Array<{ fileUrl: string; contentType: string }>,
  caption: string
): Promise<{ success: boolean; igMediaId?: string; error?: string; apiCalls: number }> {
  let apiCalls = 0;

  // バリデーション: 2-10枚
  if (items.length < 2 || items.length > 10) {
    return { success: false, error: `カルーセルには2〜10枚のメディアが必要です（現在: ${items.length}枚）`, apiCalls: 0 };
  }

  // 全アイテムに有効なURLがあるか確認
  const invalidItems = items.filter(item => !item.fileUrl);
  if (invalidItems.length > 0) {
    return { success: false, error: `有効なメディアURLが不足しています（${invalidItems.length}件が空）`, apiCalls: 0 };
  }

  // Step 1: 子コンテナを作成（並列実行）
  const childResults = await Promise.all(
    items.map(async (item) => {
      const isVideo = item.contentType.startsWith('video');
      const params = new URLSearchParams({
        access_token: token,
        is_carousel_item: 'true',
      });
      // カルーセル子の動画には media_type を設定しない（is_carousel_item + video_url のみ）
      if (isVideo) {
        params.set('video_url', item.fileUrl);
      } else {
        params.set('image_url', item.fileUrl);
      }

      const res = await fetch(
        `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${igUserId}/media?${params.toString()}`,
        { method: 'POST' }
      );
      const data = await res.json();
      return { data, isVideo };
    })
  );
  apiCalls += items.length;

  // 子コンテナ作成エラーチェック
  for (let i = 0; i < childResults.length; i++) {
    if (childResults[i].data.error) {
      return {
        success: false,
        error: `カルーセル ${i + 1}番目のメディアコンテナ作成失敗: ${childResults[i].data.error.message}`,
        apiCalls,
      };
    }
  }

  const childIds = childResults.map(r => r.data.id);

  // Step 2: 動画の子コンテナはポーリングで処理完了を待つ
  for (let i = 0; i < childResults.length; i++) {
    if (childResults[i].isVideo) {
      const { ready, calls } = await waitForVideoReady(childIds[i], token);
      apiCalls += calls;
      if (!ready) {
        return {
          success: false,
          error: `カルーセル ${i + 1}番目の動画処理がタイムアウトしました`,
          apiCalls,
        };
      }
    }
  }

  // Step 3: 親コンテナ作成
  const carouselParams = new URLSearchParams({
    access_token: token,
    media_type: 'CAROUSEL',
    children: childIds.join(','),
    caption,
  });

  // AI生成ラベルは親コンテナにのみ付ける（子コンテナに付けると
  // Meta側でエラー code 100 / subcode 2207100 になるため付けない）
  if (isAiGeneratedLabelEnabled(igUserId)) {
    carouselParams.set('is_ai_generated', 'true');
  }

  const carouselRes = await fetch(
    `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${igUserId}/media?${carouselParams.toString()}`,
    { method: 'POST' }
  );
  apiCalls++;
  const carouselData = await carouselRes.json();
  if (carouselData.error) {
    return { success: false, error: `カルーセルコンテナ作成失敗: ${carouselData.error.message}`, apiCalls };
  }
  const carouselContainerId = carouselData.id;

  // Step 4: 親コンテナもポーリングが必要（画像のみでも）
  const { ready: parentReady, calls: parentCalls } = await waitForVideoReady(carouselContainerId, token);
  apiCalls += parentCalls;
  if (!parentReady) {
    return { success: false, error: 'カルーセルコンテナの処理がタイムアウトしました', apiCalls };
  }

  // Step 5: 公開
  const publishParams = new URLSearchParams({
    creation_id: carouselContainerId,
    access_token: token,
  });
  const publishRes = await fetch(
    `https://graph.facebook.com/${INSTAGRAM_API_VERSION}/${igUserId}/media_publish?${publishParams.toString()}`,
    { method: 'POST' }
  );
  apiCalls++;
  const publishData = await publishRes.json();
  if (publishData.error) {
    return { success: false, error: `カルーセル公開失敗: ${publishData.error.message}`, apiCalls };
  }

  return { success: true, igMediaId: publishData.id, apiCalls };
}
