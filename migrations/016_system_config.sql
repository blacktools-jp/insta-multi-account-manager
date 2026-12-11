-- ============================================================
-- 016: system_config テーブル
-- P1-4: system-config.json (FS平文) を DB に移管する第一歩
--
-- 設計方針:
--  - key/value の単純 KV 構造 (既存 system-config.json と互換)
--  - value は JSONB (文字列は "..." で格納)
--  - RLS: service_role のみ読み書き可
--  - 既存 system-config.json は Phase 1 では残し、DB が正の源、FS はフォールバック
--  - 暗号化は Phase 2 で Supabase Vault を用いて導入予定
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP
CREATE TABLE IF NOT EXISTS public.system_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT 'null'::jsonb,
  -- 将来の Vault 化に備えた is_secret フラグ (現時点では参考情報)
  is_secret BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_system_config_updated_at
  ON public.system_config (updated_at DESC);

-- RLS
ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_system_config" ON public.system_config;
CREATE POLICY "service_role_all_system_config" ON public.system_config
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- updated_at 自動更新トリガ
CREATE OR REPLACE FUNCTION public.tg_system_config_set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS tr_system_config_updated_at ON public.system_config;
CREATE TRIGGER tr_system_config_updated_at
  BEFORE UPDATE ON public.system_config
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_system_config_set_updated_at();

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- DROP TRIGGER IF EXISTS tr_system_config_updated_at ON public.system_config;
-- DROP FUNCTION IF EXISTS public.tg_system_config_set_updated_at();
-- DROP POLICY IF EXISTS "service_role_all_system_config" ON public.system_config;
-- DROP INDEX IF EXISTS idx_system_config_updated_at;
-- DROP TABLE IF EXISTS public.system_config;
-- ============================================================
