-- 029_authenticated_rls.sql
-- 二次防御用 RLS ポリシー (authenticated ロール向け)
-- ---------------------------------------------------------------
-- 注: このRLSは service_role 経路では bypass される（設計通り）。
-- 二次防御として「service_role キー漏洩時」「将来 anon クライアント化への布石」
-- として設置。
-- JWT に app_tenant_id クレームを注入するまでは authenticated 経路で
-- 「全件不可視」となるため、現時点では実効的な制御は無い。

BEGIN;

-- accounts テーブル
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_accounts ON public.accounts;
CREATE POLICY tenant_isolation_accounts ON public.accounts
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- media_library テーブル
ALTER TABLE public.media_library ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_media_library ON public.media_library;
CREATE POLICY tenant_isolation_media_library ON public.media_library
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- schedule_rules テーブル
ALTER TABLE public.schedule_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_schedule_rules ON public.schedule_rules;
CREATE POLICY tenant_isolation_schedule_rules ON public.schedule_rules
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- personas テーブル
ALTER TABLE public.personas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_personas ON public.personas;
CREATE POLICY tenant_isolation_personas ON public.personas
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- competitor_accounts テーブル
ALTER TABLE public.competitor_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_competitor_accounts ON public.competitor_accounts;
CREATE POLICY tenant_isolation_competitor_accounts ON public.competitor_accounts
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- reports テーブル
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_reports ON public.reports;
CREATE POLICY tenant_isolation_reports ON public.reports
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- tenant_config テーブル (テナント設定は自テナントのみ)
ALTER TABLE public.tenant_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_tenant_config ON public.tenant_config;
CREATE POLICY tenant_isolation_tenant_config ON public.tenant_config
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- audit_log テーブル
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_audit_log ON public.audit_log;
CREATE POLICY tenant_isolation_audit_log ON public.audit_log
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

-- tenant_members テーブル (自テナントのメンバーのみ閲覧)
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_tenant_members ON public.tenant_members;
CREATE POLICY tenant_isolation_tenant_members ON public.tenant_members
  FOR ALL TO authenticated
  USING (tenant_id = (current_setting('request.jwt.claims', true)::json->>'app_tenant_id')::uuid);

COMMIT;
