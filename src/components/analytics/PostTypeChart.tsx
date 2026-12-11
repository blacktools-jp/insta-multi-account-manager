/**
 * コンテンツタイプ別分析チャート
 * フィード/リール/ストーリーの比率（円グラフ）と平均ER（棒グラフ）
 */
'use client';

import React from 'react';
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';

interface MediaItem {
  mediaType: string;
  engagementRate: number;
}

interface PostTypeChartProps {
  data: MediaItem[];
}

const TYPE_LABELS: Record<string, string> = {
  IMAGE: 'フィード(画像)',
  VIDEO: 'リール/動画',
  CAROUSEL_ALBUM: 'カルーセル',
};

const COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b'];

export function PostTypeChart({ data }: PostTypeChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  // タイプ別集計
  const grouped = new Map<string, { count: number; totalER: number }>();
  for (const item of data) {
    const type = item.mediaType || 'IMAGE';
    const existing = grouped.get(type) || { count: 0, totalER: 0 };
    existing.count++;
    existing.totalER += item.engagementRate || 0;
    grouped.set(type, existing);
  }

  const pieData = Array.from(grouped.entries()).map(([type, val]) => ({
    name: TYPE_LABELS[type] || type,
    value: val.count,
  }));

  const barData = Array.from(grouped.entries()).map(([type, val]) => ({
    name: TYPE_LABELS[type] || type,
    avgER: val.count > 0 ? parseFloat((val.totalER / val.count).toFixed(2)) : 0,
  }));

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* 投稿数比率 */}
      <div>
        <h4 className="text-xs font-medium text-slate-500 mb-2 text-center">投稿数比率</h4>
        <ResponsiveContainer width="100%" height={240}>
          <PieChart>
            <Pie
              data={pieData}
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={80}
              paddingAngle={3}
              dataKey="value"
            >
              {pieData.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                background: 'white',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                fontSize: '12px',
              }}
              formatter={(value) => [`${Number(value)}件`, '']}
            />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* タイプ別平均ER */}
      <div>
        <h4 className="text-xs font-medium text-slate-500 mb-2 text-center">タイプ別平均ER</h4>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={barData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
            <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
            <Tooltip
              contentStyle={{
                background: 'white',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                fontSize: '12px',
              }}
              formatter={(value) => [`${Number(value)}%`, '平均ER']}
            />
            <Bar dataKey="avgER" radius={[6, 6, 0, 0]}>
              {barData.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
