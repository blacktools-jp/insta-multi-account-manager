-- ============================================================
-- 030: コメント自動返信機能（プライベートリプライ/DM）
--
-- 機能概要:
--   投稿に特定キーワードをコメントしたユーザーに対して
--   自動でプライベートリプライ（DM）を送信する。
--   Meta プラットフォームの「コメントから7日以内のみ送信可能」制限に対応。
--
-- 設計方針:
--   - 既存 DM 自動返信（021/022）の延長として実装
--   - dm_reply_queue に trigger_type / trigger_comment_id を追加して
--     コメント起点とDM起点を区別する
--   - dm_threads に source を追加してスレッドの発生源を記録
--   - accounts にコメント自動返信の有効フラグ・キーワード・テンプレを追加
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP

-- ── accounts テーブルへの追加カラム ──────────────────────────────

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS comment_auto_reply_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS comment_reply_keywords     jsonb   NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS comment_dm_template        text;

COMMENT ON COLUMN public.accounts.comment_auto_reply_enabled IS
  'コメント自動返信機能の有効/無効フラグ（true=有効、false=無効）';
COMMENT ON COLUMN public.accounts.comment_reply_keywords IS
  'トリガーキーワード配列（例: ["プレゼント","詳細"]）。空配列の場合は全コメントが対象。大文字小文字無視で部分一致判定。';
COMMENT ON COLUMN public.accounts.comment_dm_template IS
  'コメント返信DM固定文テンプレート。NULLの場合はAIが会話文脈から自動生成する。';

-- ── dm_reply_queue テーブルへの追加カラム ───────────────────────

ALTER TABLE public.dm_reply_queue
  ADD COLUMN IF NOT EXISTS trigger_type       text NOT NULL DEFAULT 'dm'
                                              CHECK (trigger_type IN ('dm', 'comment')),
  ADD COLUMN IF NOT EXISTS trigger_comment_id text;

COMMENT ON COLUMN public.dm_reply_queue.trigger_type IS
  'キュー投入のトリガー種別: dm=DM受信起点、comment=コメント起点';
COMMENT ON COLUMN public.dm_reply_queue.trigger_comment_id IS
  'コメント起点の場合のMetaコメントID（プライベートリプライ送信の recipient.comment_id に使用）。コメントから7日以内のみ有効。';

-- ── dm_threads テーブルへの追加カラム ──────────────────────────

ALTER TABLE public.dm_threads
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'dm'
                                   CHECK (source IN ('dm', 'comment'));

COMMENT ON COLUMN public.dm_threads.source IS
  'スレッドの発生源: dm=DM直接受信起点、comment=コメントへのプライベートリプライ起点';

-- ── インデックス ────────────────────────────────────────────────

-- trigger_comment_id での重複チェック用（冪等性保証）
CREATE INDEX IF NOT EXISTS idx_dm_reply_queue_comment_id
  ON public.dm_reply_queue (trigger_comment_id)
  WHERE trigger_comment_id IS NOT NULL;

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- DROP INDEX IF EXISTS idx_dm_reply_queue_comment_id;
-- ALTER TABLE public.dm_threads DROP COLUMN IF EXISTS source;
-- ALTER TABLE public.dm_reply_queue DROP COLUMN IF EXISTS trigger_comment_id;
-- ALTER TABLE public.dm_reply_queue DROP COLUMN IF EXISTS trigger_type;
-- ALTER TABLE public.accounts DROP COLUMN IF EXISTS comment_dm_template;
-- ALTER TABLE public.accounts DROP COLUMN IF EXISTS comment_reply_keywords;
-- ALTER TABLE public.accounts DROP COLUMN IF EXISTS comment_auto_reply_enabled;
-- ============================================================
