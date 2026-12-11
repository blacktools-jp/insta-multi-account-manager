-- =====================================================
-- 006: APIリクエストロ��テーブル
-- Instagram Graph APIのリクエスト回数を収集ごとに記録
-- =====================================================

CREATE TABLE IF NOT EXISTS api_request_log (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  triggered_by TEXT NOT NULL DEFAULT 'manual',  -- 'cron' or 'manual'
  request_count INTEGER NOT NULL DEFAULT 0,     -- APIリクエスト回数
  accounts_processed INTEGER NOT NULL DEFAULT 0, -- 処理アカウント数
  accounts_succeeded INTEGER NOT NULL DEFAULT 0, -- 成功アカウント数
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_request_log_created
  ON api_request_log(created_at DESC);

-- =====================================================
-- RLS (Row Level Security) 設定
-- バックエンド/Cron (service_role) からのアクセスのみを許可
-- =====================================================

ALTER TABLE api_request_log ENABLE ROW LEVEL SECURITY;

-- 既存ポリシーがあれば削除（重複エラー防止）
DROP POLICY IF EXISTS "Enable ALL for service-role only" ON api_request_log;

CREATE POLICY "Enable ALL for service-role only" ON api_request_log
  AS PERMISSIVE FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
