-- ============================================================
-- マイグレーション: 仮想IDハック廃止 → placement カラム正式導入
-- 実行先: Supabase ダッシュボード > SQL Editor
--
-- 目的:
--   account_id に _feed/_story/_reels を無理やり連結していた
--   「仮想IDハック」を廃止し、専用の placement カラムで
--   投稿先種別を管理する正規化されたスキーマに移行する。
--
-- 実行順序:
--   1. このSQLをSupabaseで実行（カラム追加 + データ移行）
--   2. コードをデプロイ（APIが placement カラムを参照するように変更済み）
--
-- ロールバック手順（万が一の差し戻し用）:
--   ALTER TABLE schedule_rules DROP COLUMN IF EXISTS placement;
--   ALTER TABLE media_library DROP COLUMN IF EXISTS placement;
--   DROP INDEX IF EXISTS idx_schedule_rules_account_placement;
--   DROP INDEX IF EXISTS idx_media_library_account_placement_status;
-- ============================================================

-- ============================================================
-- 1. schedule_rules テーブル
-- ============================================================

-- 1-1. placement カラムを追加（デフォルト 'feed'）
ALTER TABLE schedule_rules
  ADD COLUMN IF NOT EXISTS placement varchar(10) NOT NULL DEFAULT 'feed';

-- 1-2. 重複レコードの事前削除
--   サフィックス付き（例: 123_feed）とサフィックスなし（例: 123）の両方が存在する場合、
--   サフィックス除去後に (account_id, placement) が衝突する。
--   サフィックス付きの方が新しいデータなので、旧データ（サフィックスなし）を先に削除する。
DELETE FROM schedule_rules a
WHERE NOT a.account_id LIKE '%\_feed'
  AND NOT a.account_id LIKE '%\_story'
  AND NOT a.account_id LIKE '%\_reels'
  AND NOT a.account_id LIKE 'PRESET\_%'
  AND NOT a.account_id LIKE 'MASTER\_%'
  AND EXISTS (
    SELECT 1 FROM schedule_rules b
    WHERE b.account_id = a.account_id || '_feed'
  );

-- 1-3. 既存データの移行: サフィックス付き account_id を正規化
--   例: "17841400123_feed"  → account_id="17841400123", placement="feed"
--        "17841400123_story" → account_id="17841400123", placement="story"
--        "17841400123_reels" → account_id="17841400123", placement="reels"
--        "17841400123"       → account_id="17841400123", placement="feed" (旧データ)

UPDATE schedule_rules
SET placement = 'story',
    account_id = regexp_replace(account_id, '_story$', '')
WHERE account_id LIKE '%\_story' AND placement = 'feed';

UPDATE schedule_rules
SET placement = 'reels',
    account_id = regexp_replace(account_id, '_reels$', '')
WHERE account_id LIKE '%\_reels' AND placement = 'feed';

UPDATE schedule_rules
SET placement = 'feed',
    account_id = regexp_replace(account_id, '_feed$', '')
WHERE account_id LIKE '%\_feed' AND placement = 'feed';

-- サフィックスなしの旧データはそのまま placement='feed' で正しい

-- 1-4. 旧 account_id 単独の UNIQUE 制約を削除し、複合 UNIQUE を作成
--   account_id 単独の UNIQUE があると、同一アカウントで feed/story/reels を持てない
--   ※ id 列の PRIMARY KEY (schedule_rules_pkey) は削除しない（Supabaseの行管理に必要）
ALTER TABLE schedule_rules DROP CONSTRAINT IF EXISTS schedule_rules_account_id_key;

-- 複合ユニーク制約 (upsert の onConflict で使う)
ALTER TABLE schedule_rules DROP CONSTRAINT IF EXISTS schedule_rules_account_placement_unique;
ALTER TABLE schedule_rules
  ADD CONSTRAINT schedule_rules_account_placement_unique
  UNIQUE (account_id, placement);

-- パフォーマンス用インデックス
CREATE INDEX IF NOT EXISTS idx_schedule_rules_account_placement
  ON schedule_rules (account_id, placement);

-- ============================================================
-- 2. media_library テーブル
-- ============================================================

-- 2-1. placement カラムを追加（デフォルト 'feed'）
ALTER TABLE media_library
  ADD COLUMN IF NOT EXISTS placement varchar(10) NOT NULL DEFAULT 'feed';

-- 2-2. 既存データの移行
UPDATE media_library
SET placement = 'story',
    account_id = regexp_replace(account_id, '_story$', '')
WHERE account_id LIKE '%\_story' AND placement = 'feed';

UPDATE media_library
SET placement = 'reels',
    account_id = regexp_replace(account_id, '_reels$', '')
WHERE account_id LIKE '%\_reels' AND placement = 'feed';

UPDATE media_library
SET placement = 'feed',
    account_id = regexp_replace(account_id, '_feed$', '')
WHERE account_id LIKE '%\_feed' AND placement = 'feed';

-- サフィックスなしの旧データは placement='feed' のまま（正しい）

-- パフォーマンス用インデックス
CREATE INDEX IF NOT EXISTS idx_media_library_account_placement_status
  ON media_library (account_id, placement, status);

-- ============================================================
-- 完了確認クエリ（実行後にこれで検証）
-- ============================================================
-- SELECT account_id, placement, count(*) FROM schedule_rules GROUP BY account_id, placement;
-- SELECT account_id, placement, status, count(*) FROM media_library GROUP BY account_id, placement, status;
-- 上記の結果で account_id に _feed/_story/_reels が残っていないことを確認する
