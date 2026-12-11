/**
 * 投稿頻度ベンチマーク
 * 自社と競合の「週あたり投稿本数」を棒グラフで比較する。
 */
'use client';

import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface CadenceItem {
  username: string;
  postsPerWeek: number;
  postCount: number;
  periodDays: number;
}

interface PostingCadenceChartProps {
  data: CadenceItem[];
  ownUsername: string;
}

const OWN_COLOR = '#8b5cf6';
const COMP_COLOR = '#3b82f6';

export function PostingCadenceChart({ data, ownUsername }: PostingCadenceChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={Math.max(200, data.length * 48)}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis type="number" tick={{ fontSize: 11, fill: '#94a3b8' }} />
        <YAxis type="category" dataKey="username" tick={{ fontSize: 11, fill: '#334155' }} width={120} />
        <Tooltip
          contentStyle={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', fontSize: '12px' }}
          formatter={((value, _key, item) => {
            const p = (item && typeof item === 'object' && 'payload' in item ? (item as { payload: CadenceItem }).payload : undefined);
            const num = typeof value === 'number' ? value : 0;
            return p
              ? [`${num} 本/週 (期間: ${p.postCount}本 / ${p.periodDays}日)`, '']
              : [`${num}`, ''];
          }) as React.ComponentProps<typeof Tooltip>['formatter']}
        />
        <Bar dataKey="postsPerWeek" radius={[0, 6, 6, 0]}>
          {data.map((d) => (
            <Cell key={d.username} fill={d.username === ownUsername ? OWN_COLOR : COMP_COLOR} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
