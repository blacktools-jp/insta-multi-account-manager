-- ============================================================
-- 031: ファーストコメント予約機能
--
-- 機能概要:
--   投稿公開直後に指定テキスト（主にハッシュタグ）を
--   自動で1コメント目として投稿する。
--   Later 等の競合ツールの定番機能。
--
-- 設計方針:
--   - media_library に first_comment カラムを追加して予約テキストを保持
--   - post_history に first_comment_posted / first_comment_error を追加して
--     実行結果を記録（投稿成功とは独立: ファーストコメント失敗でも
--     メイン投稿は成功扱いとする）
--
-- 必要権限: instagram_manage_comments
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP

-- ── media_library テーブルへの追加カラム ──────────────────────────

ALTER TABLE public.media_library
  ADD COLUMN IF NOT EXISTS first_comment text;

COMMENT ON COLUMN public.media_library.first_comment IS
  'ファーストコメント予約テキスト。主にハッシュタグをキャプションに含めず1コメント目に入れるために使用。
   NULL の場合はファーストコメントを投稿しない。
   投稿に使用したアクセストークンで POST /{IG_MEDIA_ID}/comments を呼ぶため
   instagram_manage_comments 権限が必要。';

-- ── post_history テーブルへの追加カラム ─────────────────────────

ALTER TABLE public.post_history
  ADD COLUMN IF NOT EXISTS first_comment_posted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS first_comment_error  text;

COMMENT ON COLUMN public.post_history.first_comment_posted IS
  'ファーストコメントの投稿成否フラグ（true=成功、false=未投稿 or 失敗）。
   first_comment が設定されていなかった場合は false のまま（正常）。';

COMMENT ON COLUMN public.post_history.first_comment_error IS
  'ファーストコメント投稿が失敗した場合のエラーメッセージ。
   メイン投稿の成否には影響しない（独立した結果記録）。';

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- ALTER TABLE public.post_history DROP COLUMN IF EXISTS first_comment_error;
-- ALTER TABLE public.post_history DROP COLUMN IF EXISTS first_comment_posted;
-- ALTER TABLE public.media_library DROP COLUMN IF EXISTS first_comment;
-- ============================================================
