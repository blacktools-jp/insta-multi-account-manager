# セキュリティ

## 脆弱性の報告

このリポジトリの脆弱性を見つけた場合は、公開の Issue に詳細を書かず、GitHub の非公開報告（Security > Report a vulnerability）から連絡してください。対応の期限は約束できません。

## 自分の環境で動かすときの必須事項

このアプリは Instagram のアクセストークンや各社の API キーを扱います。

- `CONFIG_ENCRYPTION_KEY` と `CRON_SECRET` は必ず自分で生成して設定する（`openssl rand -hex 32`）。サンプルの値をそのまま使わない。
- `SUPABASE_SERVICE_ROLE_KEY` はサーバー環境変数としてのみ扱い、クライアントのコードやログに出さない。
- `.env.local` と `system-config.json` をコミットしない。どちらも `.gitignore` に入っています。
- Supabase Auth のメールサインアップを有効にしたまま公開しない。利用者を限定する場合はサインアップを止め、ユーザーは管理者が作成する。
- `migrations/035_security_rls_reports.sql` まで適用し、全テーブルで RLS を有効にした状態にする。DB アクセスはサーバー側に限定する設計で、認可はアプリ層（`src/lib/auth.ts` ほか）でも行います。
- 本番は HTTPS 必須。`ALLOW_INSECURE_HTTP_COOKIES` は開発環境でのみ使う。
- `ALLOW_SELF_TENANT_CREATION` は、利用者自身にテナントを作らせる必要がある場合だけ有効にする。
- Cron のシークレットはクエリ文字列ではなくヘッダーで渡す（ログに残さないため）。
- 依存パッケージは自分で更新し、`npm audit` を確認する。

## サポート

自社運用のために作ったコードの公開であり、サポートや修正期限の約束はありません。使う場合は自分の環境で検証してください。
