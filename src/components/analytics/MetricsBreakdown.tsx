/**
 * メトリクス内訳チャート
 * いいね/コメント/保存/シェアの内訳を棒グラフで表示
 */
'use client';

import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';

interface MediaItem {
  postedAt: string;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
}

interface MetricsBreakdownProps {
  data: MediaItem[];
}

export function MetricsBreakdown({ data }: MetricsBreakdownProps) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  // 日付ごとに集約 (直近の投稿をグループ化)
  const dateMap = new Map<string, { likes: number; comments: number; saves: number; shares: number }>();
  for (const item of data) {
    const date = item.postedAt ? item.postedAt.slice(0, 10) : 'unknown';
    const existing = dateMap.get(date) || { likes: 0, comments: 0, saves: 0, shares: 0 };
    existing.likes += item.likes || 0;
    existing.comments += item.comments || 0;
    existing.saves += item.saves || 0;
    existing.shares += item.shares || 0;
    dateMap.set(date, existing);
  }

  const chartData = Array.from(dateMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({
      date: date.slice(5), // MM-DD
      ...vals,
    }));

  return (
    <ResponsiveContainer width="100%" height={320}>
      <BarChart data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94a3b8' }} />
        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
        <Tooltip
          contentStyle={{
            background: 'white',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            fontSize: '12px',
          }}
          formatter={(value, name) => [Number(value).toLocaleString(), LABEL_MAP[String(name)] || String(name)]}
        />
        <Legend wrapperStyle={{ fontSize: '11px' }} formatter={(v) => LABEL_MAP[v] || v} />
        <Bar dataKey="likes" stackId="a" fill="#ec4899" radius={[0, 0, 0, 0]} />
        <Bar dataKey="comments" stackId="a" fill="#3b82f6" />
        <Bar dataKey="saves" stackId="a" fill="#f59e0b" />
        <Bar dataKey="shares" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const LABEL_MAP: Record<string, string> = {
  likes: 'いいね',
  comments: 'コメント',
  saves: '保存',
  shares: 'シェア',
};
