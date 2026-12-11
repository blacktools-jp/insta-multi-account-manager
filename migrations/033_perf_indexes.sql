-- 033_perf_indexes.sql
-- パフォーマンス改善(N+1解消)に伴う追加インデックス
-- ---------------------------------------------------------------
-- 目的:
--   cron (/api/cron) および 即時収集 (/api/analytics/collect) で毎回実行される
--   `accounts` テーブルの `.eq('status', 'connected')` 絞り込みを高速化する。
--   対象アカウント数の増加に伴いフルスキャンのコストが無視できなくなるため、
--   (tenant_id, status) の複合インデックスを追加する。
-- 適用順: 032_approval_workflow.sql の後に適用すること。
-- 挙動への影響: なし（検索を高速化するのみで、クエリ結果は変化しない）。

BEGIN;

CREATE INDEX IF NOT EXISTS idx_accounts_tenant_status
  ON public.accounts (tenant_id, status);

COMMENT ON INDEX public.idx_accounts_tenant_status IS
  'cron/analytics collect の accounts.eq(status, connected) 絞り込み高速化用（tenant_id + status の複合インデックス）';

COMMIT;
