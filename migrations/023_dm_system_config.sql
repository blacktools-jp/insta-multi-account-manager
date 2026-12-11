-- ============================================================
-- 023: DM自動返信機能 - system_config への初期キー投入
--   INSTAGRAM_WEBHOOK_VERIFY_TOKEN : GET verify 時の一致確認用トークン
--   INSTAGRAM_APP_SECRET           : X-Hub-Signature-256 HMAC検証キー
--
-- 実運用:
--   - 初回は空文字で投入。設定画面 or SQL で実値を差し替える。
--   - is_secret=true にすることで設定一覧画面でマスク表示 (既存 SECRET_KEYS 準拠)。
--   - 値はアプリ層の getConfig() 経由で取得される。
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP
INSERT INTO public.system_config (key, value, is_secret)
VALUES
  ('INSTAGRAM_WEBHOOK_VERIFY_TOKEN', '""'::jsonb, true),
  ('INSTAGRAM_APP_SECRET',           '""'::jsonb, true)
ON CONFLICT (key) DO NOTHING;

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- DELETE FROM public.system_config WHERE key IN (
--   'INSTAGRAM_WEBHOOK_VERIFY_TOKEN',
--   'INSTAGRAM_APP_SECRET'
-- );
-- ============================================================
