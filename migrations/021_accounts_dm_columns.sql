-- ============================================================
-- 021: accounts テーブルに DM 自動返信関連カラムを追加
-- DM自動返信機能（アカウント単位で会話方向性・遅延・返信上限を制御）
--
-- 設計方針:
--   - アカウント単位で独立したキャラ・ゴール・遅延幅・返信上限を保持
--   - 新規カラムはすべて NOT NULL でデフォルトを持たせ、既存行を破壊しない
--   - dm_auto_reply_enabled=false のままなら従来動作（DM無効）と等価
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS dm_auto_reply_enabled    boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dm_system_prompt         text,
  ADD COLUMN IF NOT EXISTS dm_goal                  text,
  ADD COLUMN IF NOT EXISTS dm_delay_min_minutes     integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS dm_delay_max_minutes     integer NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS dm_max_replies_per_thread integer NOT NULL DEFAULT 5;

-- CHECK 制約（即時送信ループ防止のため最小1分をガード）
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_dm_delay_min_check'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_dm_delay_min_check
      CHECK (dm_delay_min_minutes >= 1);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_dm_delay_max_check'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_dm_delay_max_check
      CHECK (dm_delay_max_minutes >= dm_delay_min_minutes);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_dm_max_replies_check'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_dm_max_replies_check
      CHECK (dm_max_replies_per_thread >= 1);
  END IF;
END $$;

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- ALTER TABLE public.accounts DROP CONSTRAINT IF EXISTS accounts_dm_max_replies_check;
-- ALTER TABLE public.accounts DROP CONSTRAINT IF EXISTS accounts_dm_delay_max_check;
-- ALTER TABLE public.accounts DROP CONSTRAINT IF EXISTS accounts_dm_delay_min_check;
-- ALTER TABLE public.accounts
--   DROP COLUMN IF EXISTS dm_max_replies_per_thread,
--   DROP COLUMN IF EXISTS dm_delay_max_minutes,
--   DROP COLUMN IF EXISTS dm_delay_min_minutes,
--   DROP COLUMN IF EXISTS dm_goal,
--   DROP COLUMN IF EXISTS dm_system_prompt,
--   DROP COLUMN IF EXISTS dm_auto_reply_enabled;
-- ============================================================
