-- =====================================================
-- 024: 競合アカウントの時系列スナップショット
--
-- 背景:
--   既存の competitor_accounts.cached_data (JSONB) は最新1件しか保持しないため、
--   競合ベンチマーク画面でフォロワー数推移・投稿頻度推移を表示できない。
--
-- 変化:
--   日次 cron から 1 競合 = 1 行ずつスナップショットを積み上げる。
--   media_sample は直近30件を {type, timestamp, likes, comments, hashtags} にスリム化して保存し、
--   ハッシュタグ分析・時間帯分析・バズ率分析にも再利用する。
--
-- テスト:
--   Supabase SQL Editor で実行後、競合ベンチマーク画面で競合を登録し、
--   cron 手動実行で 1 行が追加されることを確認。
-- =====================================================

CREATE TABLE IF NOT EXISTS public.competitor_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competitor_id UUID NOT NULL REFERENCES public.competitor_accounts(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL,
  followers_count INTEGER,
  media_count INTEGER,
  avg_likes NUMERIC,
  avg_comments NUMERIC,
  media_sample JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(competitor_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_competitor_snapshots_comp_date
  ON public.competitor_snapshots(competitor_id, snapshot_date DESC);

ALTER TABLE public.competitor_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_competitor_snapshots" ON public.competitor_snapshots;
CREATE POLICY "service_role_competitor_snapshots" ON public.competitor_snapshots
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ─── DOWN ─────────────────────────────────────────────
-- DROP POLICY IF EXISTS "service_role_competitor_snapshots" ON public.competitor_snapshots;
-- DROP INDEX IF EXISTS idx_competitor_snapshots_comp_date;
-- DROP TABLE IF EXISTS public.competitor_snapshots;
