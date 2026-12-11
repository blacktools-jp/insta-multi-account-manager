'use client';

interface JobStatusBadgeProps {
  /** メディアのステータス */
  status: string;
}

/**
 * 投稿ジョブのステータスバッジ（すべてのメディアで共通利用）
 */
export function JobStatusBadge({ status }: JobStatusBadgeProps) {
  // 動画でもステータスを表示するため制限を解除
  const config: Record<string, { label: string; color: string }> = {
    queued:     { label: '🔵 待機中',  color: 'bg-blue-100 text-blue-800' },
    processing: { label: '🟡 処理中',  color: 'bg-yellow-100 text-yellow-800' },
    completed:  { label: '🟢 完了',    color: 'bg-green-100 text-green-800' },
    failed:     { label: '🔴 失敗',    color: 'bg-red-100 text-red-800' },
  };

  const badge = config[status] || { label: status, color: 'bg-gray-100 text-gray-600' };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${badge.color}`}>
      {badge.label}
    </span>
  );
}
