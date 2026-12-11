-- AI バイラル投稿生成システム用テーブル
-- personas: アカウントごとのキャラ設定
-- ai_generations: AI生成履歴
-- competitor_accounts: 競合アカウント管理

-- 1. ペルソナ（アカウントごとのキャラ設定）
CREATE TABLE IF NOT EXISTS personas (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  account_ids TEXT[] NOT NULL DEFAULT '{}',
  first_person TEXT DEFAULT '',
  writing_style TEXT DEFAULT '',
  endings TEXT[] DEFAULT '{}',
  ng_expressions TEXT[] DEFAULT '{}',
  "values" TEXT DEFAULT '',
  target_audience TEXT DEFAULT '',
  themes TEXT[] DEFAULT '{}',
  cta_style TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- updated_at自動更新トリガー
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
   NEW.updated_at = NOW();
   RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_personas_updated_at
BEFORE UPDATE ON personas
FOR EACH ROW
EXECUTE PROCEDURE update_updated_at_column();

-- 2. AI生成履歴
CREATE TABLE IF NOT EXISTS ai_generations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id VARCHAR NOT NULL,
  theme TEXT NOT NULL,
  post_type VARCHAR NOT NULL,
  tone VARCHAR,
  ai_provider VARCHAR NOT NULL DEFAULT 'anthropic',
  ai_model VARCHAR NOT NULL DEFAULT 'claude-sonnet-4-6',
  research_data JSONB,
  generated_patterns JSONB NOT NULL,
  selected_pattern INTEGER,
  media_library_id UUID,
  ig_media_id VARCHAR,
  performance JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. 競合アカウント管理
CREATE TABLE IF NOT EXISTS competitor_accounts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id VARCHAR NOT NULL,
  competitor_username VARCHAR NOT NULL,
  competitor_ig_id VARCHAR,
  last_fetched_at TIMESTAMPTZ,
  cached_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(account_id, competitor_username)
);

-- RLSポリシー（service_role用）
ALTER TABLE personas ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_personas" ON personas FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_role_ai_generations" ON ai_generations FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_role_competitor_accounts" ON competitor_accounts FOR ALL TO service_role USING (true) WITH CHECK (true);

-- インデックス
CREATE INDEX IF NOT EXISTS idx_ai_generations_account_id ON ai_generations(account_id);
CREATE INDEX IF NOT EXISTS idx_ai_generations_created_at ON ai_generations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_competitor_accounts_account_id ON competitor_accounts(account_id);
