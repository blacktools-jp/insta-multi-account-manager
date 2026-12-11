-- ============================================================
-- 022: DM自動返信機能 - 3テーブル新設
--   dm_threads       : スレッド（相手×アカウント単位）
--   dm_messages      : 個別メッセージ（in/out 両方）
--   dm_reply_queue   : ランダム遅延つきAI返信キュー
--
-- 設計方針:
--   - account_id は accounts.id (UUID PK) を FK で参照、CASCADE削除
--   - dm_messages.ig_message_id は UNIQUE（Meta Webhookの二重配信冪等化）
--   - dm_reply_queue は status + scheduled_at で cron が走査
--   - tenant_id は accounts から非正規化コピー（将来のRLS厳格化に備える）
--   - RLS は service_role 全許可（既存018パターン踏襲）
--
-- ロールバック: 末尾 DOWN セクション参照
-- ============================================================

-- UP
CREATE TABLE IF NOT EXISTS public.dm_threads (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID,
  account_id           UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  ig_thread_id         TEXT NOT NULL,
  participant_ig_id    TEXT NOT NULL,
  participant_username TEXT,
  last_message_at      TIMESTAMPTZ,
  ai_reply_count       INTEGER NOT NULL DEFAULT 0,
  is_stopped           BOOLEAN NOT NULL DEFAULT false,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, ig_thread_id)
);

CREATE INDEX IF NOT EXISTS idx_dm_threads_account      ON public.dm_threads (account_id);
CREATE INDEX IF NOT EXISTS idx_dm_threads_tenant       ON public.dm_threads (tenant_id);
CREATE INDEX IF NOT EXISTS idx_dm_threads_last_msg_at  ON public.dm_threads (last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.dm_messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id        UUID NOT NULL REFERENCES public.dm_threads(id) ON DELETE CASCADE,
  ig_message_id    TEXT UNIQUE,
  direction        TEXT NOT NULL CHECK (direction IN ('in','out')),
  text             TEXT,
  is_ai_generated  BOOLEAN NOT NULL DEFAULT false,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_dm_messages_thread      ON public.dm_messages (thread_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.dm_reply_queue (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id           UUID NOT NULL REFERENCES public.dm_threads(id) ON DELETE CASCADE,
  trigger_message_id  UUID REFERENCES public.dm_messages(id) ON DELETE SET NULL,
  scheduled_at        TIMESTAMPTZ NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','processing','sent','failed','skipped')),
  attempt_count       INTEGER NOT NULL DEFAULT 0,
  ai_draft            TEXT,
  error_reason        TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at        TIMESTAMPTZ
);

-- cron消化時のホットスキャン用複合インデックス
CREATE INDEX IF NOT EXISTS idx_dm_reply_queue_scan
  ON public.dm_reply_queue (status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_dm_reply_queue_thread
  ON public.dm_reply_queue (thread_id);

-- updated_at 自動更新トリガ (dm_threads)
CREATE OR REPLACE FUNCTION public.tg_dm_threads_set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS tr_dm_threads_updated_at ON public.dm_threads;
CREATE TRIGGER tr_dm_threads_updated_at
  BEFORE UPDATE ON public.dm_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_dm_threads_set_updated_at();

-- RLS (service_role 全許可 / P2-3 で authenticated テナント分離へ移行予定)
ALTER TABLE public.dm_threads     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dm_messages    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dm_reply_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_dm_threads" ON public.dm_threads;
CREATE POLICY "service_role_all_dm_threads" ON public.dm_threads
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_dm_messages" ON public.dm_messages;
CREATE POLICY "service_role_all_dm_messages" ON public.dm_messages
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_dm_reply_queue" ON public.dm_reply_queue;
CREATE POLICY "service_role_all_dm_reply_queue" ON public.dm_reply_queue
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================
-- DOWN (ロールバック時に手動実行)
-- ------------------------------------------------------------
-- DROP POLICY IF EXISTS "service_role_all_dm_reply_queue" ON public.dm_reply_queue;
-- DROP POLICY IF EXISTS "service_role_all_dm_messages"    ON public.dm_messages;
-- DROP POLICY IF EXISTS "service_role_all_dm_threads"     ON public.dm_threads;
-- DROP TRIGGER IF EXISTS tr_dm_threads_updated_at ON public.dm_threads;
-- DROP FUNCTION IF EXISTS public.tg_dm_threads_set_updated_at();
-- DROP INDEX IF EXISTS idx_dm_reply_queue_thread;
-- DROP INDEX IF EXISTS idx_dm_reply_queue_scan;
-- DROP INDEX IF EXISTS idx_dm_messages_thread;
-- DROP INDEX IF EXISTS idx_dm_threads_last_msg_at;
-- DROP INDEX IF EXISTS idx_dm_threads_tenant;
-- DROP INDEX IF EXISTS idx_dm_threads_account;
-- DROP TABLE IF EXISTS public.dm_reply_queue;
-- DROP TABLE IF EXISTS public.dm_messages;
-- DROP TABLE IF EXISTS public.dm_threads;
-- ============================================================
