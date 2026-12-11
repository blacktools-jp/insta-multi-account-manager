-- ============================================================
-- 010: インサイト収集ジョブキューテーブル
-- Rate Limit対策: 非同期キュー化により1分1アカウントずつ処理
-- ============================================================

CREATE TABLE IF NOT EXISTS insight_job_queue (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(instagram_id) ON DELETE CASCADE,
  token_group_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
    -- pending: 未処理
    -- processing: 処理中
    -- completed: 完了
    -- failed: 失敗
  priority INTEGER NOT NULL DEFAULT 0,  -- 0=cron(通常), 1=manual(優先)
  triggered_by TEXT NOT NULL DEFAULT 'cron',  -- 'cron' or 'manual'
  collect_days INTEGER NOT NULL DEFAULT 3,  -- メディア取得対象日数
  error_message TEXT,
  api_calls_used INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

-- 同一アカウントに pending/processing が2つ以上できない部分UNIQUEインデックス
CREATE UNIQUE INDEX idx_active_job_per_account
  ON insight_job_queue (account_id)
  WHERE status IN ('pending', 'processing');

-- キュー消化時の検索用（優先度降順→作成日昇順）
CREATE INDEX idx_job_queue_status_priority
  ON insight_job_queue (status, priority DESC, created_at ASC);

-- RLS
ALTER TABLE insight_job_queue ENABLE ROW LEVEL SECURITY;
CREATE POLICY "service_role_all" ON insight_job_queue
  FOR ALL USING (auth.role() = 'service_role');
