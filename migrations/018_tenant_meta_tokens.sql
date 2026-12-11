-- ============================================================
-- 018: tenant_meta_tokens (暗号化済みMetaトークンのテナント分離保管)
-- P2-2: Meta API トークンをテナント単位で分離管理する。
--
-- 設計方針:
--   - tenant_id × group_key で UNIQUE
--   - token_ciphertext はアプリ層 (Node crypto AES-256-GCM) で暗号化済みの
--     base64 文字列 (iv || authTag || ciphertext)。DB側では復号しない。
--   - encryption_version は将来の鍵ローテ/アルゴリズム切替に備えたフラグ
--   - 鍵は環境変数 CONFIG_ENCRYPTION_KEY で管理 (32 byte hex または base64)
--     Phase 2 以降で KMS/Vault に移管可能
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP
CREATE TABLE IF NOT EXISTS public.tenant_meta_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  group_key TEXT NOT NULL,                 -- 既存 META_TOKENS_JSON の id 相当
  display_name TEXT,                        -- 管理画面での表示名
  token_ciphertext TEXT NOT NULL,           -- AES-256-GCM 暗号化済み (base64)
  encryption_version INTEGER NOT NULL DEFAULT 1,
  last_rotated_at TIMESTAMPTZ,              -- トークン再発行の追跡
  expires_at TIMESTAMPTZ,                   -- Meta 長期トークンの有効期限 (60日)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, group_key)
);

CREATE INDEX IF NOT EXISTS idx_tenant_meta_tokens_tenant
  ON public.tenant_meta_tokens (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_meta_tokens_expires
  ON public.tenant_meta_tokens (expires_at);

-- updated_at 自動更新
CREATE OR REPLACE FUNCTION public.tg_tenant_meta_tokens_set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS tr_tenant_meta_tokens_updated_at ON public.tenant_meta_tokens;
CREATE TRIGGER tr_tenant_meta_tokens_updated_at
  BEFORE UPDATE ON public.tenant_meta_tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_tenant_meta_tokens_set_updated_at();

-- RLS
ALTER TABLE public.tenant_meta_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_tenant_meta_tokens" ON public.tenant_meta_tokens;
CREATE POLICY "service_role_all_tenant_meta_tokens" ON public.tenant_meta_tokens
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- P2-3 で authenticated ロール向けのテナント分離ポリシーを追加する
--   CREATE POLICY "tenant_isolation_meta_tokens" ON public.tenant_meta_tokens
--     FOR ALL TO authenticated
--     USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
--     WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- DROP POLICY IF EXISTS "service_role_all_tenant_meta_tokens" ON public.tenant_meta_tokens;
-- DROP TRIGGER IF EXISTS tr_tenant_meta_tokens_updated_at ON public.tenant_meta_tokens;
-- DROP FUNCTION IF EXISTS public.tg_tenant_meta_tokens_set_updated_at();
-- DROP INDEX IF EXISTS idx_tenant_meta_tokens_expires;
-- DROP INDEX IF EXISTS idx_tenant_meta_tokens_tenant;
-- DROP TABLE IF EXISTS public.tenant_meta_tokens;
-- ============================================================
