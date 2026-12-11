'use client';
import { useState, useEffect } from 'react';
import type { VideoParameters } from '@/types/video';
import { DEFAULT_VIDEO_PARAMS } from '@/types/video';

interface RemotionSettingsModalProps {
  /** モーダルの表示 */
  isOpen: boolean;
  /** 編集対象のメディアID */
  mediaId: string;
  /** 初期パラメータ（DB保存済みの値 or null） */
  initialParams: VideoParameters | null;
  /** 閉じるハンドラ */
  onClose: () => void;
  /** 保存ハンドラ（親が非同期でAPIを呼ぶ） */
  onSave: (mediaId: string, params: VideoParameters) => Promise<void>;
}

/**
 * Remotion動画パラメータ設定モーダル
 * ユーザーがテンプレート・背景色・フォントサイズ等を設定する
 */
export function RemotionSettingsModal({
  isOpen,
  mediaId,
  initialParams,
  onClose,
  onSave,
}: RemotionSettingsModalProps) {
  const [params, setParams] = useState<VideoParameters>(DEFAULT_VIDEO_PARAMS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // モーダルが開くたびに初期値をリセット
  useEffect(() => {
    if (isOpen) {
      setParams(initialParams || DEFAULT_VIDEO_PARAMS);
      setError(null);
    }
  }, [isOpen, initialParams]);

  if (!isOpen) return null;

  /** 保存処理 */
  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(mediaId, params);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '保存に失敗しました';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
        {/* ヘッダー */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">
            動画パラメータ設定 (Remotionワーカー向け)
          </h3>
        </div>

        {/* フォーム本体 */}
        <div className="px-6 py-4 space-y-5">
          {/* テンプレート選択 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              テンプレート
            </label>
            <select
              value={params.template_id}
              onChange={(e) => setParams({ ...params, template_id: e.target.value })}
              className="w-full border border-gray-300 dark:border-gray-600 rounded-lg p-2.5
                         bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
            >
              <option value="default">標準（静止画＋テキスト）</option>
              <option value="news">ニュース速報スタイル</option>
              <option value="story">ストーリー風縦型</option>
              <option value="reversal">スカッと逆転スタイル</option>
            </select>
          </div>

          {/* 背景色（カラーピッカー + HEX入力の併設） */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              背景色
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={params.bg_color}
                onChange={(e) => setParams({ ...params, bg_color: e.target.value })}
                className="h-10 w-12 p-0.5 border border-gray-300 rounded cursor-pointer"
              />
              <input
                type="text"
                value={params.bg_color}
                onChange={(e) => {
                  const v = e.target.value;
                  if (/^#[0-9A-Fa-f]{0,6}$/.test(v)) {
                    setParams({ ...params, bg_color: v });
                  }
                }}
                placeholder="#000000"
                className="flex-1 border border-gray-300 dark:border-gray-600 rounded-lg p-2
                           font-mono text-sm bg-white dark:bg-gray-700"
              />
            </div>
          </div>

          {/* フォントサイズ */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              フォントサイズ: {params.font_size}px
            </label>
            <input
              type="range"
              min={12}
              max={72}
              value={params.font_size}
              onChange={(e) => setParams({ ...params, font_size: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          {/* エラー表示 */}
          {error && (
            <div className="p-3 bg-red-100 border border-red-300 rounded-lg text-red-700 text-sm">
              {error}
            </div>
          )}
        </div>

        {/* フッター（ボタン群） */}
        <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-700
                        flex justify-end gap-3">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 border border-gray-300 rounded-lg text-gray-600
                       hover:bg-gray-50 disabled:opacity-50"
          >
            キャンセル
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2 bg-indigo-600 text-white rounded-lg font-medium
                       hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-wait"
          >
            {saving ? '保存中...' : '設定を保存'}
          </button>
        </div>
      </div>
    </div>
  );
}
