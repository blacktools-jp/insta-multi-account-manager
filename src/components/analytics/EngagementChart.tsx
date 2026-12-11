/**
 * エンゲージメント推移チャート
 * リーチ・プロフィール閲覧数の推移
 */
'use client';

import React from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';

interface EngagementChartProps {
  data: Array<{
    date: string;
    reach: number;
    profileViews: number;
  }>;
}

export function EngagementChart({ data }: EngagementChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
        データがありません
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={320}>
      <AreaChart data={data} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
        <defs>
          <linearGradient id="colorReach" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="colorProfileViews" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          tickFormatter={(v) => v.slice(5)}
        />
        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={formatNumber} />
        <Tooltip
          contentStyle={{
            background: 'white',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            fontSize: '12px',
          }}
          formatter={(value, name) => [Number(value).toLocaleString(), LABEL_MAP[String(name)] || String(name)]}
          labelFormatter={(label) => `日付: ${label}`}
        />
        <Legend wrapperStyle={{ fontSize: '11px' }} formatter={(v) => LABEL_MAP[v] || v} />
        <Area type="monotone" dataKey="reach" stroke="#3b82f6" fill="url(#colorReach)" strokeWidth={2} />
        <Area type="monotone" dataKey="profileViews" stroke="#10b981" fill="url(#colorProfileViews)" strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

const LABEL_MAP: Record<string, string> = {
  reach: 'リーチ',
  profileViews: 'プロフィール閲覧',
};

function formatNumber(value: number): string {
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(0)}K`;
  return String(value);
}
