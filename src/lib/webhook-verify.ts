/**
 * Meta Webhook の HMAC-SHA256 署名検証
 *
 * Meta は POST /webhook に `X-Hub-Signature-256: sha256=<hex>` ヘッダを付与し、
 * request body (UTF-8 raw bytes) を INSTAGRAM_APP_SECRET で HMAC-SHA256 した
 * 16進小文字を値として送ってくる。Next.js のハンドラ側は JSON.parse より前に
 * req.text() で取得した raw string をそのまま検証対象に渡すこと。
 *
 * 設計方針:
 *   - APP_SECRET 未設定 or signature ヘッダ欠落は「検証不能」として false を返す。
 *     呼び出し元で 403 を返す責務を持たせる（安易に true を返さない）。
 *   - 比較は timingSafeEqual で行いタイミング攻撃を防ぐ。
 */
import crypto from 'crypto';

/**
 * Webhook 署名を検証する。
 * @param rawBody  リクエスト body をそのまま文字列化したもの（JSON.parse 前）
 * @param signatureHeader  X-Hub-Signature-256 ヘッダ値（例: "sha256=abc123..."）
 * @param appSecret  Meta App Secret（空文字は不正値として扱う）
 * @returns 検証成功なら true
 */
export function verifyHubSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string | null | undefined,
): boolean {
  if (!appSecret) return false;
  if (!signatureHeader) return false;

  const match = /^sha256=([0-9a-f]+)$/i.exec(signatureHeader.trim());
  if (!match) return false;
  const received = match[1].toLowerCase();

  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex');

  // 長さが違うと timingSafeEqual は例外を投げるので事前チェック
  if (expected.length !== received.length) return false;

  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, 'utf8'),
      Buffer.from(received, 'utf8'),
    );
  } catch {
    return false;
  }
}

/** Meta webhook verify_token の一定時間比較 */
export function verifyWebhookToken(received: string, expected: string): boolean {
  if (!received || !expected) return false;
  const a = crypto.createHash('sha256').update(received).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b) && received.length === expected.length;
}
