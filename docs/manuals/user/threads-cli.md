# Threads 投稿ガイド（UI / API）

Threads のみへ即時投稿する手順です。Instagram への同時投稿は行いません。

## UI から投稿

ログイン後、サイドバー「Threads 投稿」（`/insta-manager/threads`）を開きます。

1. 投稿アカウントを選択
2. Threads User ID とアクセストークンを登録（初回のみ）
3. テキスト、または画像 URL とキャプションを入力して投稿

## 前提

1. `migrations/034_accounts_threads_columns.sql` を実行済み
2. サーバーに `CONFIG_ENCRYPTION_KEY` が設定済み
3. Meta アプリで Threads が有効（`threads_basic`、`threads_content_publish` など）
4. Threads User ID と投稿可能なアクセストークンを取得済み
5. API から呼ぶ場合は、管理画面で当該アカウントの API キー（`X-API-KEY`）を取得済み

## API から投稿

ベース URL は自分の環境のものに読み替えてください。

```bash
export THREADS_API_BASE="https://your-domain.example.com/insta-manager"
export THREADS_API_KEY="<アカウントのAPIキー>"
export THREADS_ACCOUNT_ID="<Instagram Business Account ID>"
```

資格情報の登録（初回のみ）と状態確認:

```bash
curl -X PUT "$THREADS_API_BASE/api/threads/credentials" \
  -H "Content-Type: application/json" -H "X-API-KEY: $THREADS_API_KEY" \
  -d "{\"accountId\":\"$THREADS_ACCOUNT_ID\",\"threadsUserId\":\"<Threads User ID>\",\"accessToken\":\"<Threads アクセストークン>\"}"

curl "$THREADS_API_BASE/api/threads/credentials?accountId=$THREADS_ACCOUNT_ID" \
  -H "X-API-KEY: $THREADS_API_KEY"
```

`configured: true` になれば登録できています。トークン本体は API から返りません。

テキスト投稿:

```bash
curl -X POST "$THREADS_API_BASE/api/threads/publish" \
  -H "Content-Type: application/json" -H "X-API-KEY: $THREADS_API_KEY" \
  -d "{\"accountId\":\"$THREADS_ACCOUNT_ID\",\"mediaType\":\"TEXT\",\"text\":\"投稿本文\"}"
```

本文は最大 500 文字です。`textOverflow` に `truncate` を指定すると先頭 500 文字に切って投稿します（既定は `reject` で 400）。

画像投稿では `mediaType` を `IMAGE` にし、`imageUrl` に Meta のサーバーから取得できる公開 HTTPS URL を渡します。ローカルパスは使えません。

## 失敗時の見方

| 症状 | 対処 |
|------|------|
| 401 | API キーとアカウント ID の組み合わせを確認 |
| 400 資格情報未設定 | 資格情報を登録し直す |
| 400 文字数 | 本文を短くするか `textOverflow: "truncate"` |
| 500 カラムがない | migration 034 を実行 |
| 502 Graph | トークン権限、Threads User ID、画像 URL の公開可否 |

詳細は [docs/api.md](../../api.md) の Threads 節を参照してください。

## やらないこと

- Instagram への同時投稿
- 予約投稿、Cron、メディアライブラリとの連携
- アプリ内での画像生成（公開 URL を渡す）
