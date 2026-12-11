-- 032_approval_workflow.sql
-- 投稿承認ワークフロー: media_library への承認カラム追加、テナント設定の approval_required 追加
-- ---------------------------------------------------------------
-- 設計方針:
--   - member が投稿を作成すると status='draft' + approval_status='pending' で保存
--   - admin/owner が承認すると approval_status='approved' + status='queued' に遷移
--   - 却下は approval_status='rejected' + rejection_reason に理由を格納
--   - テナントごとに approval_required フラグで ON/OFF 切替（デフォルト OFF）
--   - 既存レコードは approval_status='approved' で backfill（挙動変化なし）

BEGIN;

-- ===================================================================
-- 1. media_library テーブルへの承認カラム追加
-- ===================================================================

-- 承認状態カラム: approved(承認済み) / pending(承認待ち) / rejected(却下)
ALTER TABLE public.media_library
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved'
  CHECK (approval_status IN ('approved', 'pending', 'rejected'));

COMMENT ON COLUMN public.media_library.approval_status IS
  '承認状態: approved=承認済み(公開対象), pending=承認待ち, rejected=却下';

-- 投稿を作成したメンバーの user_id
ALTER TABLE public.media_library
  ADD COLUMN IF NOT EXISTS submitted_by UUID;

COMMENT ON COLUMN public.media_library.submitted_by IS
  '投稿を作成したユーザーの UUID (auth.users.id)';

-- 承認者の user_id
ALTER TABLE public.media_library
  ADD COLUMN IF NOT EXISTS approved_by UUID;

COMMENT ON COLUMN public.media_library.approved_by IS
  '承認または却下を行ったユーザーの UUID (auth.users.id)';

-- 承認日時
ALTER TABLE public.media_library
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

COMMENT ON COLUMN public.media_library.approved_at IS
  '承認または却下が行われた日時';

-- 却下理由（reject 時のみ格納）
ALTER TABLE public.media_library
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

COMMENT ON COLUMN public.media_library.rejection_reason IS
  '却下理由テキスト（approval_status=rejected の場合に格納）';

-- ===================================================================
-- 2. 既存レコードの backfill
--    既存の全レコードは承認済み扱いとし、挙動を変えない
-- ===================================================================
UPDATE public.media_library
SET approval_status = 'approved'
WHERE approval_status IS NULL
   OR approval_status NOT IN ('approved', 'pending', 'rejected');

-- ===================================================================
-- 3. インデックス追加（承認待ち一覧の高速取得用）
-- ===================================================================
CREATE INDEX IF NOT EXISTS idx_media_library_approval_status
  ON public.media_library (tenant_id, approval_status)
  WHERE approval_status = 'pending';

COMMENT ON INDEX public.idx_media_library_approval_status IS
  '承認待ち一覧の高速取得用インデックス (tenant_id + approval_status=pending)';

-- ===================================================================
-- 4. テナント設定への approval_required フラグ追加
--    tenant_config テーブルのキー・バリュー方式を利用
--    デフォルト OFF (false) → 既存テナントの挙動に変化なし
-- ===================================================================
-- 新規テナントへのデフォルト設定は INSERT しない
-- （テナント設定読み取り時に NULL / 存在しない場合は false として扱う）

-- ===================================================================
-- 5. 検証クエリ（RAISE WARNING: マイグレーションは止めない）
-- ===================================================================
DO $$
DECLARE
  col_count INT;
BEGIN
  SELECT COUNT(*) INTO col_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'media_library'
    AND column_name IN ('approval_status', 'submitted_by', 'approved_by', 'approved_at', 'rejection_reason');

  IF col_count < 5 THEN
    RAISE WARNING '承認カラムの一部が追加されていません (検出: % / 期待: 5)', col_count;
  ELSE
    RAISE NOTICE '承認ワークフローのカラムが正常に追加されました (% カラム)', col_count;
  END IF;
END $$;

COMMIT;
