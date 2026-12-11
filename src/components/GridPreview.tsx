/**
 * グリッドプレビュー（ビジュアルプランナー）
 *
 * Instagram プロフィールと同じ 3 列グリッドで以下を混在表示:
 *   - 予約済み投稿 (media_library: status=queued/processing, placement=feed)
 *   - 投稿済み投稿 (post_history: status=published)
 *
 * サムネイルが無いテキスト下書きはキャプション先頭をタイル表示。
 * 予約分には「予約」バッジ、投稿済みには無印。
 */
'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { BASE_PATH } from '@/lib/constants';
import { Loader2, AlertCircle, Clock, Image as ImageIcon } from 'lucide-react';

// ──────────────────────────────────────────────
// 型定義
// ──────────────────────────────────────────────

/** media_library のアイテム（予約・処理中） */
interface LibraryItem {
  id: string;
  file_url: string | null;
  file_name: string;
  content_type: string;
  caption: string | null;
  status: string;
  sort_order: number | null;
  created_at: string;
}

/** post_history のアイテム（投稿済み） */
interface HistoryItem {
  id: string;
  account_id: string;
  media_url: string | null;
  caption: string | null;
  status: string;
  published_at: string | null;
  created_at: string;
}

/** グリッド表示用の統合アイテム */
interface GridItem {
  key: string;
  type: 'queued' | 'published';
  thumbnailUrl: string | null;
  contentType: string | null;
  caption: string | null;
  sortAt: string; // ソート用 ISO 文字列
}

interface GridPreviewProps {
  /** 対象 Instagram アカウント ID */
  accountId: string;
}

// ──────────────────────────────────────────────
// コンポーネント本体
// ──────────────────────────────────────────────

export default function GridPreview({ accountId }: GridPreviewProps) {
  const [items, setItems] = useState<GridItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** データ取得 */
  const loadData = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    setError(null);

    try {
      // 予約済み・処理中を取得（placement=feed）
      const libRes = await fetch(
        `${BASE_PATH}/api/library?accountId=${encodeURIComponent(accountId)}&placement=feed`,
      );
      // 投稿済みを取得（post_history）
      const histRes = await fetch(
        `${BASE_PATH}/api/posts?accountId=${encodeURIComponent(accountId)}&limit=50`,
      );

      if (!libRes.ok || !histRes.ok) {
        throw new Error('データの取得に失敗しました');
      }

      const libData = await libRes.json();
      const histData = await histRes.json();

      const gridItems: GridItem[] = [];

      // 予約済み・処理中アイテムを変換
      if (libData.success && Array.isArray(libData.data)) {
        for (const item of libData.data as LibraryItem[]) {
          if (item.status !== 'queued' && item.status !== 'processing') continue;
          gridItems.push({
            key: `lib-${item.id}`,
            type: 'queued',
            thumbnailUrl: item.file_url,
            contentType: item.content_type,
            caption: item.caption,
            sortAt: item.created_at,
          });
        }
      }

      // 投稿済みアイテムを変換
      if (histData.success && Array.isArray(histData.data)) {
        for (const item of histData.data as HistoryItem[]) {
          if (item.status !== 'published') continue;
          gridItems.push({
            key: `hist-${item.id}`,
            type: 'published',
            thumbnailUrl: item.media_url,
            contentType: null,
            caption: item.caption,
            sortAt: item.published_at || item.created_at,
          });
        }
      }

      // 新しい順にソート
      gridItems.sort((a, b) => {
        // 予約は投稿済みより上に表示
        if (a.type !== b.type) return a.type === 'queued' ? -1 : 1;
        return b.sortAt.localeCompare(a.sortAt);
      });

      setItems(gridItems);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '不明なエラー';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ──────────────────────────────────────────────
  // 各タイルのレンダリング
  // ──────────────────────────────────────────────

  const renderTile = (item: GridItem) => {
    const isVideo = item.contentType?.startsWith('video') ?? false;
    const hasImage = !!item.thumbnailUrl;
    // テキスト投稿（content_type=text/plain またはサムネイルなし）
    const isTextOnly = !hasImage || item.contentType === 'text/plain';
    // キャプション先頭 50 文字
    const captionPreview = item.caption ? item.caption.slice(0, 50) : '';

    return (
      <div
        key={item.key}
        className="relative aspect-square bg-slate-900 overflow-hidden rounded-sm"
      >
        {/* サムネイル画像 or 動画 */}
        {hasImage && !isTextOnly ? (
          isVideo ? (
            <video
              src={item.thumbnailUrl!}
              className="w-full h-full object-cover"
              muted
              playsInline
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.thumbnailUrl!}
              alt={captionPreview || 'サムネイル'}
              className="w-full h-full object-cover"
            />
          )
        ) : (
          /* テキスト下書き用タイル */
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 p-2">
            <ImageIcon className="w-5 h-5 text-slate-600 mb-1 shrink-0" />
            <p className="text-[9px] text-slate-400 text-center leading-tight line-clamp-4 break-all">
              {captionPreview || '(テキストなし)'}
            </p>
          </div>
        )}

        {/* 予約バッジ */}
        {item.type === 'queued' && (
          <div className="absolute top-1 left-1">
            <span className="flex items-center gap-0.5 bg-purple-600/90 text-white text-[8px] font-bold px-1.5 py-0.5 rounded">
              <Clock className="w-2.5 h-2.5 shrink-0" />
              予約
            </span>
          </div>
        )}

        {/* 処理中オーバーレイ（loading インジケーター） */}
        {item.type === 'queued' && item.contentType?.startsWith('video') && (
          <div className="absolute bottom-1 right-1">
            <span className="bg-amber-500/80 text-white text-[7px] font-bold px-1 py-0.5 rounded">
              動画
            </span>
          </div>
        )}
      </div>
    );
  };

  // ──────────────────────────────────────────────
  // レンダリング
  // ──────────────────────────────────────────────

  if (!accountId) {
    return (
      <div className="text-center py-10 text-slate-400 text-sm">
        アカウントを選択してください
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        読み込み中...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
        <AlertCircle className="w-4 h-4 shrink-0" />
        {error}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="text-center py-12">
        <ImageIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <p className="text-sm text-slate-500 font-bold mb-1">表示できる投稿がありません</p>
        <p className="text-xs text-slate-400">
          予約済みまたは投稿済みのフィード投稿があると、ここに 3 列グリッドで表示されます。
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* 凡例 */}
      <div className="flex items-center gap-4 mb-3 text-xs text-slate-500">
        <div className="flex items-center gap-1">
          <span className="inline-flex items-center gap-0.5 bg-purple-600/80 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
            <Clock className="w-2.5 h-2.5" />
            予約
          </span>
          <span>予約済み / 処理中</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-3 h-3 rounded-sm bg-slate-200 border border-slate-300 inline-block" />
          <span>投稿済み</span>
        </div>
      </div>

      {/* 3 列グリッド */}
      <div className="grid grid-cols-3 gap-0.5">
        {items.map(item => renderTile(item))}
      </div>

      <p className="text-[10px] text-slate-400 mt-2 text-right">
        全 {items.length} 件（予約: {items.filter(i => i.type === 'queued').length} 件 / 投稿済み: {items.filter(i => i.type === 'published').length} 件）
      </p>
    </div>
  );
}
