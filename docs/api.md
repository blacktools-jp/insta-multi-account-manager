# API リファレンス仕様書

本ドキュメントは、insta-multi-account-manager の全APIエンドポイントの仕様を定義します。

---

## 認証方式

全APIは `X-API-KEY` ヘッダーによるアカウント単位認証を必須とします。

```
X-API-KEY: sk_hook_xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

キーは `accounts` テーブルの `webhook_api_key` カラムに格納されたUUID v4形式の文字列です。
管理画面の [アカウント管理] → [APIキー管理] から確認・再生成が可能です。

---

## エンドポイント一覧

| メソッド | パス | 用途 | 認証 |
|---------|------|------|------|
| `GET` | `/api/library/jobs` | 未処理ジョブの取得 | ✅ 必須 |
| `POST` | `/api/library` | メディア情報の登録 | ✅ 必須 |
| `PATCH` | `/api/library` | メディア情報の更新 | ✅ 必須 |
| `DELETE` | `/api/library` | メディアの削除 | ✅ 必須 |
| `POST` | `/api/library/upload` | ファイルのアップロード（旧：Node経由） | ✅ 必須 |
| `POST` | `/api/library/upload-url` | 署名付きアップロードURLの発行（推奨） | ✅ 必須 |
| `POST` | `/api/library/upload-complete` | 直PUT完了後にDBレコード作成（推奨） | ✅ 必須 |
| `GET` | `/api/accounts/key` | APIキーの取得（UI専用） | セッション |
| `PATCH` | `/api/accounts/key` | APIキーの再生成（UI専用） | セッション |
| `PUT` | `/api/threads/credentials` | Threads 資格情報の登録 | ✅ 必須 |
| `GET` | `/api/threads/credentials` | Threads 資格情報の登録状態 | ✅ 必須 |
| `POST` | `/api/threads/publish` | Threads 即時投稿（TEXT / IMAGE） | ✅ 必須 |

---

## `GET /api/library/jobs` — ジョブ取得

外部ワーカーが未処理の動画生成ジョブを取得するエンドポイント。

### リクエスト
```http
GET /insta-manager/api/library/jobs HTTP/1.1
Host: your-domain.com
X-API-KEY: sk_hook_xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

### レスポンス（成功 / 200）
```json
{
  "success": true,
  "jobs": [
    {
      "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      "caption": "動画に表示するテキスト本文",
      "video_parameters": {
        "template_id": "news",
        "bg_color": "#000000",
        "font_size": 24
      },
      "created_at": "2026-04-07T03:00:00.000Z"
    }
  ]
}
```

### レスポンス（認証エラー / 401）
```json
{ "success": false, "error": "Invalid API Key." }
```

### 抽出条件
- `account_id` = APIキーに紐づくアカウント
- `status` = `'queued'`
- `content_type` = `'text/plain'`
- 上限: 50件
- ソート: `sort_order` 昇順

---

## `PATCH /api/library` — メディア情報更新

メディアの並び順、キャプション、動画パラメータ、ステータスを更新する。

### リクエスト
```http
PATCH /insta-manager/api/library HTTP/1.1
Host: your-domain.example.com
Content-Type: application/json
X-API-KEY: sk_hook_xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx

{
  "accountId": "17841400000000000",
  "items": [
    {
      "id": "a1b2c3d4-...",
      "sort_order": 0,
      "caption": "更新されたキャプション",
      "video_parameters": {
        "template_id": "news",
        "bg_color": "#FF0000",
        "font_size": 32
      },
      "status": "processing"
    }
  ]
}
```

### フィールド仕様

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| `accountId` | string | ✅ | Instagram Business Account ID |
| `items` | array | ✅ | 更新対象の配列 |
| `items[].id` | string | ✅ | media_library の UUID |
| `items[].sort_order` | number | - | 表示順 |
| `items[].caption` | string | - | キャプション |
| `items[].video_parameters` | object | - | Remotion用パラメータ（10KB上限） |
| `items[].status` | string | - | ステータス遷移 (`processing`/`failed`) |

### レスポンス
- 成功: `{ "success": true }`
- バリデーション失敗 (400): `{ "success": false, "error": "video_parameters exceeds 10KB limit" }`
- 認証失敗 (401): `{ "success": false, "error": "Invalid API Key or Account ID mismatch." }`

---

## `DELETE /api/library` — メディア削除

### リクエスト
```http
DELETE /insta-manager/api/library HTTP/1.1
Content-Type: application/json
X-API-KEY: sk_hook_...

{ "id": "a1b2c3d4-...", "file_url": "https://...", "accountId": "17841400000000000" }
```

### レスポンス
- 成功: `{ "success": true }`
- 認証失敗 (401): `{ "success": false, "error": "Unauthorized" }`

---

## `POST /api/library/upload` — ファイルアップロード

ファイルを Supabase Storage にアップロードし、`media_library` に登録する。
`replaceId` が指定された場合、既存のテキスト行を動画に「昇格」させる。

### リクエスト（通常アップロード）
```http
POST /insta-manager/api/library/upload HTTP/1.1
X-API-KEY: sk_hook_...
Content-Type: multipart/form-data

FormData:
  - accountId: "17841400000000000"
  - file: <バイナリデータ>
```

### リクエスト（replaceId指定 = ワーカー納品）
```http
POST /insta-manager/api/library/upload HTTP/1.1
X-API-KEY: sk_hook_...
Content-Type: multipart/form-data

FormData:
  - accountId: "17841400000000000"
  - replaceId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
  - file: <MP4バイナリデータ>
```

### レスポンス
- 通常アップロード: `{ "success": true, "replaced": false, "url": "https://..." }`
- replaceId上書き: `{ "success": true, "replaced": true, "id": "...", "url": "https://..." }`

---

## `POST /api/library/upload-url` — 署名付きアップロードURL発行 (推奨)

Supabase Storage への直アップロード用の署名付き URL を発行する。
旧 `/api/library/upload` は Node.js がファイル全体をメモリに載せるため OOM リスク
があったが、本エンドポイントは URL 発行のみで実ファイルは扱わない。

### リクエスト
```http
POST /insta-manager/api/library/upload-url HTTP/1.1
Content-Type: application/json
X-API-KEY: sk_hook_...

{
  "accountId": "17841400000000000",
  "fileName": "video.mp4",
  "contentType": "video/mp4"
}
```

### レスポンス
```json
{
  "success": true,
  "signedUrl": "https://<supabase>/storage/v1/object/upload/sign/...",
  "token": "<upload token>",
  "path": "1700000000000_uuid.mp4",
  "publicUrl": "https://<supabase>/storage/v1/object/public/media_storage/<path>"
}
```

### クライアント側の直PUT例
```js
// 1. URL発行
const { signedUrl, path, publicUrl } = await fetch('/api/library/upload-url', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-API-KEY': key },
  body: JSON.stringify({ accountId, fileName: file.name, contentType: file.type }),
}).then(r => r.json());

// 2. Supabase Storage へ直PUT (Node経由しない)
await fetch(signedUrl, {
  method: 'PUT',
  headers: { 'Content-Type': file.type },
  body: file,
});

// 3. DBにレコード作成
await fetch('/api/library/upload-complete', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-API-KEY': key },
  body: JSON.stringify({ accountId, path, publicUrl, fileName: file.name, contentType: file.type }),
});
```

---

## `POST /api/library/upload-complete` — 直PUT完了後のDB登録

署名付きURL経由のアップロード完了後に呼ぶ。実ファイルは Storage に既にあるため
整合性チェック (ファイル存在確認) のみ行い、DB にレコードを作成する。

### リクエスト
```http
POST /insta-manager/api/library/upload-complete HTTP/1.1
Content-Type: application/json
X-API-KEY: sk_hook_...

{
  "accountId": "17841400000000000",
  "path": "1700000000000_uuid.mp4",
  "publicUrl": "https://...",
  "fileName": "video.mp4",
  "contentType": "video/mp4",
  "placement": "feed",
  "replaceId": null
}
```

### レスポンス
- 新規登録: `{ "success": true, "replaced": false, "id": "...", "url": "https://..." }`
- replaceId 指定: `{ "success": true, "replaced": true, "id": "...", "url": "https://..." }`
- ファイル未アップロード (400): `{ "success": false, "error": "Uploaded file not found in storage. ..." }`

---

## Threads 投稿 API（CLI 向け）

Instagram との同時投稿は行いません。Threads のみを即時投稿します。

**事前準備**

1. Meta アプリで Threads 権限（`threads_basic`, `threads_content_publish` 等）を取得し、Threads 用アクセストークンと Threads User ID を用意する
2. Supabase で `migrations/034_accounts_threads_columns.sql` を実行する
3. サーバーに `CONFIG_ENCRYPTION_KEY` が設定されていること
4. 管理画面の API キー（`X-API-KEY`）を用意する

### `PUT /api/threads/credentials` — 資格情報登録

```http
PUT /insta-manager/api/threads/credentials HTTP/1.1
Content-Type: application/json
X-API-KEY: sk_hook_...

{
  "accountId": "17841400000000000",
  "threadsUserId": "THREADS_USER_ID",
  "accessToken": "THREADS_ACCESS_TOKEN"
}
```

成功: `{ "success": true, "threadsUserId": "...", "message": "..." }`

### `GET /api/threads/credentials` — 登録状態確認

```http
GET /insta-manager/api/threads/credentials?accountId=17841400000000000
X-API-KEY: sk_hook_...
```

成功: `{ "success": true, "configured": true, "threadsUserId": "...", "hasAccessToken": true }`  
※ トークン本体は返しません。

### `POST /api/threads/publish` — 即時投稿

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| `accountId` | string | ✅ | Instagram Business Account ID（APIキー紐付け用） |
| `mediaType` | string | ✅ | `TEXT` または `IMAGE` |
| `text` | string | TEXT時✅ / IMAGE時任意 | 本文（最大500文字） |
| `imageUrl` | string | IMAGE時✅ | Meta から到達可能な **公開** 画像 URL |
| `textOverflow` | string | - | `reject`（既定）= 500字超で400 / `truncate` = 先頭500字に切って投稿 |

#### テキスト投稿（PowerShell）

```powershell
curl.exe -X POST "https://your-domain.example.com/insta-manager/api/threads/publish" `
  -H "Content-Type: application/json" `
  -H "X-API-KEY: sk_hook_xxxx" `
  -d "{\"accountId\":\"17841400000000000\",\"mediaType\":\"TEXT\",\"text\":\"CLIからのThreads投稿テスト\"}"
```

#### 画像投稿（PowerShell）

```powershell
curl.exe -X POST "https://your-domain.example.com/insta-manager/api/threads/publish" `
  -H "Content-Type: application/json" `
  -H "X-API-KEY: sk_hook_xxxx" `
  -d "{\"accountId\":\"17841400000000000\",\"mediaType\":\"IMAGE\",\"imageUrl\":\"https://example.com/photo.jpg\",\"text\":\"画像付き投稿\"}"
```

#### 成功レスポンス

```json
{
  "success": true,
  "threadsMediaId": "1789...",
  "containerId": "1788...",
  "mediaType": "IMAGE",
  "apiCalls": 3
}
```

#### 主なエラー

| HTTP | 内容 |
|------|------|
| 400 | パラメータ不足 / mediaType 不正 / text 必須欠落 / imageUrl 不正 / text 500字超（reject）/ 資格情報未登録 |
| 401 | APIキー不正 or accountId 不一致 |
| 404 | アカウント未登録 |
| 500 | DB・暗号化鍵・migration 未適用・トークン復号失敗 |
| 502 | Threads Graph API 側エラー（トークン失効・画像取得失敗・コンテナ処理失敗など） |

運用手順（UI・資格情報・AI パイプ例）: [docs/manuals/user/threads-cli.md](./manuals/user/threads-cli.md)  
管理画面 UI: `/insta-manager/threads`（セッション認証。同じ credentials / publish API を使用）

**注意**

- `imageUrl` は JPEG/PNG など Threads 仕様に合う公開 URL であること（ローカルパス不可）
- 画像はコンテナ処理完了を待ってから公開するため、TEXT より時間がかかります
- 1 プロフィールあたりおおよそ 24 時間 250 投稿の上限があります

---

## ジョブステータス遷移

```
queued → processing → completed
  ↓         ↓
 (失敗時)   (失敗時)
  └─→ failed ←─┘
```

| ステータス | 意味 | 遷移タイミング |
|-----------|------|---------------|
| `queued` | 待機中 | テキスト登録時の初期値 |
| `processing` | 処理中 | ワーカーがPATCHで更新 |
| `completed` | 完了 | POST /upload のreplaceId処理時 |
| `failed` | 失敗 | ワーカーがPATCHで更新 |

> **注意**: v1は単一ワーカー前提の設計です。複数ワーカー同時運用にはDB排他制御が必要です。
