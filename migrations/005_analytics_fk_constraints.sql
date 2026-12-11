-- =====================================================
-- 005: 分析テーブルに外部キー制約を追加
-- account_id → accounts.instagram_id への参照整合性
-- アカウント削除時にインサイトデータも自動削除 (CASCADE)
-- =====================================================

-- accounts.instagram_id に UNIQUE 制約を追加（FK参照元として必要）
-- 既に存在する場合は無視 (IF NOT EXISTS)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_instagram_id_unique'
  ) THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_instagram_id_unique UNIQUE (instagram_id);
  END IF;
END $$;

-- account_insights_daily.account_id → accounts.instagram_id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_account_insights_daily_account'
  ) THEN
    ALTER TABLE account_insights_daily
      ADD CONSTRAINT fk_account_insights_daily_account
      FOREIGN KEY (account_id) REFERENCES accounts(instagram_id)
      ON DELETE CASCADE;
  END IF;
END $$;

-- media_insights.account_id → accounts.instagram_id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_media_insights_account'
  ) THEN
    ALTER TABLE media_insights
      ADD CONSTRAINT fk_media_insights_account
      FOREIGN KEY (account_id) REFERENCES accounts(instagram_id)
      ON DELETE CASCADE;
  END IF;
END $$;
