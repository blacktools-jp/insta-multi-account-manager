-- ============================================================
-- 015: api_request_log に token_group_id カラムを追加
-- P1-2: 投稿側 Rate Limit 管理のため、どのトークングループによる
-- APIリクエストかを記録できるようにする。
--
-- 既存行は NULL (従来の集計には影響なし)
-- 新規挿入時は cron/route.ts が token_group_id をセットする。
--
-- ロールバック: 末尾の DOWN セクションを実行
-- ============================================================

-- UP
ALTER TABLE api_request_log
  ADD COLUMN IF NOT EXISTS token_group_id TEXT;

-- 直近1時間のRate Limit計算用インデックス
CREATE INDEX IF NOT EXISTS idx_api_request_log_token_group_created
  ON api_request_log (token_group_id, created_at DESC);

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- DROP INDEX IF EXISTS idx_api_request_log_token_group_created;
-- ALTER TABLE api_request_log DROP COLUMN IF EXISTS token_group_id;
-- ============================================================
