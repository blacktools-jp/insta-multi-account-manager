-- =====================================================
-- 004: 分析(アナリティクス)テーブル追加
-- アカウント日次インサイト + 投稿別インサイト
-- =====================================================

-- ─────────────────────────────────────────────
-- 1. アカウント日次インサイト
-- Instagram Graph API /{ig-user-id}/insights から取得した日次データを蓄積
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_insights_daily (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id TEXT NOT NULL,           -- accounts.instagram_id
  date DATE NOT NULL,                 -- 対象日 (JST)
  followers_count INTEGER DEFAULT 0,  -- フォロワー数
  follows_count INTEGER DEFAULT 0,    -- フォロー数
  media_count INTEGER DEFAULT 0,      -- 投稿数
  impressions INTEGER DEFAULT 0,      -- 日次インプレッション
  reach INTEGER DEFAULT 0,            -- 日次リーチ
  profile_views INTEGER DEFAULT 0,    -- プロフィール閲覧数
  website_clicks INTEGER DEFAULT 0,   -- ウェブサイトクリック
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(account_id, date)
);

CREATE INDEX IF NOT EXISTS idx_account_insights_account_date
  ON account_insights_daily(account_id, date DESC);

-- ─────────────────────────────────────────────
-- 2. 投稿別インサイト
-- Instagram Graph API /{ig-media-id}/insights から取得した投稿パフォーマンス
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS media_insights (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id TEXT NOT NULL,           -- accounts.instagram_id
  ig_media_id TEXT NOT NULL,          -- InstagramメディアID
  media_type TEXT,                    -- IMAGE, VIDEO, CAROUSEL_ALBUM
  caption TEXT,
  permalink TEXT,                     -- Instagram投稿URL
  thumbnail_url TEXT,
  posted_at TIMESTAMPTZ,              -- Instagram上の投稿日時
  impressions INTEGER DEFAULT 0,
  reach INTEGER DEFAULT 0,
  likes INTEGER DEFAULT 0,
  comments INTEGER DEFAULT 0,
  saves INTEGER DEFAULT 0,
  shares INTEGER DEFAULT 0,
  video_views INTEGER DEFAULT 0,
  plays INTEGER DEFAULT 0,
  engagement_rate REAL DEFAULT 0,     -- (likes+comments+saves+shares) / reach * 100
  fetched_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(ig_media_id)
);

CREATE INDEX IF NOT EXISTS idx_media_insights_account_posted
  ON media_insights(account_id, posted_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_insights_engagement
  ON media_insights(account_id, engagement_rate DESC);
