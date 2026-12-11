/**
 * トップ投稿ランキング
 * ER順/リーチ順/いいね順で切り替え可能
 */
'use client';

import React, { useState, useMemo } from 'react';
import { Heart, Eye, TrendingUp, MessageCircle, Bookmark, Share2, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

interface MediaItem {
  igMediaId: string;
  username?: string;
  mediaType: string;
  caption: string;
  permalink: string;
  thumbnailUrl: string;
  postedAt: string;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  engagementRate: number;
}

interface TopPostsRankingProps {
  data: MediaItem[];
}

type SortKey = 'engagementRate' | 'reach' | 'likes';

const SORT_OPTIONS: { key: SortKey; label: string; icon: React.ElementType }[] = [
  { key: 'engagementRate', label: 'ER順', icon: TrendingUp },
  { key: 'reach', label: 'リーチ順', icon: Eye },
  { key: 'likes', label: 'いいね順', icon: Heart },
];

const MEDIA_TYPE_LABELS: Record<string, string> = {
  IMAGE: '画像',
  VIDEO: '動画',
  CAROUSEL_ALBUM: 'カルーセル',
};

export function TopPostsRanking({ data }: TopPostsRankingProps) {
  const [sortKey, setSortKey] = useState<SortKey>('engagementRate');

  const sorted = useMemo(() => [...data].sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0)).slice(0, 10), [data, sortKey]);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  return (
    <div>
      {/* ソートボタン */}
      <div className="flex gap-2 mb-4">
        {SORT_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          return (
            <button
              key={opt.key}
              onClick={() => setSortKey(opt.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                sortKey === opt.key
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-purple-300'
              }`}
            >
              <Icon className="w-3 h-3" />
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* ランキングリスト */}
      <div className="space-y-3">
        {sorted.map((item, index) => (
          <div
            key={item.igMediaId}
            className="flex items-start gap-4 p-3 rounded-xl bg-white border border-slate-100 hover:border-purple-200 hover:shadow-sm transition-all"
          >
            {/* 順位 */}
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
              index === 0 ? 'bg-amber-100 text-amber-700' :
              index === 1 ? 'bg-slate-100 text-slate-600' :
              index === 2 ? 'bg-orange-100 text-orange-700' :
              'bg-slate-50 text-slate-400'
            }`}>
              {index + 1}
            </div>

            {/* サムネ */}
            {item.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.thumbnailUrl}
                alt="投稿画像"
                className="w-14 h-14 rounded-lg object-cover shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-lg bg-gradient-to-br from-purple-100 to-blue-100 shrink-0" />
            )}

            {/* 投稿情報 */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                {item.username && (
                  <span className="text-[10px] text-slate-500">@{item.username}</span>
                )}
                <Badge variant="info">{MEDIA_TYPE_LABELS[item.mediaType] || item.mediaType}</Badge>
                <span className="text-[10px] text-slate-400">
                  {item.postedAt ? new Date(item.postedAt).toLocaleDateString('ja-JP') : ''}
                </span>
                {item.permalink && (
                  <a
                    href={item.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-purple-400 hover:text-purple-600"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="text-xs text-slate-600 line-clamp-1">{item.caption || '(キャプションなし)'}</p>

              {/* メトリクス */}
              <div className="flex items-center gap-3 mt-2">
                <span className="flex items-center gap-1 text-[10px] text-purple-600 font-medium">
                  <TrendingUp className="w-3 h-3" />ER {item.engagementRate}%
                </span>
                <span className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Eye className="w-3 h-3" />{item.reach.toLocaleString()}
                </span>
                <span className="flex items-center gap-1 text-[10px] text-pink-400">
                  <Heart className="w-3 h-3" />{item.likes.toLocaleString()}
                </span>
                <span className="flex items-center gap-1 text-[10px] text-blue-400">
                  <MessageCircle className="w-3 h-3" />{item.comments}
                </span>
                <span className="flex items-center gap-1 text-[10px] text-amber-400">
                  <Bookmark className="w-3 h-3" />{item.saves}
                </span>
                <span className="flex items-center gap-1 text-[10px] text-emerald-400">
                  <Share2 className="w-3 h-3" />{item.shares}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
