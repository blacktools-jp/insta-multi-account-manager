-- ============================================================
-- マイグレーション: media_library にエラーメッセージカラムを追加
-- 実行先: Supabase ダッシュボード > SQL Editor
--
-- 目的:
--   Cron自動投稿や手動投稿で失敗した場合のエラー内容を
--   media_library 側にも保持し、アカウント管理画面から
--   失敗原因を確認できるようにする。
-- ============================================================

ALTER TABLE media_library
  ADD COLUMN IF NOT EXISTS error_message text;

ALTER TABLE media_library
  ADD COLUMN IF NOT EXISTS failed_at timestamp with time zone;
