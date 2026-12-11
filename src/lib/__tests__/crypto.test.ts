/** @jest-environment node */
/**
 * P2-2: crypto.ts (AES-256-GCM 暗号化ヘルパー) のユニットテスト
 */
import { encryptToken, decryptToken, isEncryptionConfigured } from '@/lib/crypto';

// テスト用の 32 byte 鍵 (hex 64桁)
const TEST_KEY_HEX = 'a'.repeat(64);

describe('src/lib/crypto', () => {
  const ORIGINAL_ENV = process.env.CONFIG_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.CONFIG_ENCRYPTION_KEY = TEST_KEY_HEX;
  });
  afterAll(() => {
    if (ORIGINAL_ENV === undefined) delete process.env.CONFIG_ENCRYPTION_KEY;
    else process.env.CONFIG_ENCRYPTION_KEY = ORIGINAL_ENV;
  });

  describe('encryptToken / decryptToken', () => {
    it('ラウンドトリップで元の平文を復元できる', () => {
      const plaintext = 'EAABsbCS1IPABO123example_meta_token';
      const cipher = encryptToken(plaintext);
      expect(cipher).not.toBe(plaintext);
      expect(cipher.length).toBeGreaterThan(plaintext.length);
      expect(decryptToken(cipher)).toBe(plaintext);
    });

    it('毎回 IV がランダムなので同じ平文でも暗号文は異なる', () => {
      const plaintext = 'same-plain-text';
      const c1 = encryptToken(plaintext);
      const c2 = encryptToken(plaintext);
      expect(c1).not.toBe(c2);
      expect(decryptToken(c1)).toBe(plaintext);
      expect(decryptToken(c2)).toBe(plaintext);
    });

    it('日本語/マルチバイト文字も正しく往復する', () => {
      const plaintext = 'トークン🔑テスト';
      expect(decryptToken(encryptToken(plaintext))).toBe(plaintext);
    });

    it('暗号文の authTag が改ざんされると復号が失敗する', () => {
      const cipher = encryptToken('sensitive');
      const buf = Buffer.from(cipher, 'base64');
      // authTag 領域 (IV(12) の直後) を 1 バイト反転
      buf[12] = buf[12] ^ 0xff;
      const tampered = buf.toString('base64');
      expect(() => decryptToken(tampered)).toThrow();
    });

    it('鍵が変わると復号できない', () => {
      const cipher = encryptToken('token');
      process.env.CONFIG_ENCRYPTION_KEY = 'b'.repeat(64);
      expect(() => decryptToken(cipher)).toThrow();
    });
  });

  describe('鍵形式バリデーション', () => {
    it('64桁 hex を受け付ける', () => {
      process.env.CONFIG_ENCRYPTION_KEY = 'f'.repeat(64);
      expect(isEncryptionConfigured()).toBe(true);
      expect(() => encryptToken('x')).not.toThrow();
    });

    it('base64 44文字 (32byte) を受け付ける', () => {
      const buf = Buffer.alloc(32, 0x42);
      process.env.CONFIG_ENCRYPTION_KEY = buf.toString('base64');
      expect(isEncryptionConfigured()).toBe(true);
      expect(() => encryptToken('x')).not.toThrow();
    });

    it('鍵未設定のとき isEncryptionConfigured() は false', () => {
      delete process.env.CONFIG_ENCRYPTION_KEY;
      expect(isEncryptionConfigured()).toBe(false);
      expect(() => encryptToken('x')).toThrow(/CONFIG_ENCRYPTION_KEY/);
    });

    it('長さ不正の鍵は拒否する', () => {
      process.env.CONFIG_ENCRYPTION_KEY = 'too-short';
      expect(isEncryptionConfigured()).toBe(false);
      expect(() => encryptToken('x')).toThrow();
    });
  });
});
