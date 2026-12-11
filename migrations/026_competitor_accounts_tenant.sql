-- =====================================================
-- 026: competitor_accounts にテナント列・別名・更新日時を追加
--
-- 背景:
--   017 でテナント基盤を追加したが競合テーブルは対象外だった。
--   競合ベンチマーク画面で nickname (表示名) を指定できるよう拡張する。
--
-- 変化:
--   - tenant_id: NULL 許容で追加し、P2-3 の RLS 厳格化時に絞り込めるよう準備。
--   - nickname: 画面表示用の任意の別名。未設定なら competitor_username をそのまま表示。
--   - updated_at: 更新日時（トリガー未設定、明示的にアプリ側で設定）。
--
-- テスト:
--   SELECT column_name FROM information_schema.columns WHERE table_name='competitor_accounts';
-- =====================================================

ALTER TABLE public.competitor_accounts
  ADD COLUMN IF NOT EXISTS tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE SET NULL;

ALTER TABLE public.competitor_accounts
  ADD COLUMN IF NOT EXISTS nickname TEXT;

ALTER TABLE public.competitor_accounts
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_competitor_accounts_tenant
  ON public.competitor_accounts(tenant_id);

-- ─── DOWN ─────────────────────────────────────────────
-- DROP INDEX IF EXISTS idx_competitor_accounts_tenant;
-- ALTER TABLE public.competitor_accounts DROP COLUMN IF EXISTS updated_at;
-- ALTER TABLE public.competitor_accounts DROP COLUMN IF EXISTS nickname;
-- ALTER TABLE public.competitor_accounts DROP COLUMN IF EXISTS tenant_id;
