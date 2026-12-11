/**
 * 投稿タイプ × 投稿翌7日のフォロワー純増 散布図
 */
'use client';

import React, { useMemo } from 'react';
import {
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';

interface ScatterPoint {
  mediaType: string;
  igMediaId: string;
  postedAt: string;
  followerDelta: number;
  reach: number;
  engagementRate: number;
}

interface PostTypeScatterProps {
  data: ScatterPoint[];
}

const TYPE_COLORS: Record<string, string> = {
  IMAGE: '#3b82f6',
  VIDEO: '#8b5cf6',
  CAROUSEL_ALBUM: '#10b981',
  REEL: '#ec4899',
  UNKNOWN: '#64748b',
};

const TYPE_LABELS: Record<string, string> = {
  IMAGE: '画像',
  VIDEO: '動画/リール',
  CAROUSEL_ALBUM: 'カルーセル',
  REEL: 'リール',
  UNKNOWN: '不明',
};

export function PostTypeScatter({ data }: PostTypeScatterProps) {
  const grouped = useMemo(() => {
    const m = new Map<string, ScatterPoint[]>();
    for (const d of data) {
      const t = d.mediaType.toUpperCase();
      const arr = m.get(t) || [];
      arr.push({
        ...d,
        mediaType: t,
      });
      m.set(t, arr);
    }
    return Array.from(m.entries()).map(([type, points], idx) => ({
      type,
      label: TYPE_LABELS[type] || type,
      color: TYPE_COLORS[type] || `hsl(${idx * 60}, 70%, 50%)`,
      points: points.map((p, i) => ({ ...p, x: i + 1 })),
    }));
  }, [data]);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-slate-400 text-sm">
        該当データがありません（投稿日から7日分のフォロワー数が揃っている必要があります）
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={320}>
      <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis
          type="number"
          dataKey="x"
          name="順番"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          label={{ value: '投稿(新→旧)', position: 'insideBottom', offset: -5, fill: '#94a3b8', fontSize: 11 }}
        />
        <YAxis
          type="number"
          dataKey="followerDelta"
          name="フォロワー純増"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
        />
        <Tooltip
          cursor={{ strokeDasharray: '3 3' }}
          contentStyle={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', fontSize: '12px' }}
          formatter={(value, key, payload) => {
            const p = payload.payload as ScatterPoint & { x: number };
            if (key === 'followerDelta') {
              return [`${p.followerDelta} 人 / ER ${p.engagementRate}% / Reach ${p.reach.toLocaleString()}`, '投稿翌7日増減'];
            }
            return [value, key];
          }}
          labelFormatter={() => ''}
        />
        <Legend wrapperStyle={{ fontSize: '11px' }} />
        {grouped.map(g => (
          <Scatter key={g.type} name={g.label} data={g.points} fill={g.color} />
        ))}
      </ScatterChart>
    </ResponsiveContainer>
  );
}
