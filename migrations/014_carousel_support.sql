-- カルーセル投稿対応: media_library テーブルにカルーセルグループ管理カラムを追加
-- carousel_group_id: 同一UUIDを共有するレコードが1つのカルーセルを構成
-- carousel_order: カルーセル内の表示順(0始まり)、NULLは通常の単体投稿

ALTER TABLE media_library ADD COLUMN carousel_group_id UUID DEFAULT NULL;
ALTER TABLE media_library ADD COLUMN carousel_order INTEGER DEFAULT NULL;

-- カルーセルグループ検索用の部分インデックス
CREATE INDEX idx_media_library_carousel ON media_library (carousel_group_id) WHERE carousel_group_id IS NOT NULL;

-- 同一グループ内の順序重複を防止する部分ユニーク制約
CREATE UNIQUE INDEX idx_media_library_carousel_order ON media_library (carousel_group_id, carousel_order) WHERE carousel_group_id IS NOT NULL;
