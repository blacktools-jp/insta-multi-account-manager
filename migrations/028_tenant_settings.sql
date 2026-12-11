-- 028_tenant_settings.sql
-- マルチテナント完全分離: テナント別設定テーブルと監査ログ
-- ---------------------------------------------------------------
-- 前提:
--   - 017_tenants_and_tenant_id.sql で tenants / tenant_members は既に作成済み
--   - 利用者の所属は自動では作らない（末尾の注意を参照）

BEGIN;

-- ===================================================================
-- 1. テナント名重複防止
-- ===================================================================
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS created_by UUID;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_created_by_name
  ON public.tenants (created_by, name);

-- ===================================================================
-- 2. 監査ログテーブル
-- ===================================================================
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  action TEXT NOT NULL,
  payload JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===================================================================
-- 3. テナント別設定テーブル (tenant_config)
-- ===================================================================
CREATE TABLE IF NOT EXISTS public.tenant_config (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value JSONB NOT NULL DEFAULT 'null'::jsonb,
  is_secret BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);

-- ===================================================================
-- 4. テナント招待テーブル (tenant_invitations)
-- ===================================================================
CREATE TABLE IF NOT EXISTS public.tenant_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  invited_by UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_token
  ON public.tenant_invitations (token_hash);
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_email
  ON public.tenant_invitations (email);

-- ===================================================================
-- 5. テナント作成 PL/pgSQL 関数 (TOCTOU 対策)
-- ===================================================================
CREATE OR REPLACE FUNCTION public.create_tenant_with_owner(
  p_tenant_name TEXT,
  p_user_id UUID
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_tenant_id UUID;
BEGIN
  INSERT INTO public.tenants (name, created_by)
    VALUES (p_tenant_name, p_user_id)
    RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_members (tenant_id, user_id, role)
    VALUES (v_tenant_id, p_user_id, 'owner');

  RETURN v_tenant_id;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'テナント名「%」はすでに使用されています', p_tenant_name;
END;
$$;

-- ===================================================================
-- 6. 既存 Owner 重複解消
--    (過去の強制参加ロジックで複数 owner が生まれている可能性がある)
-- ===================================================================
UPDATE public.tenant_members SET role = 'member'
WHERE id IN (
  SELECT id FROM (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY tenant_id ORDER BY created_at) AS rn
    FROM public.tenant_members
    WHERE role = 'owner'
  ) t WHERE rn > 1
);

-- ===================================================================
-- 7. Owner 重複防止ユニークインデックス
-- ===================================================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_owner_unique
  ON public.tenant_members (tenant_id) WHERE role = 'owner';

-- ===================================================================
-- 8. 利用者の所属と設定の移管は自動では行わない
--    未所属ユーザーを既定テナントへ自動参加させると、意図しない利用者に
--    アクセスを許すおそれがあるため、tenant_members への登録は管理者が
--    明示的に行うこと。既存の全体設定をテナント設定へ移す場合も、対象
--    テナントとキーを確認したうえで手作業で行うこと。

COMMIT;
