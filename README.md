# insta-multi-account-manager

Instagram の複数アカウントをまとめて管理し、素材のストック、予約投稿、自動投稿、投稿履歴、インサイトの収集と分析を行う Web アプリケーションです。Threads への即時投稿と、AI を使った投稿文の生成も含みます。

自社運用のために作ったものを、現行コードのまま公開しています。配布用の製品として整えたものではありません。

## できること

- 複数アカウントの接続と切り替え、トークンの暗号化保存
- 画像・動画のメディアライブラリ（ストック、並び順、承認、失敗時の再試行）
- ルールに基づく予約投稿と、Cron からの自動投稿（フィード、リール、ストーリー、カルーセル）
- 投稿履歴、アカウント・メディア単位のインサイト収集、分析画面、定期レポート
- Threads の資格情報登録と即時投稿（テキスト、画像）
- AI プロバイダを使った投稿文の生成（キーを持ち込む方式）
- テナントとロール（owner / admin / member / viewer）によるアクセス制御
- 外部スクリプトから素材を登録するための API（[docs/api.md](docs/api.md)）

## 構成

- Next.js（App Router、`basePath` は `/insta-manager` 固定）+ React + Tailwind CSS
- Supabase（PostgreSQL、Auth、Storage）。DB アクセスはサーバー側から行い、RLS を有効にしたうえでアプリ層でも認可します
- Instagram Graph API / Threads Graph API
- 予約投稿の実行はアプリ内蔵のスケジューラではなく、外部の Cron から `/api/cron` を定期的に呼ぶ方式です

## セットアップについて

クローンしてすぐ動くものではありません。動かすには、少なくとも次のものが要ります。

- 自分の Supabase プロジェクト（`migrations/` の SQL を番号順に適用し、Storage バケット `media_storage` を作る）
- 自分の Meta アプリと、対象アカウントに対する権限・アクセストークン。利用形態によっては Meta のアプリ審査（App Review）や、ビジネス認証が必要になります
- Instagram のビジネスまたはクリエイターアカウントと、連携する Facebook ページ
- HTTPS で公開できるサーバーと、Cron を回せる環境
- AI 生成を使う場合は、各プロバイダの API キー

Meta 側の権限や審査の条件は変わることがあります。トークンの取得と更新、審査の通過はこのリポジトリでは代行できません。手順の骨格は [docs/manuals/developer/setup.md](docs/manuals/developer/setup.md) に、必要な環境変数は [.env.example](.env.example) にまとめています。

`migrations/000_init_schema.sql` は、後続の migration とアプリのコードから逆算して再構築した初期スキーマです。新規環境でそのまま最後まで通ることは保証していません。適用中にエラーが出た場合は、対象のテーブルとカラムを確認しながら直してください。

## 開発

```bash
npm install
cp .env.example .env.local   # 値を埋める
npm run dev
npm test
npm run lint
```

## 注意

- アクセストークンや API キーを扱います。`CONFIG_ENCRYPTION_KEY` と `CRON_SECRET` は必ず自分で生成して設定し、`.env.local` や `system-config.json` をコミットしないでください（[SECURITY.md](SECURITY.md)）。
- Supabase Auth のメールサインアップを有効にしたまま公開すると、第三者がユーザーを作れてしまいます。利用者を限定する場合はサインアップを止め、ユーザーは管理者が作成してください。
- 投稿の自動化は Meta の規約と API の制限の範囲で使ってください。アカウントの制限や停止が起きないことは保証しません。
- 動画エディターが依存する Remotion は独自のライセンス体系（商用利用時に条件あり）です。使う場合は https://www.remotion.dev/license を確認してください。
- サポートや不具合修正の約束はありません。

## ライセンス

ライセンスは未設定です（`package.json` は `UNLICENSED`）。公開していることは、利用・複製・再配布の許諾を意味しません。

## Blacktools

作った道具の配布先は https://black-tool.net/ にまとめています。
