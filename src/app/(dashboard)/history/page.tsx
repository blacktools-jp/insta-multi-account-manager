/**
 * 投稿履歴ページ
 * 全アカウントの投稿履歴とリアルインサイトデータ
 */
'use client';

import React, { useState, useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Heart, MessageCircle, Bookmark, Share2, Eye, TrendingUp, ExternalLink, RefreshCw } from 'lucide-react';
import { BASE_PATH } from '@/lib/constants';

interface MediaItem {
  id: string;
  accountId: string;
  username: string;
  igMediaId: string;
  mediaType: string;
  caption: string;
  permalink: string;
  thumbnailUrl: string;
  postedAt: string;
  impressions: number;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  engagementRate: number;
}

const MEDIA_TYPE_LABELS: Record<string, string> = {
  IMAGE: 'フィード',
  VIDEO: 'リール',
  CAROUSEL_ALBUM: 'カルーセル',
};

/**
 * 投稿履歴 - リアルインサイトデータ表示
 */
export default function HistoryPage() {
  const [posts, setPosts] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 直近90日の投稿を取得
    const now = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 90);
    const startStr = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    const endStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    fetch(`${BASE_PATH}/api/analytics?type=media&startDate=${startStr}&endDate=${endStr}`)
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data) {
          setPosts(d.data);
        }
      })
      .catch((err) => { if (err instanceof Error && err.name !== 'AbortError') console.error('fetch失敗:', err); })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-6xl mx-auto">
      <Header
        title="投稿履歴"
        subtitle="全アカウントの投稿履歴とインサイトデータ"
      />

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="flex items-center gap-3 text-slate-400">
            <RefreshCw className="w-5 h-5 animate-spin" />
            <span>データを読み込み中...</span>
          </div>
        </div>
      ) : posts.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-slate-400 text-sm">投稿データがありません。分析ダッシュボードからインサイト収集を実行してください。</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <Card key={post.igMediaId} className="p-5" hover>
              <div className="flex items-start gap-5">
                {/* サムネイル */}
                {post.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={post.thumbnailUrl}
                    alt=""
                    className="w-20 h-20 rounded-xl object-cover shrink-0"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-white/[0.08] shrink-0" />
                )}

                {/* 投稿情報 */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs text-slate-500">@{post.username}</span>
                    <Badge variant="success">投稿済み</Badge>
                    <span className="text-[10px] text-slate-600 px-2 py-0.5 rounded-full bg-slate-100">
                      {MEDIA_TYPE_LABELS[post.mediaType] || post.mediaType}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {post.postedAt ? new Date(post.postedAt).toLocaleString('ja-JP') : ''}
                    </span>
                    {post.permalink && (
                      <a
                        href={post.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-400 hover:text-purple-600"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <p className="text-sm text-slate-600 line-clamp-2">{post.caption || '(キャプションなし)'}</p>

                  {/* メトリクス */}
                  <div className="flex items-center gap-4 mt-3 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1 text-xs text-slate-400">
                      <Eye className="w-3.5 h-3.5" />
                      <span>{post.impressions > 1000 ? `${(post.impressions / 1000).toFixed(1)}K` : post.impressions}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-pink-400">
                      <Heart className="w-3.5 h-3.5" />
                      <span>{post.likes.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-blue-400">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{post.comments}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-amber-400">
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{post.saves}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-emerald-400">
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{post.shares}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-purple-500 ml-auto font-medium">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>ER {post.engagementRate}%</span>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
