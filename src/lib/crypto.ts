/**
 * P2-2: 秘匿情報 (Meta API トークン等) のアプリ層暗号化ヘルパー
 * ---------------------------------------------------------------
 * 仕様:
 *   - アルゴリズム: AES-256-GCM (認証付き暗号)
 *   - 鍵: 環境変数 CONFIG_ENCRYPTION_KEY
 *        32 byte を 64 桁 hex または 44 文字 base64 で指定
 *   - 暗号文フォーマット: base64( iv(12) || authTag(16) || ciphertext )
 *   - encryption_version = 1 (鍵ローテ/アルゴリズム切替時に昇格)
 *
 * 鍵の生成例 (サーバー側 PowerShell / bash):
 *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 *
 * 鍵の配布:
 *   アプリの .env.local に
 *     CONFIG_ENCRYPTION_KEY=<hex_or_base64>
 *   を追記して アプリを再起動。
 *
 * 鍵を紛失すると暗号化済みトークンは復号不可になるため、必ず
 *   - 安全な場所にエスクロー
 *   - Supabase Dashboard > Secrets 等にもバックアップ
 */
import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // GCM 推奨
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32; // AES-256

/** 環境変数から鍵を取得する (hex 64桁 or base64) */
function loadKey(): Buffer {
  const raw = process.env.CONFIG_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('CONFIG_ENCRYPTION_KEY is not set in environment.');
  }

  // hex (64桁)
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  // base64 (44文字 or パディングありなし)
  try {
    const buf = Buffer.from(raw, 'base64');
    if (buf.length === KEY_LENGTH) return buf;
  } catch {
    /* fallthrough */
  }

  throw new Error(
    `CONFIG_ENCRYPTION_KEY must be 32 bytes (64-char hex or 44-char base64). Got length=${raw.length}.`,
  );
}

/**
 * 平文トークンを AES-256-GCM で暗号化する。
 * 戻り値: base64( iv(12) || authTag(16) || ciphertext )
 */
export function encryptToken(plaintext: string): string {
  const key = loadKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString('base64');
}

/**
 * encryptToken() で暗号化された文字列を復号する。
 * 改ざん検出失敗 (authTag 不一致) や鍵不一致は throw する。
 */
export function decryptToken(cipherTextB64: string): string {
  const key = loadKey();
  const buf = Buffer.from(cipherTextB64, 'base64');
  if (buf.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
    throw new Error('Encrypted token is too short.');
  }
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ct = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
  return pt.toString('utf8');
}

/** 暗号化鍵が設定されているか (ヘルスチェック用) */
export function isEncryptionConfigured(): boolean {
  try {
    loadKey();
    return true;
  } catch {
    return false;
  }
}
