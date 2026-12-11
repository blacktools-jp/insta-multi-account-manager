-- =====================================================
-- 025: 定期レポートテーブル
--
-- 背景:
--   週次・月次レポートを cron で自動生成し、画面閲覧＋CSV ダウンロードを提供する。
--   メール送信・PDF出力は現行スコープ外。
--
-- 変化:
--   report_type ('weekly'/'monthly') × period_start × account_id (NULL=全体) で一意。
--   KPI や top_posts は JSONB に整形済みで保存し、画面表示は再集計不要に。
--   summary はルールベースで生成した短文（AI呼び出し不要）。
--
-- テスト:
--   POST /api/reports {type:'weekly', periodStart, periodEnd} → status=ready で1行追加。
--   GET /api/reports?type=weekly で一覧が返る。
-- =====================================================

CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE SET NULL,
  account_id VARCHAR NULL,  -- NULL = 全アカウント集計
  report_type TEXT NOT NULL CHECK (report_type IN ('weekly','monthly')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','failed')),
  kpi JSONB,
  top_posts JSONB,
  summary TEXT,
  error_message TEXT,
  generated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (account_id, report_type, period_start)
);

CREATE INDEX IF NOT EXISTS idx_reports_type_period
  ON public.reports(report_type, period_start DESC);

CREATE INDEX IF NOT EXISTS idx_reports_tenant
  ON public.reports(tenant_id);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_reports" ON public.reports;
CREATE POLICY "service_role_reports" ON public.reports
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ─── DOWN ─────────────────────────────────────────────
-- DROP POLICY IF EXISTS "service_role_reports" ON public.reports;
-- DROP INDEX IF EXISTS idx_reports_tenant;
-- DROP INDEX IF EXISTS idx_reports_type_period;
-- DROP TABLE IF EXISTS public.reports;
