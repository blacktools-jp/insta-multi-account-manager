-- ============================================================
-- 010: インサイト収集ジョブキューテーブル
-- Supabase SQL Editor で実行してください
-- ============================================================

CREATE TABLE IF NOT EXISTS insight_job_queue (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(instagram_id) ON DELETE CASCADE,
  token_group_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  priority INTEGER NOT NULL DEFAULT 0,
  triggered_by TEXT NOT NULL DEFAULT 'cron',
  collect_days INTEGER NOT NULL DEFAULT 3,
  error_message TEXT,
  api_calls_used INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_active_job_per_account
  ON insight_job_queue (account_id)
  WHERE status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS idx_job_queue_status_priority
  ON insight_job_queue (status, priority DESC, created_at ASC);

ALTER TABLE insight_job_queue ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'service_role_all' AND tablename = 'insight_job_queue') THEN
    CREATE POLICY "service_role_all" ON insight_job_queue
      FOR ALL USING (auth.role() = 'service_role');
  END IF;
END $$;
