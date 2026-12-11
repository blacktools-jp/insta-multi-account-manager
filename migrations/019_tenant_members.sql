-- ============================================================
-- 019: tenant_members (Supabase auth.users をテナントに所属させる)
-- P2-3: ログイン認証のテナント割り当て用ブリッジテーブル
--
-- 設計方針:
--   - Supabase の auth.users をそのまま使う
--   - user_id × tenant_id は複合ユニーク、1ユーザーが複数テナントに所属可能
--   - role: 'owner' / 'admin' / 'member' / 'viewer'
--   - service_role からは全権アクセス、authenticated からは自分の行のみ閲覧可
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP
CREATE TABLE IF NOT EXISTS public.tenant_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tenant_members_role_chk CHECK (role IN ('owner','admin','member','viewer')),
  UNIQUE (user_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON public.tenant_members (user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant ON public.tenant_members (tenant_id);

-- updated_at トリガ
CREATE OR REPLACE FUNCTION public.tg_tenant_members_set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS tr_tenant_members_updated_at ON public.tenant_members;
CREATE TRIGGER tr_tenant_members_updated_at
  BEFORE UPDATE ON public.tenant_members
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_tenant_members_set_updated_at();

-- RLS
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_tenant_members" ON public.tenant_members;
CREATE POLICY "service_role_all_tenant_members" ON public.tenant_members
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "read_own_membership" ON public.tenant_members;
CREATE POLICY "read_own_membership" ON public.tenant_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- ============================================================
-- DOWN
-- ------------------------------------------------------------
-- DROP POLICY IF EXISTS "read_own_membership" ON public.tenant_members;
-- DROP POLICY IF EXISTS "service_role_all_tenant_members" ON public.tenant_members;
-- DROP TRIGGER IF EXISTS tr_tenant_members_updated_at ON public.tenant_members;
-- DROP FUNCTION IF EXISTS public.tg_tenant_members_set_updated_at();
-- DROP INDEX IF EXISTS idx_tenant_members_tenant;
-- DROP INDEX IF EXISTS idx_tenant_members_user;
-- DROP TABLE IF EXISTS public.tenant_members;
-- ============================================================
