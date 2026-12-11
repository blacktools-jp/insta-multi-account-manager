-- media_library テーブルへ外部ワーカー(Remotion等)に渡すための動画編集パラメータ保存領域を追加
ALTER TABLE media_library
  ADD COLUMN IF NOT EXISTS video_parameters JSONB DEFAULT '{}'::jsonb;

-- APIからの検索効率向上のためインデックスを追加
CREATE INDEX IF NOT EXISTS idx_media_library_jobs
  ON media_library (status, content_type);

-- 2. RLSポリシーの明示的な再定義 (リンター警告解消)
-- 2-1. AI生成履歴 (ai_generations)
DROP POLICY IF EXISTS "service_role_ai_generations" ON ai_generations;
CREATE POLICY "service_role_ai_generations" ON ai_generations
  AS PERMISSIVE FOR ALL 
  TO service_role 
  USING (true) 
  WITH CHECK (true);

-- 2-2. 競合アカウント管理 (competitor_accounts)
DROP POLICY IF EXISTS "service_role_competitor_accounts" ON competitor_accounts;
CREATE POLICY "service_role_competitor_accounts" ON competitor_accounts
  AS PERMISSIVE FOR ALL 
  TO service_role 
  USING (true) 
  WITH CHECK (true);

-- 2-3. ペルソナ設定 (personas)
DROP POLICY IF EXISTS "service_role_personas" ON personas;
CREATE POLICY "service_role_personas" ON personas
  AS PERMISSIVE FOR ALL 
  TO service_role 
  USING (true) 
  WITH CHECK (true);
