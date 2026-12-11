-- ============================================================
-- 017: マルチテナント基盤の土台
-- P2-1: tenants テーブル新設 + 主要テーブルへの tenant_id 追加
--
-- 設計方針:
--   1. 現段階では RLS を「緩い (service_role 全許可 + tenant_id NULL 許容)」
--      状態にし、既存コードを一切壊さない。
--   2. アプリ側のフィルタリング強制は P2-3 (ログイン認証) 実装時に
--      Supabase JWT custom claim で current_setting('app.tenant_id') を
--      注入して RLS を締める。
--   3. default テナントを 1 つ作成し、既存レコードを全て紐付ける。
--   4. 既存 RLS ポリシー (service_role 全許可) はそのまま維持。
--
-- 対象テーブル:
--   - accounts
--   - media_library
--   - schedule_rules
--   - insight_job_queue
--   - api_request_log
--   - system_config
--
-- 適用前チェック:
--   * 必ず Supabase Dashboard > Database > Backups で手動バックアップ取得
--   * 本 migration は既存ポリシーを DROP しない (tenant 厳格化は P2-3 で)
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- ─── UP ───────────────────────────────────────────────────────

-- tenants テーブル
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_email TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active / suspended / deleted
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  disabled_at TIMESTAMPTZ,
  CONSTRAINT tenants_status_chk CHECK (status IN ('active','suspended','deleted'))
);

CREATE INDEX IF NOT EXISTS idx_tenants_status ON public.tenants (status);

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_tenants" ON public.tenants;
CREATE POLICY "service_role_all_tenants" ON public.tenants
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- updated_at 自動更新
CREATE OR REPLACE FUNCTION public.tg_tenants_set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS tr_tenants_updated_at ON public.tenants;
CREATE TRIGGER tr_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_tenants_set_updated_at();

-- デフォルトテナントを 1 件挿入 (冪等)
INSERT INTO public.tenants (id, name, contact_email, status)
SELECT '00000000-0000-0000-0000-000000000001'::uuid, 'Default Tenant', NULL, 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = '00000000-0000-0000-0000-000000000001'::uuid);

-- ─── 主要テーブルへの tenant_id 追加 ─────────────────────────

-- accounts
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS tenant_id UUID
  REFERENCES public.tenants(id) ON DELETE RESTRICT;
UPDATE public.accounts SET tenant_id = '00000000-0000-0000-0000-000000000001'::uuid
  WHERE tenant_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_accounts_tenant_id ON public.accounts (tenant_id);

-- media_library
ALTER TABLE public.media_library ADD COLUMN IF NOT EXISTS tenant_id UUID
  REFERENCES public.tenants(id) ON DELETE RESTRICT;
UPDATE public.media_library SET tenant_id = '00000000-0000-0000-0000-000000000001'::uuid
  WHERE tenant_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_media_library_tenant_id ON public.media_library (tenant_id);

-- schedule_rules
ALTER TABLE public.schedule_rules ADD COLUMN IF NOT EXISTS tenant_id UUID
  REFERENCES public.tenants(id) ON DELETE RESTRICT;
UPDATE public.schedule_rules SET tenant_id = '00000000-0000-0000-0000-000000000001'::uuid
  WHERE tenant_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_schedule_rules_tenant_id ON public.schedule_rules (tenant_id);

-- insight_job_queue
ALTER TABLE public.insight_job_queue ADD COLUMN IF NOT EXISTS tenant_id UUID
  REFERENCES public.tenants(id) ON DELETE RESTRICT;
UPDATE public.insight_job_queue SET tenant_id = '00000000-0000-0000-0000-000000000001'::uuid
  WHERE tenant_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_insight_job_queue_tenant_id ON public.insight_job_queue (tenant_id);

-- api_request_log
ALTER TABLE public.api_request_log ADD COLUMN IF NOT EXISTS tenant_id UUID
  REFERENCES public.tenants(id) ON DELETE RESTRICT;
UPDATE public.api_request_log SET tenant_id = '00000000-0000-0000-0000-000000000001'::uuid
  WHERE tenant_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_api_request_log_tenant_id ON public.api_request_log (tenant_id);

-- system_config (グローバル設定は tenant_id NULL のまま運用、テナント別設定用に列だけ準備)
ALTER TABLE public.system_config ADD COLUMN IF NOT EXISTS tenant_id UUID
  REFERENCES public.tenants(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_system_config_tenant_id ON public.system_config (tenant_id);

-- ─── RLS (土台のみ、まだ緩い) ────────────────────────────────
-- P2-3 (ログイン認証) で current_setting('app.tenant_id') ベースに締める予定。
-- 現時点では service_role 全許可の既存ポリシーが優先されるため実質無効。
--
-- 備考: 将来の強化ポリシー例 (今は適用しない):
--   CREATE POLICY "tenant_isolation_accounts" ON public.accounts
--     FOR ALL TO authenticated
--     USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
--     WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
-- P2-3 で上記相当のポリシーを全 6 テーブルに追加する。

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- DROP INDEX IF EXISTS idx_system_config_tenant_id;
-- ALTER TABLE public.system_config DROP COLUMN IF EXISTS tenant_id;
-- DROP INDEX IF EXISTS idx_api_request_log_tenant_id;
-- ALTER TABLE public.api_request_log DROP COLUMN IF EXISTS tenant_id;
-- DROP INDEX IF EXISTS idx_insight_job_queue_tenant_id;
-- ALTER TABLE public.insight_job_queue DROP COLUMN IF EXISTS tenant_id;
-- DROP INDEX IF EXISTS idx_schedule_rules_tenant_id;
-- ALTER TABLE public.schedule_rules DROP COLUMN IF EXISTS tenant_id;
-- DROP INDEX IF EXISTS idx_media_library_tenant_id;
-- ALTER TABLE public.media_library DROP COLUMN IF EXISTS tenant_id;
-- DROP INDEX IF EXISTS idx_accounts_tenant_id;
-- ALTER TABLE public.accounts DROP COLUMN IF EXISTS tenant_id;
-- DROP TRIGGER IF EXISTS tr_tenants_updated_at ON public.tenants;
-- DROP FUNCTION IF EXISTS public.tg_tenants_set_updated_at();
-- DROP POLICY IF EXISTS "service_role_all_tenants" ON public.tenants;
-- DROP INDEX IF EXISTS idx_tenants_status;
-- DROP TABLE IF EXISTS public.tenants;
-- ============================================================
