-- ============================================================
-- 020: Supabase セキュリティ Linter 警告対応
-- ============================================================

-- 1. function_search_path_mutable の解消
-- trigger 関数の search_path パラメータが未設定であることを警告されているため、空の値をセットします。
ALTER FUNCTION public.tg_system_config_set_updated_at() SET search_path = '';
ALTER FUNCTION public.tg_tenants_set_updated_at() SET search_path = '';
ALTER FUNCTION public.tg_tenant_meta_tokens_set_updated_at() SET search_path = '';
ALTER FUNCTION public.tg_tenant_members_set_updated_at() SET search_path = '';

-- 2. public_bucket_allows_listing の解消
-- public バケットに対する一覧取得 (SELECT) を誰もが実行できている状態を修正します。
-- 'Public Access' という名前のポリシーが該当します。
-- ※ もし `media_storage` バケットのオブジェクト自体への public 読み取りが阻害されるようであれば、
--    別途以下のようなオブジェクト読み取り専用ポリシーが必要です。
--    CREATE POLICY "Give public access to media_storage files" ON storage.objects FOR SELECT USING (bucket_id = 'media_storage');
DROP POLICY IF EXISTS "Public Access" ON storage.objects;

-- ※ 3. auth_leaked_password_protection については
-- Supabase ダッシュボードの Authentication > Providers > Email 画面にて、
-- "Enable leaked password protection" を手動でオンにしてください。
