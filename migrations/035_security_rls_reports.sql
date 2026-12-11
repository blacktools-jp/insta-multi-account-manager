-- 035_security_rls_reports.sql
-- 全テーブルで RLS を有効にし、anon/authenticated 向けの許可ポリシーを除去する。
-- アクセスはサーバー側（service_role）とアプリ層の認可に限定する。
-- IF EXISTS ガードにより、未作成テーブルはスキップする。service_role は RLS を bypass する。
DO $$
DECLARE t text; p record;
BEGIN
  FOREACH t IN ARRAY ARRAY['post_history','account_insights_daily','media_insights','tenant_invitations','system_kv','accounts','media_library','schedule_rules','personas','competitor_accounts','competitor_snapshots','reports','tenant_config','audit_log','tenant_members','tenants','tenant_meta_tokens','system_config','ai_generations','api_request_log','dm_threads','dm_messages','dm_reply_queue','insight_job_queue'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- 既存の anon/authenticated 許可ポリシーを除去して anon/authenticated を拒否する。
    FOR p IN
      SELECT pol.polname FROM pg_policy pol
      JOIN pg_class c ON c.oid = pol.polrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = t
        AND (0 = ANY(pol.polroles) OR EXISTS (
          SELECT 1 FROM unnest(pol.polroles) AS roles(role_oid)
          JOIN pg_roles r ON r.oid = roles.role_oid
          WHERE r.rolname IN ('anon','authenticated')
        ))
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.polname, t);
    END LOOP;
  END LOOP;
END $$;

-- 報告の null tenant_id はテナントがちょうど1件の場合だけ、そのテナントへ移行。
DO $$
DECLARE only_tenant uuid;
BEGIN
  IF to_regclass('public.reports') IS NOT NULL
     AND to_regclass('public.tenants') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'reports' AND column_name = 'tenant_id'
     )
     AND (SELECT count(*) FROM public.tenants) = 1 THEN
    SELECT id INTO only_tenant FROM public.tenants LIMIT 1;
    UPDATE public.reports SET tenant_id = only_tenant WHERE tenant_id IS NULL;
  END IF;
END $$;

-- APIキーのハッシュ保存（sha256:<hex>）のため、webhook_api_key が uuid 型の
-- 環境では text 型へ変換する。
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'accounts'
      AND column_name = 'webhook_api_key' AND data_type = 'uuid'
  ) THEN
    ALTER TABLE public.accounts ALTER COLUMN webhook_api_key DROP DEFAULT;
    ALTER TABLE public.accounts ALTER COLUMN webhook_api_key TYPE text USING webhook_api_key::text;
    ALTER TABLE public.accounts ALTER COLUMN webhook_api_key SET DEFAULT gen_random_uuid()::text;
  END IF;
END $$;
