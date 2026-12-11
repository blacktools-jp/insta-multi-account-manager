-- ============================================================
-- 000: 初期スキーマ（基盤テーブル再構築）
-- ============================================================
--
-- ■ このファイルの目的
--   本プロジェクトの migrations/ ディレクトリには 003 以降しか存在せず、
--   accounts / media_library / schedule_rules / post_history という
--   アプリケーションの根幹をなす4テーブルの CREATE TABLE が
--   どこにも見当たらない。これらは Supabase ダッシュボードの
--   Table Editor / SQL Editor で手動作成されたまま migration 化されて
--   こなかったと推測される。
--
--   このままでは第三者が本リポジトリを clone して migrations/*.sql を
--   順番に流しても、土台となるテーブルが存在せず 003 以降が全て
--   失敗する（= 自己完結しない）。本ファイルはその欠落を
--   埋めるために、既存 migrations（003以降） の ALTER TABLE 文と
--   src/ 以下のアプリケーションコードが実際に参照しているカラムを
--   突き合わせて「初期状態のスキーマ」を事後的に再構築したものである。
--
-- ■ 適用順序
--   1. 本ファイル (000_init_schema.sql) を最初に実行する
--   2. その後 migrations/003_*.sql 〜 032_*.sql を番号の昇順で実行する
--   （003 より前の 001/002 は現存せず欠番。おそらく手動作成〜本ファイル
--    相当の初期構築作業がそこに該当していたと推測される。）
--
-- ■ 重要な注意事項（推測に基づく再構築であることについて）
--   - 本ファイルは実際に稼働中の Supabase プロジェクトのスキーマを
--     直接ダンプしたものではなく、(a) 既存 migration が ALTER TABLE で
--     後から追加したカラムを逆引きし、(b) src/ 以下のコードが
--     .select() / .insert() / .update() / .eq() で参照しているカラム名・
--     使われ方から型を推測する、という2つの方法で再構築している。
--   - そのため、既存環境のスキーマとの間に差異がある可能性がある。
--     本ファイルと実際の Supabase 上のスキーマが食い違う場合は、
--     Supabase 側の実スキーマを正とすること。
--   - カラムごとに「migration由来（確度：高）」「コードからの推測
--     （確度：中〜低）」をコメントで区別している。型が確信できない
--     カラムは `-- TODO: 型要確認` を付けたうえで text 型としている。
--   - 既存 migrations で後から ADD COLUMN されることが判明している
--     カラムは、重複定義を避けるためあえて本ファイルには含めていない
--     （多くは冪等な IF NOT EXISTS 付きなので重複しても実害は無いが、
--     責務を明確にするため意図的に分離した）。
--
-- ============================================================

-- gen_random_uuid() を使うために pgcrypto を有効化
-- (Supabase プロジェクトではデフォルトで有効なことが多いが、念のため明示)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. accounts テーブル
-- ------------------------------------------------------------
-- 連携している Instagram ビジネスアカウントの情報を保持する。
-- 003, 005, 012, 017, 021, 026(※competitor_accounts側), 027, 029, 030
-- の各 migration から ALTER TABLE ADD COLUMN されているため、
-- CREATE TABLE を行う migration が存在しない基盤テーブルと判断。
--
-- 除外したカラム（既存 migration で後から追加されるため、ここでは作らない）:
--   webhook_api_key                                  (012)
--   tenant_id                                        (017)
--   dm_auto_reply_enabled 等 DM関連6カラム              (021)
--   page_id, page_access_token_encrypted,
--   app_scoped_user_id, token_expires_at,
--   webhook_subscribed_at, webhook_subscribed_fields,
--   oauth_migrated_at                                (027)
--   comment_auto_reply_enabled 等 コメント自動返信3カラム (030)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.accounts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Instagram ビジネスアカウントID。他の多くのテーブル(schedule_rules,
  -- media_library, post_history, insight_job_queue 等)から account_id として
  -- 文字列参照される「事実上の外部キー」。
  -- 005 migration が `accounts_instagram_id_unique` という名前のUNIQUE制約を
  -- 「無ければ追加する」形で導入しているため、本来は最初から UNIQUE で
  -- あった可能性が高いと判断し、ここでは UNIQUE を付与する
  -- (Postgresの自動生成制約名は accounts_instagram_id_key となり、
  --  005 の DO ブロックは名前不一致のため無害に再度 UNIQUE 制約を追加する
  --  だけなので、重複しても実害はない)。
  -- 確度: 高 (accounts/route.ts 他、全APIで .eq('instagram_id', ...) 多用)
  instagram_id     TEXT NOT NULL UNIQUE,

  -- 確度: 高 (accounts/route.ts POST: username: igData.username || null)
  username         TEXT,

  -- 確度: 高 (accounts/route.ts POST: display_name: igData.name || ...)
  display_name     TEXT,

  -- 確度: 高 (accounts/route.ts POST: avatar_url: igData.profile_picture_url)
  avatar_url       TEXT,

  -- 確度: 高 (accounts/route.ts POST: followers_count: igData.followers_count || 0)
  followers_count  INTEGER NOT NULL DEFAULT 0,

  -- 確度: 高 (accounts/route.ts POST: posts_count: igData.media_count || 0
  --   ※ Instagram Graph API 側のフィールド名は media_count だが、
  --     DBカラム名は posts_count にマッピングされている)
  posts_count      INTEGER NOT NULL DEFAULT 0,

  -- 確度: 高 (accounts/route.ts POST: engagement_rate: 0 で初期化)
  -- TODO: 型要確認 (numeric/real どちらか未確定。media_insights.engagement_rate
  --   に合わせて REAL としている)
  engagement_rate  REAL NOT NULL DEFAULT 0,

  -- 確度: 高。値は 'connected' がデフォルト。'disconnected'/'expired' 等も
  --   フロント型(src/types/index.ts の InstaAccount.status)から推測されるが
  --   CHECK制約が既存migrationに無いため自由入力の TEXT として定義。
  status           TEXT NOT NULL DEFAULT 'connected',

  -- 確度: 高 (accounts/route.ts POST: category: '未分類' で初期化)
  category         TEXT NOT NULL DEFAULT '未分類',

  -- 確度: 高。トークングループの束ね用ラベル (TEXT)。
  --   insight_job_queue.token_group_id / api_request_log.token_group_id も
  --   同じく TEXT で定義されているため型を揃えた。
  token_group_id   TEXT,

  -- 確度: 高 (一覧取得で .order('created_at', {ascending: false}) を使用)
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()

  -- 備考: updated_at はコード上どこからも参照されておらず、
  --   存在しない可能性が高いため本ファイルには含めていない。
);

COMMENT ON TABLE public.accounts IS
  '連携している Instagram ビジネスアカウント。migrations/000で再構築した基盤テーブル（実スキーマと差異があれば実スキーマが正）。';

-- ============================================================
-- 2. media_library テーブル
-- ------------------------------------------------------------
-- 投稿予定/投稿済みメディア（画像・動画・テキスト下書き）のストック管理。
-- 003, 007, 013, 014, 017, 031, 032 の各 migration から
-- ALTER TABLE ADD COLUMN されているため基盤テーブルと判断。
--
-- 除外したカラム（既存 migration で後から追加されるため、ここでは作らない）:
--   error_message, failed_at                          (007)
--   video_parameters                                  (013)
--   carousel_group_id, carousel_order                 (014)
--   placement                                         (003)
--   tenant_id                                         (017)
--   first_comment                                     (031)
--   approval_status, submitted_by, approved_by,
--   approved_at, rejection_reason                     (032)
--
-- 不確実な点:
--   src/app/api/library/failed/route.ts が
--   `.select('id, media_type, content_type, file_url, caption, created_at, error_message')`
--   のように media_library から media_type という列も selectしているが、
--   media_type は migrations/004, 009 で media_insights 専用として
--   追加されたカラムであり、media_library に対する ADD COLUMN は
--   一切存在しない。このコードのクエリはカラム不在でエラーになる
--   可能性が高く、アプリ側のバグ（コピペミス）である疑いが強いため、
--   本ファイルには media_type カラムを追加していない
--   （断定できないため要目視確認・要修正候補として記録のみ行う）。
-- ============================================================
CREATE TABLE IF NOT EXISTS public.media_library (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- accounts.instagram_id と同じ値を文字列として持つ「事実上の外部キー」。
  -- 003 のマイグレーション（仮想IDハック廃止）により account_id 単体に
  -- FK制約が存在しないことが確定している（過去は "123_feed" のような
  -- サフィックス付き値も入っていたため）。
  -- 確度: 高
  account_id     TEXT NOT NULL,

  -- 確度: 高 (library/route.ts POST body の caption をそのまま insert)
  caption        TEXT,

  -- 確度: 高 (upload/route.ts, upload-complete/route.ts で insert)
  file_name      TEXT,

  -- 確度: 高 (同上。空文字 '' を許容する挙動も確認: library/route.ts POST)
  file_url       TEXT,

  -- 確度: 高。013 migration の `CREATE INDEX idx_media_library_jobs
  --   ON media_library (status, content_type)` により、013 時点で
  --   既に存在する基盤カラムだと確定している。
  content_type   TEXT,

  -- 確度: 高。同じく013のインデックスで存在が確定。
  --   値は draft/queued/processing/publishing/published/failed/completed 等
  --   (CHECK制約は既存migrationに見当たらないため自由入力の TEXT)。
  status         TEXT NOT NULL DEFAULT 'queued',

  -- 確度: 高。キュー内の並び順。新規投入時は
  --   「同一 account_id + placement の最大値 + 1」で採番される
  --   (library/route.ts, upload-complete/route.ts)。
  sort_order     INTEGER DEFAULT 0,

  -- 確度: 高。投稿成功時刻 (cron/route.ts, posts/publish/route.ts で
  --   new Date().toISOString() をセット)。
  published_at   TIMESTAMPTZ,

  -- 確度: 高。投稿成功後の Instagram 側メディアID
  --   (cron/route.ts, posts/publish/route.ts)。
  ig_media_id    TEXT,

  -- 確度: 中〜高 (Supabase の一般的な慣習 + created_at でのソートが多用される)
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.media_library IS
  '投稿予定/投稿済みメディアのストック。migrations/000で再構築した基盤テーブル（実スキーマと差異があれば実スキーマが正）。';

-- ============================================================
-- 3. schedule_rules テーブル
-- ------------------------------------------------------------
-- アカウント×投稿先(placement)ごとの自動投稿スケジュールルール。
-- 003, 017 の各 migration から ALTER TABLE ADD COLUMN されているため
-- 基盤テーブルと判断。
--
-- 除外したカラム:
--   placement    (003)
--   tenant_id    (017)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.schedule_rules (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- 確度: 高。003 migration が
  --   `ALTER TABLE schedule_rules DROP CONSTRAINT IF EXISTS schedule_rules_account_id_key;`
  --   という形で「account_id 単体の UNIQUE 制約」の削除を行っており、
  --   `schedule_rules_account_id_key` は Postgres が
  --   `UNIQUE` インライン修飾子から自動生成する制約名そのものと一致する。
  --   これは「account_id に元々 UNIQUE 制約付きで1アカウント1ルールの
  --   設計だった」ことの直接的な根拠であるため、ここでは
  --   意図的に UNIQUE を付与し、003 の DROP CONSTRAINT が
  --   想定通り機能するようにしている。
  account_id   TEXT NOT NULL UNIQUE,

  -- 確度: 高 ('fixed' = 固定時刻, 'random' = ランダム投稿。schedule/route.ts, cron/route.ts)
  rule_type    TEXT NOT NULL DEFAULT 'fixed',

  -- 確度: 高。固定時刻のリスト。文字列配列 or {time: string} オブジェクト配列の
  --   どちらも受け付けるコードになっているため JSONB として定義。
  fixed_times  JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- 確度: 高。ランダム投稿時の1日あたり投稿数プリセット文字列
  --   (例: '1日3回', '1時間に1回 (計24回)', '1日1回')。
  daily_posts  TEXT NOT NULL DEFAULT '1日3回',

  -- 確度: 高。ランダム投稿の活動時間帯プリセット文字列
  --   (例: '24時間', '日中のみ (08:00 - 22:00)', '夜間のみ (20:00 - 02:00)')。
  active_hours TEXT NOT NULL DEFAULT '24時間',

  -- 確度: 高 (schedule/route.ts, cron/route.ts の .eq('enabled', true))
  enabled      BOOLEAN NOT NULL DEFAULT true,

  -- 確度: 中〜低 (コード上の明示参照は無いが、Supabase の一般的な慣習として推測)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.schedule_rules IS
  'アカウント×投稿先ごとの自動投稿スケジュールルール。migrations/000で再構築した基盤テーブル（実スキーマと差異があれば実スキーマが正）。';

-- ============================================================
-- 4. post_history テーブル
-- ------------------------------------------------------------
-- 投稿実行履歴（成功/失敗を問わず1回の投稿試行につき1行）。
-- 031 migration が first_comment_posted / first_comment_error を
-- ALTER TABLE で追加している以外に CREATE TABLE を行う migration が
-- 存在しないため基盤テーブルと判断。
--
-- 除外したカラム:
--   first_comment_posted, first_comment_error (031)
--
-- 不確実な点（重要）:
--   post_history.tenant_id はアプリコード
--   (src/app/api/posts/route.ts, src/app/api/posts/publish/route.ts) から
--   .eq('tenant_id', ...) / insert({tenant_id: ...}) の形で明確に
--   参照されているが、017 (マルチテナント基盤導入) の ALTER TABLE 対象
--   リストには post_history が含まれておらず、他のどの migration にも
--   post_history へ tenant_id を追加する ALTER TABLE が存在しない。
--   これは「Supabase ダッシュボードで tenant_id 列だけ手動追加された」
--   可能性が高いことを示す一例であり、本ファイルではコードの実態に
--   合わせて tenant_id 列を追加している。
--   ただし 000 実行時点では public.tenants テーブルがまだ存在しない
--   （tenants は 017 で作成される）ため、他テーブルの tenant_id のような
--   `REFERENCES public.tenants(id)` は付与せず、UUID型のみ定義する。
-- ============================================================
CREATE TABLE IF NOT EXISTS public.post_history (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- 確度: 高。他テーブルと異なり、対応する ALTER TABLE がどの migration にも
  --   存在しないため、017 の対象漏れ or 手動追加と推測される。上記参照。
  -- TODO: 型要確認（他の tenant_id 列は全て UUID REFERENCES tenants(id) の
  --   ため合わせているが、FKは 000 実行時点で tenants が無いため付与しない）
  tenant_id          UUID,

  -- 確度: 高 (posts/publish/route.ts insert, posts/route.ts .eq('account_id', ...))
  account_id         TEXT NOT NULL,

  -- 確度: 高。'story'/'feed'/'reels'/'carousel' のいずれか
  --   (posts/publish/route.ts のバリデーションで確認)。
  post_type          TEXT NOT NULL,

  -- 確度: 高
  media_url          TEXT,

  -- 確度: 高。media_library.id を指す「事実上の外部キー」だが、
  --   media_library 側にも明示的な FK 制約は存在しないため踏襲し、
  --   FK制約は付与していない。
  media_library_id   UUID,

  -- 確度: 高
  caption            TEXT,

  -- 確度: 高。投稿直後(コンテナ作成直後)に発行される Instagram 側の
  --   メディアコンテナID (posts/publish/route.ts)。
  ig_container_id    TEXT,

  -- 確度: 高。公開完了後に判明する Instagram 側の実メディアID。
  ig_media_id        TEXT,

  -- 確度: 高。'pending'（コンテナ作成直後） → 'published'（公開成功） /
  --   'failed'（失敗）の状態遷移。
  status             TEXT NOT NULL DEFAULT 'pending',

  -- 確度: 高
  error_message      TEXT,

  -- 確度: 中 (accounts.token_group_id, api_request_log.token_group_id と同じ用途)
  token_group_id     TEXT,

  -- 確度: 高 (公開完了時刻)
  published_at       TIMESTAMPTZ,

  -- 確度: 高 (posts/route.ts が .order('created_at', {ascending: false}) を使用)
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.post_history IS
  '投稿実行履歴（成功/失敗を問わず1試行=1行）。migrations/000で再構築した基盤テーブル（実スキーマと差異があれば実スキーマが正）。tenant_idは017以降の対象漏れの可能性がある列。';

-- ============================================================
-- 基本的な検索用インデックス
-- ------------------------------------------------------------
-- 既存 migration には存在しないが、account_id によるフィルタが
-- 全APIで極めて高頻度に行われているため、実運用上ほぼ確実に
-- 必要となる基礎的なインデックスのみ最小限追加する。
-- (どのmigrationにも根拠が無い「新規追加」であることを明記)
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_media_library_account_id ON public.media_library (account_id);
-- schedule_rules.account_id は 000 では UNIQUE 制約により、003 以降は複合インデックス
-- (account_id, placement) の先頭列で索引されるため、単独インデックスは冗長。追加しない。
CREATE INDEX IF NOT EXISTS idx_post_history_account_id ON public.post_history (account_id);
CREATE INDEX IF NOT EXISTS idx_post_history_tenant_id ON public.post_history (tenant_id);

-- ============================================================
-- 完了確認クエリ（実行後にこれで検証）
-- ============================================================
-- SELECT table_name FROM information_schema.tables
--   WHERE table_schema='public'
--     AND table_name IN ('accounts','media_library','schedule_rules','post_history');
-- 上記で4件返ってくれば基盤テーブルの作成は成功。
-- 続けて migrations/003_*.sql 〜 032_*.sql を番号順に実行すること。
