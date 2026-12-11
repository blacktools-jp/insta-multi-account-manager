-- ============================================================
-- 027: accounts テーブルに OAuth / Webhook 関連カラムを追加
-- Phase A: 完全無人化 (OAuth 自動ログイン + Webhook 自動購読) の土台
--
-- 設計方針:
--   - 追加のみ、既存カラム・既存データは一切破壊しない
--   - すべて NULL 許容で既存 INSERT を壊さない
--   - page_access_token_encrypted は AES-256-GCM 暗号化済み base64 文字列
--     (migration 018 と同一方式。鍵は CONFIG_ENCRYPTION_KEY)
--   - oauth_migrated_at が NULL のアカウントは従来の META_TOKENS_JSON 経路を使う
--     → getMetaToken() のフォールバックと組み合わせて段階移行可能
--
-- ロールバック:
--   動作確認 (Phase B) 後に Phase C で不要なら末尾 DOWN を手動実行。
--   追加のみなので、UP 単体で既存機能を壊さない。
-- ============================================================

-- UP
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS page_id                      TEXT,
  ADD COLUMN IF NOT EXISTS page_access_token_encrypted  TEXT,
  ADD COLUMN IF NOT EXISTS app_scoped_user_id           TEXT,
  ADD COLUMN IF NOT EXISTS token_expires_at             TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS webhook_subscribed_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS webhook_subscribed_fields    TEXT[],
  ADD COLUMN IF NOT EXISTS oauth_migrated_at            TIMESTAMPTZ;

-- page_id は Meta API 側で一意であり得るため index を貼る (NULL 許容のため部分 index)
CREATE INDEX IF NOT EXISTS idx_accounts_page_id
  ON public.accounts (page_id)
  WHERE page_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_accounts_oauth_migrated
  ON public.accounts (oauth_migrated_at)
  WHERE oauth_migrated_at IS NOT NULL;

-- ============================================================
-- DOWN (Phase C で不要と判断したら手動実行)
-- ------------------------------------------------------------
-- DROP INDEX IF EXISTS public.idx_accounts_oauth_migrated;
-- DROP INDEX IF EXISTS public.idx_accounts_page_id;
-- ALTER TABLE public.accounts
--   DROP COLUMN IF EXISTS oauth_migrated_at,
--   DROP COLUMN IF EXISTS webhook_subscribed_fields,
--   DROP COLUMN IF EXISTS webhook_subscribed_at,
--   DROP COLUMN IF EXISTS token_expires_at,
--   DROP COLUMN IF EXISTS app_scoped_user_id,
--   DROP COLUMN IF EXISTS page_access_token_encrypted,
--   DROP COLUMN IF EXISTS page_id;
-- ============================================================
