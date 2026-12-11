-- ============================================================
-- マイグレーション: instagram_accounts に webhook_api_key を追加
-- 実行先: Supabase ダッシュボード > SQL Editor
--
-- 目的:
--   外部システム（ローカルPC等の動画生成ワーカー）から安全に
--   指定されたアカウントのライブラリへメディアを追加・連携するための
--   アカウント固有の認証キーを持たせる。
-- ============================================================

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS webhook_api_key uuid UNIQUE DEFAULT gen_random_uuid();
