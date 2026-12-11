-- =====================================================
-- 009: media_insights テーブルの欠損カラム追加
-- 過去のマイグレーションや手動作成時に不足していたカラムを補完します
-- ※ impressions, plays は Instagram Graph API v22.0 で廃止済みのため含めない
-- =====================================================

ALTER TABLE media_insights
ADD COLUMN IF NOT EXISTS ig_media_id TEXT,
ADD COLUMN IF NOT EXISTS media_type TEXT,
ADD COLUMN IF NOT EXISTS caption TEXT,
ADD COLUMN IF NOT EXISTS permalink TEXT,
ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
ADD COLUMN IF NOT EXISTS posted_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS reach INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS likes INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS comments INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS saves INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS shares INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS video_views INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS engagement_rate REAL DEFAULT 0,
ADD COLUMN IF NOT EXISTS fetched_at TIMESTAMPTZ DEFAULT NOW();

-- 制約が不足している場合に備えて ig_media_id に UNIQUE を追加
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'media_insights_ig_media_id_key'
  ) THEN
    ALTER TABLE media_insights ADD CONSTRAINT media_insights_ig_media_id_key UNIQUE (ig_media_id);
  END IF;
END $$;
