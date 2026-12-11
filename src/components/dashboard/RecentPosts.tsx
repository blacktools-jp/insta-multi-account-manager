/**
 * 最近の投稿一覧コンポーネント (モック不要・リアルタイム履歴表示)
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { POST_STATUS_CONFIG, BASE_PATH } from '@/lib/constants';

interface Post {
  id: string;
  account_id: string;
  caption: string;
  media_type: string;
  status: string;
  created_at: string;
  published_at?: string;
}

export function RecentPosts() {
  const [recentPosts, setRecentPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchPosts = async () => {
       try {
         const res = await fetch(`${BASE_PATH}/api/library`);
         const data = await res.json();
         if (data.success && Array.isArray(data.data)) {
           // published, failed などを直近順に
           const filtered = data.data
             .filter((p: Post) => p.status === 'published' || p.status === 'failed')
             .sort((a: Post, b: Post) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
             .slice(0, 5);
           setRecentPosts(filtered);
         }
       } catch (err) {
         console.error('Failed to load recent posts', err);
       } finally {
         setLoading(false);
       }
    };
    fetchPosts();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">最近の投稿履歴</h2>
      </div>

      <div className="space-y-3">
        {loading ? (
          <p className="text-xs text-slate-400 p-4 text-center">読み込み中...</p>
        ) : recentPosts.length === 0 ? (
          <p className="text-xs text-slate-400 p-4 text-center bg-white/[0.02] border border-white/[0.05] rounded-xl flex items-center justify-center min-h-[100px]">
            完了した投稿履歴はまだありません
          </p>
        ) : recentPosts.map((post) => {
          const statusConfig = POST_STATUS_CONFIG[post.status as keyof typeof POST_STATUS_CONFIG] || POST_STATUS_CONFIG.draft;
          
          return (
            <div
              key={post.id}
              className="group flex items-start gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.05] hover:bg-white/[0.05] hover:border-purple-500/20 transition-all duration-200"
            >
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-slate-700 to-slate-800 border border-white/[0.08] flex items-center justify-center shrink-0">
                <ImageIcon className="w-4 h-4 text-slate-400" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-300 truncate pr-2">@{post.account_id}</span>
                  <Badge variant={post.status === 'published' ? 'success' : 'danger'}>{statusConfig.label}</Badge>
                </div>
                <p className="text-sm text-slate-200 font-medium truncate mb-1">
                  {post.caption || '<キャプションなし>'}
                </p>
                <div className="flex items-center gap-3 text-[10px] text-slate-400">
                  <span>{new Date(post.published_at || post.created_at).toLocaleString('ja-JP')}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
