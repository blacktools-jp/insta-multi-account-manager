-- ============================================================
-- 034: accounts に Threads 投稿用カラムを追加
-- CLI / API 経由の Threads 投稿（TEXT / IMAGE）向け
--
-- 設計:
--   - threads_user_id: Threads Graph API のユーザー ID
--   - threads_access_token_encrypted: AES-256-GCM 暗号化済みトークン
--     (migration 027 の page_access_token_encrypted と同方式)
--   - NULL 許容で既存 INSERT / IG 投稿を壊さない
--
-- ロールバック:
--   ALTER TABLE public.accounts
--     DROP COLUMN IF EXISTS threads_access_token_encrypted,
--     DROP COLUMN IF EXISTS threads_user_id;
-- ============================================================

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS threads_user_id TEXT,
  ADD COLUMN IF NOT EXISTS threads_access_token_encrypted TEXT;

CREATE INDEX IF NOT EXISTS idx_accounts_threads_user_id
  ON public.accounts (threads_user_id)
  WHERE threads_user_id IS NOT NULL;
