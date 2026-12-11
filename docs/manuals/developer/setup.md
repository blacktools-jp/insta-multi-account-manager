# セットアップ

自分の環境で動かすための骨格です。Meta 側のアプリ作成、権限、審査の手順は変わるため、ここではこのアプリが前提にしているものだけを書きます。実際の申請手順は Meta for Developers の現行ドキュメントを確認してください。

## 前提

- Node.js 22 系と npm
- Supabase プロジェクト（PostgreSQL、Auth、Storage）
- Meta アプリと、Instagram Graph API の権限を持つアクセストークン
- Instagram のビジネスまたはクリエイターアカウント、連携する Facebook ページ
- 本番運用では HTTPS の公開 URL と、Cron を実行できる環境

アプリの `basePath` は `/insta-manager` 固定です。公開 URL はこのパスを含めた形（例: `https://your-domain.example.com/insta-manager`）で考えてください。

## 1. Supabase

1. プロジェクトを作成する。
2. SQL Editor で `migrations/` の SQL を番号順に実行する。`000_init_schema.sql` が最初で、`001` と `002` は欠番です。`010` は 2 ファイルあります。
   - `000` は後続の migration とコードから再構築した初期スキーマで、新規環境で無修正で通る保証はありません。冒頭のコメントを読んでください。
   - `028` は利用者の所属を自動では作りません。`tenant_members` への登録は管理者が明示的に行います。
   - `035` は全テーブルで RLS を有効にし、anon / authenticated 向けの許可ポリシーを除去します。DB アクセスはサーバー側の service_role に限定する設計です。
3. Storage に `media_storage` バケットを作る。投稿素材は Meta のサーバーから取得できる URL である必要があるため、公開範囲はその前提で決めてください。
4. Auth の利用者は管理者が作成する運用を勧めます。メールサインアップを有効にしたまま公開すると、第三者がユーザーを作れます。
5. Settings > API から Project URL、anon key、service_role key を取得する。

## 2. 環境変数

```bash
cp .env.example .env.local
```

必須は Supabase の 3 つ、`NEXTAUTH_URL`（自分の公開 URL、`basePath` 込み、末尾スラッシュなし）、`CONFIG_ENCRYPTION_KEY`、`CRON_SECRET` です。鍵はどちらも自分で生成してください。

```bash
openssl rand -hex 32
```

`CONFIG_ENCRYPTION_KEY` を失うと、暗号化して保存したトークンは復号できません。バックアップを取ってください。

最初の管理者は `SYSTEM_ADMIN_EMAILS`（または `SYSTEM_ADMIN_USER_IDS`）に指定します。テナントが 1 件も無い状態では最初のテナントを作成できますが、migration 017 が既定テナントを作るため、通常はシステム管理者として入ってテナントと所属を整える形になります。

Meta のアプリ ID とシークレット、AI プロバイダのキーは、起動後に設定画面から入力して DB に暗号化保存する設計です。`META_APP_ID` / `META_APP_SECRET` は環境変数でも渡せます。

## 3. Meta アプリ

- Instagram Graph API を有効にし、投稿とインサイトに必要な権限（`instagram_basic`、`instagram_content_publish`、`instagram_manage_insights`、`pages_read_engagement` など）を用意する。DM やコメントの自動返信を使う場合は追加の権限と Webhook が要ります。
- 自分のアカウントだけで使う場合でも、権限の種類によってはアプリ審査やビジネス認証が必要になります。
- OAuth のリダイレクト先には `<NEXTAUTH_URL>/api/auth/meta/callback` を、Webhook を使う場合は `<NEXTAUTH_URL>/api/webhook/instagram` を登録します。
- トークンには有効期限があります。更新の運用を自分で用意してください。

## 4. 起動

```bash
npm install
npm run dev      # 開発
npm run build && npm run start   # 本番
```

プロセス管理（systemd、PM2 など）とリバースプロキシは、自分の環境に合わせて用意してください。動画のアップロードがあるため、プロキシ側の本文サイズ上限はアプリ側の設定（100MB）に合わせてください。

## 5. Cron

予約投稿は外部から `/api/cron` を呼んで実行します。`CRON_SECRET` は `x-cron-secret` ヘッダー（または `Authorization: Bearer`）で渡してください。クエリ文字列でも渡せますが、ログに残るため勧めません。

```bash
curl -fsS -H "x-cron-secret: $CRON_SECRET" http://localhost:3000/insta-manager/api/cron
```

インサイトの自動収集と古いファイルの掃除にも、それぞれのエンドポイントを呼ぶ Cron が要ります。ログをファイルに残す場合は、その場所を `CRON_LOG_PATH` に指定するとシステムログ画面から読めます。

## 6. 動作確認

```bash
npm test
npm run lint
npx tsc --noEmit
```

テストはモック中心のユニットテストで、実際の Meta API や Supabase には接続しません。投稿が通るかどうかは、自分のアプリとアカウントで 1 本試して確認してください。
