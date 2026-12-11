/**
 * ハッシュタグ重ね合わせテーブル
 * 自社と競合の TOP ハッシュタグを並べ、共通タグをハイライトする。
 */
'use client';

import React, { useMemo } from 'react';

interface Overlap {
  username: string;
  top: Array<{ hashtag: string; count: number }>;
}

interface HashtagOverlapTableProps {
  data: Overlap[];
  ownUsername: string;
}

export function HashtagOverlapTable({ data, ownUsername }: HashtagOverlapTableProps) {
  const ownTags = useMemo(() => {
    const own = data.find(d => d.username === ownUsername);
    return new Set((own?.top || []).map(t => t.hashtag));
  }, [data, ownUsername]);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {data.map(col => (
        <div key={col.username} className="rounded-xl border border-slate-200 bg-white/80 backdrop-blur-sm p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700">@{col.username}</span>
            {col.username === ownUsername && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">自社</span>
            )}
          </div>
          {col.top.length === 0 ? (
            <p className="text-[11px] text-slate-400">タグなし</p>
          ) : (
            <ul className="space-y-1">
              {col.top.slice(0, 15).map(t => {
                const overlap = col.username !== ownUsername && ownTags.has(t.hashtag);
                return (
                  <li
                    key={t.hashtag}
                    className={`flex items-center justify-between text-xs px-2 py-1 rounded-md ${
                      overlap ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600'
                    }`}
                  >
                    <span className="truncate">#{t.hashtag}</span>
                    <span className="shrink-0 ml-2 text-slate-400">{t.count}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
